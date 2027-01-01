import type { PlayEven, PlayStart } from '../../api/types';

/** "Even sound": how close loud and quiet come together. movo makes that sound, and here it is only chosen. */
export const EVENS: [even: PlayEven, name: string][] = [['off', 'Off'], ['little', 'A little'], ['lot', 'A lot']];

/**
 * Where the sound that is on stands in what movo sends, and how many there are. When movo can even this film, its list holds all sounds as they are, then all of them a little even, then all of
 * them a lot. A file that goes out as it is holds each only once, and with oneSound only the chosen one is in there.
 */
export function placeOf(f: Pick<PlayStart, 'how' | 'even' | 'sounds' | 'oneSound'>): { at: number; of: number } {
  const n = f.sounds.length, i = f.sounds.findIndex((s) => s.on), step = f.even && f.how !== 'asIs' ? EVENS.findIndex(([e]) => e === f.even) : -1;
  return f.oneSound ? { at: 0, of: 1 } : step < 0 ? { at: i, of: n } : { at: i < 0 ? -1 : step * n + i, of: 3 * n };
}
