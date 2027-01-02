import { useEffect, useSyncExternalStore } from 'react';

/* Where the small message stands on a phone and on a tablet: at the bottom in the middle, and at the top only where a film fills the screen (prototype/messages.html). */

export interface Place { edge: 'top' | 'bottom'; /** From that edge of the screen */ y: number; left: number; right: number }
export interface Spot {
  droid: boolean;
  pad: boolean;
  /** What the screen itself needs at the bottom: the line of an iPhone, the keys of an Android phone */
  inset: number;
  /** How much of a tablet the list at its side covers */
  side: number;
  /** A film in the small window stands where the message would: it goes above that, so far from the bottom */
  little: number | null;
  /** How much of the screen the keyboard takes, from the lower edge. 0: there is none */
  keys: number;
  /** So far up from its own end go the buttons that this page has at the bottom, as the one of a request. 0: it has none */
  over: number;
}
/** movo's own bar on an Android phone. The pages end above it, while on an iPhone they go on behind the bar */
const BAR = 67;
/** Just over the bar at the bottom, and as high as that on pages without the bar, so that it never jumps. On a tablet it is in the middle of the page, beside the list. */
export function placeOf({ droid, pad, inset, side, little, keys, over }: Spot): Place {
  const y = pad ? Math.max(28, inset + 8) : little ?? inset + (droid ? 78 : 74);
  return { edge: 'bottom', y: Math.max(y, keys && keys + 12, over && over + 12 + (droid && !pad ? inset + BAR : 0)), left: 16 + (pad ? side : 0), right: 16 };
}

/** What a page tells the message. film: the place at the top while a film fills the screen. plays: the player has a film and it can go on. dark: the player is open and it's dark there, also where the app is light. side: the list at the side of a tablet. over: the buttons of a page at the bottom. */
let told: { film: Place | null; plays: boolean; dark: boolean; side: number; over: number } = { film: null, plays: false, dark: false, side: 0, over: 0 };
const ears = new Set<() => void>(), tell = (to: Partial<typeof told>) => { told = { ...told, ...to }; ears.forEach((f) => f()); }, hear = (f: () => void) => { ears.add(f); return () => void ears.delete(f); };
export const useTold = () => useSyncExternalStore(hear, () => told);
/** The player says it. y: so far from the top while its film fills the screen, and null where the message stands as on every page. */
export function useSayInPlayer({ y, side, plays, dark }: { y: number | null; side: number; plays: boolean; dark: boolean }) {
  useEffect(() => { tell({ plays, dark, film: y === null ? null : { edge: 'top', y, left: side, right: side } }); }, [y, side, plays, dark]);
  useEffect(() => () => tell({ film: null, plays: false, dark: false }), []);
}
export function useSaySide(side: number) {
  useEffect(() => { tell({ side }); }, [side]);
  useEffect(() => () => tell({ side: 0 }), []);
}
/** A page has buttons at the bottom that always stand there, so far up from where the page ends. The message comes over them. 0: it has none, or another page is in front of it. */
export function useSayOver(over: number) {
  useEffect(() => { if (!over) return; tell({ over }); return () => tell({ over: 0 }); }, [over]);
}
