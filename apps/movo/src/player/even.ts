import type { AudioTrack } from 'expo-video';
import type { PlayEven, PlayStart } from '../api/types';

/** "Even sound": how close loud and quiet come together. movo makes that sound, and here it is only chosen. */
export const EVENS: [even: PlayEven, name: string][] = [['off', 'Off'], ['little', 'A little'], ['lot', 'A lot']];
export const EVEN_SAYS = 'Loud parts get quieter, voices get clearer.';

/**
 * Where the sound that is on stands in what movo sends, and how many there are. When movo can even this film, its list holds all sounds as they are, then all of them a little even, then all of
 * them a lot. A file that goes out as it is holds each only once.
 */
export function placeOf(f: Pick<PlayStart, 'how' | 'even' | 'sounds'>): { at: number; of: number } {
  const n = f.sounds.length, i = f.sounds.findIndex((s) => s.on), step = f.even && f.how !== 'asIs' ? EVENS.findIndex(([e]) => e === f.even) : -1;
  return step < 0 ? { at: i, of: n } : { at: i < 0 ? -1 : step * n + i, of: 3 * n };
}

/** Whether both are the same sound. Android calls every English sound "English" and tells them apart by id. Apple's devices have no id, and the name is movo's. */
export const sameTrack = (a: AudioTrack | null | undefined, b: AudioTrack | null | undefined) => !!a && !!b && a.id === b.id && a.language === b.language && a.label === b.label && a.name === b.name;

/**
 * The player's own word for the sound that is on. null: it doesn't know all of them, or would take another one. It takes the first that fits, on Android by id and on Apple's devices by label and
 * language, and Apple calls all Hungarian sounds of a list "Hungarian" on an English device.
 */
export function trackOf(f: Pick<PlayStart, 'how' | 'even' | 'sounds'>, all: AudioTrack[]): AudioTrack | null {
  const { at, of } = placeOf(f), track = all.length === of ? all[at] : undefined;
  return track && all.find((a) => (track.id === undefined ? a.label === track.label && a.language === track.language : a.id === track.id)) === track ? track : null;
}
