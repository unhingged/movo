import { expect, mock, test } from 'bun:test';
import type { PlayStart } from '../api/types';

mock.module('../api/device', () => ({ DEVICE: { tv: false, tablet: false } }));
const { sizes, smaller } = await import('./choices');
const film = (rate: number) => ({ rate }) as PlayStart, names = (rate: number, most = 0) => sizes(film(rate), most).map((s) => s.name);

test('a size that needs more than the file is not offered', () => {
  expect(names(40_000)).toEqual(['As it is', 'Good', 'Small', 'Very small']);
  expect(names(2200)).toEqual(['As it is', 'Very small']);
  expect(names(900)).toEqual(['As it is']);
  // Not known, or chosen already
  expect(names(0)).toHaveLength(4);
  expect(names(2200, 8000)).toEqual(['As it is', 'Good', 'Very small']);
});

test('what to offer when the line is too slow', () => {
  expect([smaller(0), smaller(8000), smaller(4000), smaller(1500)]).toEqual([4000, 4000, 1500, null]);
  expect([smaller(0, 2200), smaller(0, 900)]).toEqual([1500, null]);
});
