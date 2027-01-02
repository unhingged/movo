import { expect, test } from 'bun:test';
import { placeOf, type Spot } from './sayat';

const at = (x: Partial<Spot>) => placeOf({ droid: false, pad: false, inset: 34, side: 0, little: null, keys: 0, over: 0, ...x });
test('on the phones it stands just over the bar, as on the board', () => {
  expect(at({})).toEqual({ edge: 'bottom', y: 108, left: 16, right: 16 });
  expect(at({ droid: true, inset: 44 }).y).toBe(122);
});
test('on a tablet it is in the middle of the page, beside the list', () => {
  expect(at({ pad: true, inset: 20, side: 236 })).toEqual({ edge: 'bottom', y: 28, left: 252, right: 16 });
  expect(at({ pad: true, inset: 48, side: 104, droid: true }).y).toBe(56);
});
test('it goes above the small window and the keyboard, and stays 12 from that', () => {
  expect(at({ little: 236 }).y).toBe(236);
  expect(at({ keys: 336 }).y).toBe(348);
  expect(at({ keys: 60 }).y).toBe(108);
  expect(at({ little: 256, keys: 300 }).y).toBe(312);
});
test('a page with its own buttons at the bottom has it over them', () => {
  expect(at({ over: 232 }).y).toBe(244);
  // An Android phone has movo's own bar under the page, 67 high and over the line of the phone
  expect(at({ over: 232, droid: true, inset: 24 }).y).toBe(232 + 12 + 24 + 67);
  expect(at({ over: 232, droid: true, pad: true, inset: 24 }).y).toBe(244);
  expect(at({ over: 40 }).y).toBe(108);
});
