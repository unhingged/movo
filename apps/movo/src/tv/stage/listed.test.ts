import { expect, test } from 'bun:test';
import { COVER, LISTED as L } from './sizes';

/** How strong the dark is so far down a cover. */
const dark = (at: number) => { const i = L.below.findIndex(([, a]) => a >= at); if (i < 0) return L.below.at(-1)![0]; const [m, a] = L.below[i]!, [n, b] = L.below[i - 1] ?? [m, a]; return a === b ? m : n + ((m - n) * (at - b)) / (a - b); };
const light = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const top = (COVER.high - L.foot - L.line / 2) / COVER.high;

test('the grey line in a list can be read on a white cover', () => {
  const ground = 255 * (1 - dark(top)), ink = 255 * L.ink + ground * (1 - L.ink);
  expect((light(ink) + 0.05) / (light(ground) + 0.05)).toBeGreaterThan(4.5);
});
test('what else stands at the lower edge stays clear of the line', () => {
  // How far somebody is in it ends 8 above its place, the sign that it was watched 7
  expect(L.over + 7).toBeGreaterThan(L.foot + L.line / 2);
});
