import { useSyncExternalStore } from 'react';
import { read } from './address';

/** A link that lets a TV in, from the picture on that TV. */
export interface TvLink {
  /** The six characters that the TV shows */
  code: string;
  /** The movo that gave them out, when the link says so. Another one doesn't get to see them */
  base: string | null;
}

/** A TV shows a new code after ten minutes, so an older link leads nowhere. That is also why it is only kept in memory. */
const GOOD = 10 * 60_000;
let kept: (TvLink & { till: number }) | null = null;
const ears = new Set<() => void>();
const say = () => ears.forEach((f) => f());

/** movo://tv/4K7M2P, movo://tv?code=4K7M2P, movo://tv?link=<the whole web link>, or that web link itself: http://192.168.1.20:6686/tv?code=4K7M2P. Null: it is about something else. */
export function readTvLink(link: string): TvLink | null {
  try {
    if (/^https?:\/\//i.test(link)) { const { base, tv } = read(link); return tv ? { code: tv, base } : null; }
    const url = new URL(link, 'movo://app'), [what, code] = [url.host, ...url.pathname.split('/')].filter((p) => p && p !== 'app'), whole = url.searchParams.get('link');
    if (what !== 'tv') return null;
    if (whole) return /^https?:\/\//i.test(whole) ? readTvLink(whole) : null;
    return { code: code ? decodeURIComponent(code) : url.searchParams.get('code') ?? '', base: null };
  } catch { return null; }
}

/** Remembers the link until somebody is signed in. A newer one takes its place. */
export function keepTvLink(link: TvLink, now = Date.now()) { kept = { ...link, till: now + GOOD }; say(); }

/** For whoever is signed in at this movo: the link, once. One that names another movo stays for that one. */
export function takeTvLink(base: string | null, now = Date.now()): TvLink | null {
  const link = kept;
  if (!link || (link.till > now && link.base && link.base !== base)) return null;
  kept = null; say();
  return link.till > now ? { code: link.code, base: link.base } : null;
}

const waiting = () => kept;
export const useTvLink = () => useSyncExternalStore((f) => { ears.add(f); return () => void ears.delete(f); }, waiting);
