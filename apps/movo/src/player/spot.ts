/* Where the small window stands. Only arithmetic, so the tests need no device. */

export type Corner = 'br' | 'bl' | 'tr' | 'tl';
export interface Spot { width: number; height: number; left: number; top: number }
/** Where it stands in a window of this size, in the measures of the drawing. A tablet's lower left corner is beside the list of pages. */
export function spotOf(corner: Corner, w: number, h: number, android: boolean, safe = { left: 0, right: 0 }): Spot {
  const pad = Math.min(w, h) >= 600, width = pad ? 320 : 224, height = pad ? 180 : 126, side = pad ? 24 : 12, left = pad ? (w > h ? 284 : 124) : side + safe.left;
  return { width, height, left: corner[1] === 'l' ? left : w - width - side - (pad ? 0 : safe.right), top: corner[0] === 't' ? (pad ? 84 : 108) : h - height - (pad ? 24 : android ? 118 : 98) };
}
/** The corner that is nearest to its middle. */
export const cornerAt = (x: number, y: number, w: number, h: number): Corner => `${y < h / 2 ? 't' : 'b'}${x < w / 2 ? 'l' : 'r'}`;
