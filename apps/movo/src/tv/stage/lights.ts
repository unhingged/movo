/** A very soft light in a fixed place: its colour, how strong it is in its middle, where that is, and how far it reaches, in parts of the screen. */
export interface Light { colour: string; most: number; x: number; y: number; rx: number; ry: number }
/**
 * What every page lies on that isn't lit by a title: a dark grey, warmer in the middle and cooler at the right, lighter in its upper half. It is the same on all of them and never moves, so only what is on a page changes from one to the next.
 * It stays so dark that the grey name of a row can be read anywhere in the left half, where rows begin (lights.test.ts). The first one lies on top.
 */
export const LIGHTS: Light[] = [
  { colour: '#746a58', most: 0.17, x: 0.64, y: 0.26, rx: 0.36, ry: 0.38 },
  { colour: '#646a6e', most: 0.11, x: 0.16, y: 0.22, rx: 0.28, ry: 0.34 },
  { colour: '#5c707a', most: 0.2, x: 1.04, y: 0.24, rx: 0.3, ry: 0.62 },
  { colour: '#5a5448', most: 0.13, x: 0.62, y: 1.02, rx: 0.6, ry: 0.42 },
];
const parts = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** The colour of the ground at a place, each part 0 to 255. scripts/ground.ts draws the picture with it, and the tests measure it. */
export function groundAt(x: number, y: number, under: string): number[] {
  let c = parts(under);
  for (const l of [...LIGHTS].reverse()) { const far = Math.min(1, Math.hypot((x - l.x) / l.rx, (y - l.y) / l.ry)), much = l.most * (1 - far * far * (3 - 2 * far)), own = parts(l.colour); c = c.map((v, i) => v * (1 - much) + own[i]! * much); }
  return c;
}
