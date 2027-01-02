import { useSyncExternalStore } from 'react';
import type { What } from '@/player';

/*
 * The film lies over everything else and isn't a screen of its own in the navigation. An Apple TV answers its Menu key itself for such screens, so that Back in "Sound and subtitles" would
 * leave the film too. This way the key belongs to the player, and the page behind it stays as it was, with the focus where it was.
 */
let now: What | null = null, goes = false;
const ears = new Set<() => void>(), tell = (to: What | null) => { now = to; ears.forEach((f) => f()); };
export const start = (what: What) => { goes = false; tell(what); };
export const stop = () => tell(null);
/** Another page comes up under this film, and once the film is gone the choice is on that one, and not where it was before. */
export const goOn = () => { goes = true; };
export const goesOn = () => goes;
export const playing = () => now;
export const isPlaying = () => now !== null;
export const usePlaying = () => useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, () => now);
