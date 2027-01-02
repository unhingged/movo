import { expect, test } from 'bun:test';
import { fills } from './fills';

test('a film as wide as the TV, or wider, has the height of the TV', () => {
  for (const size of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 1920, height: 800 }]) expect(fills(size)).toEqual({ top: 0, high: 1 });
});
test('a narrower film loses a fifth above and the rest below', () => {
  const { top, high } = fills({ width: 960, height: 720 }), lost = high - 1;
  expect(high).toBeCloseTo(4 / 3, 5);
  expect(-top).toBeCloseTo(lost / 5, 5);
  expect(high + top - 1).toBeCloseTo((lost * 4) / 5, 5);
});
test('as long as nobody knows its shape it fills the TV', () => {
  for (const size of [null, undefined, { width: 0, height: 0 }]) expect(fills(size)).toEqual({ top: 0, high: 1 });
});
