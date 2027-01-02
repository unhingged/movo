import type { Shape } from './shape';

/** How large everything on the picture is while the device lies, and how far apart. The measures of prototype/player/new/hand.css. Nothing with words in it has a fixed height: these are the least. */
export interface Sizes {
  left: number; right: number; top: number; bottom: number;
  /** Round buttons and pills, words under the bar, rows of a menu */
  hit: number; word: number; row: number;
  /** Between two of them, title and bar, bar and words */
  gap: number; over: number; under: number;
  bar: number;
  /** Pause and ten seconds. On a small phone they stand closer together, so that "Skip the intro" has its place beside them */
  ten: number; play: number; between: number;
  /** What comes from below, and a card in it */
  shelf: number; card: number;
  /** A menu: how wide, and its corners */
  menu: number; round: number;
}

export function sizesOf({ pad, kind, width: w, edge }: Pick<Shape, 'pad' | 'kind' | 'width' | 'edge'>, android: boolean, large: boolean): Sizes {
  // A small phone without a camera in its side
  const small = !pad && w <= 700, own = pad ? 36 : small ? 24 : android ? 50 : 62;
  return {
    left: Math.max(own, edge.left), right: Math.max(own, edge.right), top: Math.max(pad ? 28 : android ? 14 : 20, pad ? edge.top + 4 : 0), bottom: Math.max(pad ? 30 : android ? 16 : 24, android ? edge.bottom + 8 : 0),
    hit: android ? 48 : 44, word: android ? 48 : pad ? 44 : large ? 46 : 40, row: android ? 48 : 44, gap: 12, over: android ? 12 : 14, under: android ? 12 : 17, bar: 8,
    ...(pad ? { ten: 76, play: 108, between: 84, shelf: 190, card: 236 } : android ? { ten: 60, play: 80, between: small ? (large ? 16 : 38) : 52, shelf: small ? 126 : 130, card: small ? 146 : large ? 144 : 150 } : { ten: 64, play: 92, between: small ? (large ? 20 : 42) : large ? 60 : 68, shelf: small ? 126 : large ? 152 : 142, card: small ? 146 : large ? 172 : 168 }),
    // Upright a phone's picture is small
    ...(kind === 'tall' && !pad && { ten: 52, play: 66 }),
    menu: large ? 350 : android ? 280 : 296, round: android ? 20 : 26,
  };
}

/** From the top to the middle of pause. Upright the picture is so low on a small phone that "Skip the intro" would lie over the ten seconds, so they stand a little higher there. */
export const middleOf = ({ kind, height, picture: r }: Pick<Shape, 'kind' | 'height' | 'picture'>, z: Sizes) => (kind === 'wide' ? height / 2 : r.y + Math.min(r.h / 2 - 2, r.h - SKIP_UP - z.hit - 3 - z.ten / 2));
/** Upright: how far "Skip the intro" stands above the lower edge of the picture */
export const SKIP_UP = 42;
