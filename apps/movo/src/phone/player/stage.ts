import { useSyncExternalStore } from 'react';
import type { What } from '@/player';
import { little } from '@/player/little';

/* What plays right now. It lives above the pages and not in one of them, so that it can go on in a small window when somebody leaves the page /player.
   That page only says "large, please" (open) and "I'm gone" (left). */

export interface Show { /** A new one for every film, not for every episode */ n: number; first: What; name?: string }
let now: Show | null = null, at: What | null = null, n = 0, page: ((options: object) => void) | null = null;
const ears = new Set<() => void>(), put = (to: Show | null) => { now = to; ears.forEach((f) => f()); };
/** Whoever asks for a series without an episode means the one that is on. */
const same = (a: What | null, b: What) => !!a && a.titleId === b.titleId && (b.season == null || ((a.season ?? null) === b.season && (a.episode ?? null) === (b.episode ?? null)));

export const stage = {
  open(first: What, name?: string) {
    if (now && same(at, first)) { little.set({ on: false }); return; }
    at = first; little.set({ on: false, corner: 'br' }); put({ n: ++n, first, name });
  },
  /** It went on to another episode by itself */
  moved(to: What) { at = to; },
  get at() { return at; },
  /** The page below says how the device may turn and whether Android shows its own bar. Small, the page is gone and other pages say it */
  options(to: object) { page?.(to); },
  page(set: ((options: object) => void) | null) { page = set; },
  shrink() { little.set({ on: true }); },
  close() { at = null; little.set({ on: false }); put(null); },
  /** The page is gone. What isn't small ends with it */
  left() { if (!little.now.on) stage.close(); },
};
export const useStage = () => useSyncExternalStore((f) => { ears.add(f); return () => void ears.delete(f); }, () => now);
