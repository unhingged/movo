import { expect, test } from 'bun:test';
import { groundAt } from './lights';
import { ROW } from './sizes';

const UNDER = '#292929', lin = (v: number) => (v <= 10.02 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4), lum = (c: number[]) => 0.2126 * lin(c[0]!) + 0.7152 * lin(c[1]!) + 0.0722 * lin(c[2]!);
const contrast = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05), white = (on: number[], much: number) => on.map((v) => v * (1 - much) + 255 * much);
const places = Array.from({ length: 41 }, (_, x) => Array.from({ length: 41 }, (_, y) => [x / 40, y / 40] as const)).flat(), all = places.map(([x, y]) => ({ x, y, c: groundAt(x, y, UNDER) }));

test('the ground is dark, hardly has a colour, and is never darker than what it lies on', () => {
  for (const { c } of all) { expect(Math.min(...c)).toBeGreaterThanOrEqual(41 - 0.01); expect(Math.max(...c)).toBeLessThan(60); expect(Math.max(...c) - Math.min(...c)).toBeLessThan(10); }
  const mean = all.reduce((n, { c }) => n + lum(c), 0) / all.length;
  expect(mean).toBeGreaterThan(lum([43, 43, 43])); expect(mean).toBeLessThan(lum([50, 50, 50]));
});
test('it is lighter in its upper half, warmer in the middle and cooler at the right', () => {
  const up = groundAt(0.64, 0.26, UNDER), low = groundAt(0.64, 0.66, UNDER), right = groundAt(1, 0.24, UNDER);
  expect(lum(up)).toBeGreaterThan(lum(low)); expect(up[0]!).toBeGreaterThan(up[2]!); expect(right[2]!).toBeGreaterThan(right[0]!);
});
test('the grey name of a row can be read in the left half, and quiet words and a state on a card everywhere', () => {
  for (const { x, c } of all) {
    if (x <= 0.5) expect(contrast(white(c, ROW.ink), c)).toBeGreaterThan(4.5);
    expect(contrast([0xb6, 0xba, 0xc3], white(c, 0.08))).toBeGreaterThan(4.5); expect(contrast([0x7d, 0xb8, 0xff], white(c, 0.08))).toBeGreaterThan(4.5);
  }
});
