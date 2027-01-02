import { useEffect, useSyncExternalStore } from 'react';
import { given } from '@/api/lent';
import type { Faced } from '@/faces/regulars';

/* What the door of the TV and the page behind it know of each other: somebody was let in and is still greeted, and their face is on its way to its corner. */
export interface Flight extends Faced { /** Where it begins, in points of the drawing */ x: number; y: number; w: number }
let now: { greets: number; flight: Flight | null } = { greets: 0, flight: null };
const ears = new Set<() => void>(), set = (to: Partial<typeof now>) => { now = { ...now, ...to }; ears.forEach((f) => f()); }, hear = (f: () => void) => { ears.add(f); return () => void ears.delete(f); };

/** As long as this is true, everything for somebody who is signed in stays shut: the door says hello first. For the layout. */
export const useGreets = () => useSyncExternalStore(hear, () => now.greets > 0);
/** For the door: it opens by itself, and only when it says so. */
export function useHold() { useEffect(() => { let on = true; set({ greets: now.greets + 1 }); held = () => { if (on) { on = false; set({ greets: now.greets - 1 }); } }; const mine = held; return () => mine(); }, []); return () => held(); }
let held = () => {};

export const useFlight = () => useSyncExternalStore(hear, () => now.flight);
export const fly = (flight: Flight | null) => set({ flight });
/** Only while building: addresses that a test wants to be found, "localhost:6766,localhost:7766". none: nobody answers. Null: it looks for real. */
export const near = (): string[] | null => { const s = given('near' as never); return s === null ? null : s === 'none' ? [] : s.split(','); };
/** Only while building: the keyboard of an Android TV on an Apple TV, to look at it. */
export const rowsHere = () => !!given('rows' as never);
