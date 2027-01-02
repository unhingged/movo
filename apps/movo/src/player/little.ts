import { useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import type { Corner } from './spot';

/* The small window inside movo: the film goes on in a corner while somebody looks around. Only whether it is there, and where, is here,
   so that a page and a toast can make room for it without knowing the player. The window itself is phone/player/Little.tsx. */

export interface LittleNow { on: boolean; corner: Corner }
let now: LittleNow = { on: false, corner: 'br' };
const ears = new Set<() => void>();
export const little = {
  get now() { return now; },
  set(to: Partial<LittleNow>) { now = { ...now, ...to }; ears.forEach((f) => f()); },
};
export const useLittle = () => useSyncExternalStore((f) => { ears.add(f); return () => void ears.delete(f); }, () => now);

/** So much more a page needs at its end, so that its last row can be scrolled out from under the window. */
export function useLittleRoom(): number {
  const { width, height } = useWindowDimensions(), { on } = useLittle();
  return !on ? 0 : Math.min(width, height) >= 600 ? 170 : 122;
}
/** A toast stands above the window while that is in a lower corner of a phone. null: where it always stands. On a tablet they don't meet. */
export function useLittleToast(): number | null {
  const { width, height } = useWindowDimensions(), { on, corner } = useLittle();
  return on && corner[0] === 'b' && Math.min(width, height) < 600 ? (Platform.OS === 'android' ? 256 : 236) : null;
}
