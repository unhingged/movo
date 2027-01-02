import { useCallback, useEffect, useState } from 'react';
import { short } from '@/api/address';
import { isMovo } from '@/api/door';
import { lookAround } from '@/api/look-around';
import { session } from '@/api/session';
import { near } from './greet';

export interface Home { base: string; name: string; /** "192.168.1.20:6686" */ at: string }
/** Somebody who never named their movo has "Home" there, and that says nothing about whose it is. */
const named = (n: string) => (n && n !== 'Home' ? n : 'movo at home');
export const homeAt = async (base: string, signal?: AbortSignal): Promise<Home | null> => { const me = await isMovo(base, signal); return me?.setupDone ? { base, name: named(me.serverName), at: short(base) } : null; };

/** The homes that answer near this TV. The one it was in before comes first, without looking for others. */
export function useHomes() {
  const [found, setFound] = useState<Home[]>([]), [state, setState] = useState<'look' | 'done'>('look'), [n, again] = useState(0);
  useEffect(() => {
    const stop = new AbortController(), on = () => !stop.signal.aborted, add = (h: Home | null) => { if (h && on()) setFound((all) => (all.some((x) => x.base === h.base) ? all : [...all, h])); };
    setFound([]); setState('look');
    void (async () => {
      const told = near(), was = told ? '' : session().base, known = was && !n ? await homeAt(was, stop.signal) : null;
      if (known) add(known);
      else if (told) { await new Promise((f) => setTimeout(f, 2600)); for (const a of told) add(await homeAt(`http://${a}`, stop.signal)); }
      else { const names: Promise<void>[] = []; await lookAround((f) => void names.push(homeAt(f.base, stop.signal).then(add)), stop.signal); await Promise.all(names); }
      if (on()) setState('done');
    })();
    return () => stop.abort();
  }, [n]);
  return { found, look: found.length > 1 ? ('two' as const) : found.length ? ('found' as const) : state === 'look' ? ('look' as const) : ('none' as const), again: useCallback(() => again((x) => x + 1), []) };
}
export type Homes = ReturnType<typeof useHomes>;
