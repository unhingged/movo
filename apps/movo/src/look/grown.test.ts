import { expect, test } from 'bun:test';
import { grown } from './grown';

test('small text grows by all of it, large text by less', () => {
  expect(grown(12, 2, true)).toBe(2);
  expect(grown(17, 2, true)).toBeCloseTo(29 / 17, 5);
  expect(grown(30, 2, true)).toBeCloseTo(38 / 30, 5);
  expect(grown(30, 1.5, true)).toBeCloseTo(1 + 8 / 30 / 2, 5);
});
test('nothing grows at the normal size, and nothing gets smaller', () => {
  expect(grown(17, 1, true)).toBe(1);
  for (const size of [6, 8, 13, 22, 34, 57, 100, 140]) for (const scale of [1.15, 1.3, 1.8, 2]) expect(grown(size, scale, true)).toBeGreaterThanOrEqual(1);
});
test('an older Android makes everything larger by the same', () => { expect(grown(30, 1.7, false)).toBe(1.7); });
