import { expect, test } from 'bun:test';
import { shapeOf, turned } from './shape';
import { middleOf, SKIP_UP, sizesOf } from './sizes';

const none = { top: 0, left: 0, right: 0, bottom: 0 }, r1 = (r: object) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * 10) / 10]));

/* The numbers come out of the drawing: player.html, measured in a browser. */
test('upright, as drawn', () => {
  expect(r1(shapeOf(402, 874, { ...none, top: 54 }).picture)).toEqual({ x: 0, y: 54, w: 402, h: 226.1 });
  expect(r1(shapeOf(402, 874, { ...none, top: 54 }).panel)).toEqual({ x: 0, y: 280.1, w: 402, h: 593.9 });
  expect(r1(shapeOf(834, 1210, { ...none, top: 24 }).picture)).toEqual({ x: 0, y: 0, w: 834, h: 469.1 });
});
test("lying down the picture fills the screen from its very top, also under Android's clock", () => {
  expect(shapeOf(874, 402, { top: 40, left: 0, right: 48, bottom: 0 }).picture).toEqual({ x: 0, y: 0, w: 874, h: 402 });
});
test('a tablet keeps as much free on the left as on the right', () => {
  const z = sizesOf(shapeOf(1210, 834, { top: 24, left: 0, right: 0, bottom: 20 }), false, false);
  expect([z.left, z.right]).toEqual([36, 36]);
});
test('an Android phone keeps the drawn room on both sides, and the camera free wherever it is', () => {
  for (const [left, right, want] of [[0, 0, [50, 50]], [54, 0, [52, 50]], [0, 54, [50, 52]]] as const) { const z = sizesOf(shapeOf(923, 412, { ...none, left, right }, true), true, false); expect([z.left, z.right]).toEqual([...want]); }
  const z = sizesOf(shapeOf(640, 360, none, true), true, false); expect([z.left, z.right]).toEqual([24, 24]);
});
test('after a turn the edges are known before the device says them', () => {
  const stands = { top: 62, left: 0, right: 0, bottom: 34 }, lies = { top: 0, left: 62, right: 62, bottom: 21 };
  expect(shapeOf(874, 402, turned(stands, true))).toEqual(shapeOf(874, 402, lies));
  expect(shapeOf(402, 874, turned(lies, false))).toEqual(shapeOf(402, 874, stands));
  // A tablet, and an iPhone with a button under the screen
  for (const i of [{ top: 24, left: 0, right: 0, bottom: 20 }, { top: 20, left: 0, right: 0, bottom: 0 }]) expect(turned(i, true)).toEqual(i);
});
test('no button is smaller than a finger needs', () => {
  for (const android of [false, true]) for (const large of [false, true]) for (const [w, h] of [[874, 402], [667, 375], [402, 874], [1210, 834], [834, 1210]] as const) {
    const z = sizesOf(shapeOf(w, h, none, android), android, large);
    for (const n of [z.hit, z.ten, z.play]) expect(n).toBeGreaterThanOrEqual(android ? 48 : 44);
  }
});
test('"Skip the intro" never lies over the ten seconds', () => {
  // The words are 96 wide at 16 points, measured on an iPhone
  for (const android of [false, true]) for (const large of [false, true]) {
    for (const [w, h, side] of [android ? [640, 360, 0] as const : [667, 375, 0] as const, [812, 375, 50], [874, 402, 62], [956, 440, 62]] as const) {
      const s = shapeOf(w, h, { ...none, left: side, right: side }, android), z = sizesOf(s, android, large), skip = Math.ceil(96 * (large ? 1.24 : 1)) + 44;
      expect(s.width - z.right - skip - (s.width / 2 + z.play / 2 + z.between + z.ten)).toBeGreaterThanOrEqual(6);
    }
    for (const [w, h, top] of [[360, 640, 24], [375, 667, 20], [402, 874, 62], [440, 956, 62]] as const) {
      const s = shapeOf(w, h, { ...none, top }, android), z = sizesOf(s, android, large), r = s.picture, m = middleOf(s, z);
      expect(r.y + r.h - SKIP_UP - z.hit - (m + z.ten / 2)).toBeGreaterThanOrEqual(3);
      // And pause stays on the picture
      expect(m - z.play / 2).toBeGreaterThan(r.y + 40);
    }
  }
});
