import { expect, test } from 'bun:test';
import { columnsOf, coverAt, FAINT, GAP, rowsOf, sideOf } from './places';

test('no cover hangs next to itself, however many columns and films there are', () => {
  for (const of of [2, 3, 4, 5, 6, 7, 8, 9, 12, 16, 24]) for (let y = 0; y < 8; y++) for (let x = 0; x < 9; x++) for (const [i, j] of of < 4 ? [[1, 0], [0, 1]] as const : [[1, 0], [0, 1], [1, 1], [-1, 1]] as const) {
    if (x + i >= 0) expect(coverAt(x, y, of)).not.toBe(coverAt(x + i, y + j, of));
  }
  expect(coverAt(2, 5, 1)).toBe(0);
});
test('while they move, there is a cover everywhere between both ends', () => {
  for (const [high, one, gap, far] of [[548, 120.67, GAP.phone, 56], [418, 111.7, GAP.phone, 56], [1210, 122, GAP.pad, 120], [834, 190, GAP.pad, 120]] as const) expect(rowsOf(high, one, gap, far) * (one * 1.5 + gap) - gap).toBeGreaterThanOrEqual(high + far);
});
test('three columns on every phone that stands', () => { expect([320, 375, 402, 440].map(columnsOf)).toEqual([3, 3, 3, 3]); expect(columnsOf(874)).toBe(7); });
test('a tablet shares its room as drawn, and the words keep 400', () => { expect(sideOf(1210)).toBe(634); expect(834 - sideOf(834)).toBe(400); expect(700 - sideOf(700)).toBe(400); });
test('the ground over the covers only gets stronger on the way down, on every height', () => {
  for (const high of [236, 252, 418, 548, 600, 740]) { const s = FAINT(high); s.slice(1).forEach(([at, a], i) => { expect(at).toBeGreaterThan(s[i]![0]); expect(a).toBeGreaterThan(s[i]![1]); }); expect(s.at(-1)).toEqual([1, 1]); }
});
