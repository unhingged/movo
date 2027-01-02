import { expect, test } from 'bun:test';
import { ends } from './words';

test('says when a film is over, also past midnight', () => {
  expect(ends(155 * 60, new Date(2026, 11, 27, 19, 40))).toBe('22:15');
  expect(ends(3600, new Date(2026, 11, 27, 23, 5))).toBe('0:05');
});
