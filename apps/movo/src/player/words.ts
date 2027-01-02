import { useEffect, useRef, useState } from 'react';
import { session } from '../api/session';
import { cuesAt, readVtt, type Cue } from './vtt';

const AROUND = 300, whole = (url: string) => (url.startsWith('http') ? url : `${session().base}${url}`);

/**
 * What is said right now. Some files have no list of their subtitles, and then movo reads the whole film to find them, which can take minutes. So the five minutes from here come first,
 * and again after a jump, until all of them are there.
 */
export function useWords(url: string | null, at: number, move: number): Cue[] {
  const [all, setAll] = useState<Cue[] | null>(null), [part, setPart] = useState<{ from: number; to: number; cues: Cue[] } | null>(null), now = useRef(at);
  now.current = at;

  useEffect(() => {
    setAll(null); setPart(null);
    if (!url) return;
    const stop = new AbortController();
    let later: ReturnType<typeof setTimeout> | undefined;
    const get = async (tries: number) => {
      try {
        const r = await fetch(whole(url), { signal: stop.signal });
        if (!r.ok) throw new Error();
        const text = await r.text();
        if (!stop.signal.aborted) setAll(readVtt(text));
      } catch { if (!stop.signal.aborted && tries < 4) later = setTimeout(() => void get(tries + 1), 4000 * (tries + 1)); }
    };
    void get(0);
    return () => { stop.abort(); clearTimeout(later); };
  }, [url]);

  const lacks = !!url && !all && !(part && at >= part.from && at < part.to - 20);
  useEffect(() => {
    if (!lacks || !url) return;
    const from = Math.max(0, Math.floor(now.current) - 10), to = from + AROUND, stop = new AbortController();
    fetch(`${whole(url)}?from=${from}&to=${to}`, { signal: stop.signal }).then((r) => (r.ok ? r.text() : null)).then((t) => { if (t !== null && !stop.signal.aborted) setPart({ from, to, cues: readVtt(t) }); }).catch(() => {});
    return () => stop.abort();
  }, [lacks, url]);

  const said = all ?? part?.cues;
  return said?.length ? cuesAt(said, at - move) : [];
}
