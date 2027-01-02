import type { PlayStrip } from '../api/types';

/* Where a small picture stands on movo's sheets. Only arithmetic, so the tests need no device. */

export interface Cut { sheet: number; column: number; row: number }
/** Where the picture of a place stands. The numbers are the answer's own, a sheet can have any size. */
export function cutAt(s: PlayStrip, seconds: number): Cut {
  const n = Math.max(0, Math.min(s.count - 1, Math.round(seconds / s.every))), on = n % (s.across * s.down);
  return { sheet: Math.floor(n / (s.across * s.down)), column: on % s.across, row: Math.floor(on / s.across) };
}
export const sheets = (s: PlayStrip) => Math.ceil(s.count / (s.across * s.down));
