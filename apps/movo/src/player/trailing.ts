import { useSyncExternalStore } from 'react';

/* A trailer from YouTube on the page of a title. Only whether it is there, and whether it fills the screen, is here, so that the tabs, the bar of the page and the small window can make room without knowing it.
   YouTube wants nothing to lie over its player, and two films never sound together. The trailer itself is phone/find/tube. */

export interface Trailing { on: boolean; full: boolean }
const NONE: Trailing = { on: false, full: false };
let now = NONE;
const ears = new Set<() => void>();
export const trailing = {
  get now() { return now; },
  set(to: Trailing) { if (to.on === now.on && to.full === now.full) return; now = to; ears.forEach((f) => f()); },
  none() { trailing.set(NONE); },
};
/** Only what is asked for draws anew. */
export const useTrailing = (what: keyof Trailing) => useSyncExternalStore((f) => { ears.add(f); return () => void ears.delete(f); }, () => now[what]);
