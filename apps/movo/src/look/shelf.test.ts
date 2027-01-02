import { expect, test } from 'bun:test';
import { across } from './shelf';

/** What is seen of the one after the last whole one */
const looks = (width: number, whole = 3) => width - 20 - whole * (across(width) + 12);

test('three covers and nearly a third of the fourth, on every iPhone', () => {
  expect([375, 393, 402, 440].map((w) => across(w))).toEqual([96, 102, 105, 116]);
  expect([375, 393, 402, 440].map((w) => looks(w))).toEqual([31, 31, 31, 36]);
  for (let w = 350; w <= 466; w++) { const part = looks(w) / across(w); expect(part).toBeGreaterThan(0.29); expect(part).toBeLessThan(0.34); }
});
test('whole points, so no cover stands between two of them', () => { for (let w = 300; w < 700; w++) expect(across(w) % 1).toBe(0); });
test('Android phones', () => { expect([360, 384, 412].map((w) => across(w))).toEqual([92, 99, 108]); });
test('a very narrow screen shows two and a third, and their names can still be read', () => { expect(across(320)).toBe(119); expect(looks(320, 2)).toBe(38); });
test('a wider one shows more of them, not larger ones', () => { expect(across(480)).toBe(124); expect(across(667)).toBe(124); });
