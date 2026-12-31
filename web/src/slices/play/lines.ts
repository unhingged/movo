/** Every video has one list for what is said. It lives as long as the video, because a list can't be taken off again. */
const lists = new WeakMap<HTMLVideoElement, TextTrack>();
function listOf(v: HTMLVideoElement): TextTrack {
  const had = lists.get(v);
  if (had) return had;
  const t = v.addTextTrack('subtitles', 'Subtitles');
  lists.set(v, t);
  return t;
}

const seconds = (t: string) => t.split(':').reduce((n, x) => n * 60 + Number(x), 0);

/** One block of WebVTT, as movo sends it. */
function cueOf(block: string): VTTCue | null {
  const lines = block.split('\n'), i = lines.findIndex((l) => l.includes('-->')), m = /([\d:.]+)\s*-->\s*([\d:.]+)(.*)/.exec(lines[i] ?? '');
  if (!m) return null;
  const from = seconds(m[1]), to = seconds(m[2]), text = lines.slice(i + 1).join('\n');
  if (!(to > from) || !text.trim()) return null;
  const cue = new VTTCue(from, to, text), line = /\bline:(-?\d+)(%?)/.exec(m[3]);
  if (line) { cue.snapToLines = !line[2]; cue.line = Number(line[1]); }
  return cue;
}

/** How much is asked for around a place, and how far before its end the next is asked for. In seconds. */
const AROUND = 300, SOON = 20;

/**
 * Brings the subtitles into the video while it plays. A <track> with an address would hold the film on its first picture until all of them have come. Some files have no list of their subtitles, and
 * then movo reads the whole film to find them. So they are added one by one as they come, and after a jump the minutes from there come first.
 */
export function lines(v: HTMLVideoElement, url: string): { list: TextTrack; shift: (seconds: number) => void; leave: () => void } {
  const list = listOf(v), stop = new AbortController(), known = new Set<string>(), said = new Map<VTTCue, [from: number, to: number]>();
  let all = false, by = 0, far = 0, part = { from: 0, to: 0 }, near: AbortController | undefined, later: ReturnType<typeof setTimeout> | undefined;
  list.mode = 'hidden';

  /** To where somebody moved them. Those before the first second end at it. */
  const move = (cue: VTTCue) => { const [from, to] = said.get(cue)!; cue.startTime = Math.max(0, from + by); cue.endTime = Math.max(0, to + by); };
  const add = (block: string, first: boolean) => {
    const cue = cueOf(block);
    if (!cue) return;
    if (first) far = Math.max(far, cue.startTime);
    const name = `${cue.startTime} ${cue.endTime} ${cue.text}`;
    if (known.has(name)) return;
    known.add(name);
    said.set(cue, [cue.startTime, cue.endTime]);
    if (by) move(cue);
    list.addCue(cue);
  };
  const read = async (from: string, signal: AbortSignal, first: boolean) => {
    const a = await fetch(from, { signal });
    if (!a.ok || !a.body) throw new Error(`${a.status}`);
    const reader = a.body.getReader(), text = new TextDecoder();
    let rest = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) return;
      const blocks = (rest + text.decode(value, { stream: !done })).split('\n\n');
      rest = done ? '' : blocks.pop()!;
      for (const b of blocks) add(b, first);
      if (done) return;
    }
  };
  const whole = (tries: number) => {
    read(url, stop.signal, true).then(() => { all = true; near?.abort(); }, () => { if (!stop.signal.aborted && tries < 4) later = setTimeout(() => whole(tries + 1), 4000 * (tries + 1)); });
  };
  const look = () => {
    const at = Math.max(0, v.currentTime - by);
    if (all || at < far + SOON || (at >= part.from && at < part.to - SOON)) return;
    near?.abort();
    near = new AbortController();
    part = { from: Math.max(0, Math.floor(at) - 10), to: Math.floor(at) + AROUND };
    read(`${url}?from=${part.from}&to=${part.to}`, near.signal, false).catch(() => undefined);
  };
  whole(0);
  look();
  v.addEventListener('timeupdate', look);
  v.addEventListener('seeking', look);
  return {
    list,
    shift: (seconds) => { if (seconds === by) return; by = seconds; for (const cue of said.keys()) move(cue); look(); },
    leave: () => {
      stop.abort();
      near?.abort();
      clearTimeout(later);
      v.removeEventListener('timeupdate', look);
      v.removeEventListener('seeking', look);
      // Only a list that isn't turned off lets go of its cues
      list.mode = 'hidden';
      for (const c of [...(list.cues ?? [])]) list.removeCue(c);
      list.mode = 'disabled';
    },
  };
}
