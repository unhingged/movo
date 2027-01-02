import { expect, test } from 'bun:test';
import { around, between, calmly, CARD, during, nearest, OPENS, opensAt, pictureOf, settles, SLIDE, softly, TIME, windowOf, wordsCalmly } from './large';

test('a card leaves a strip free at both sides and runs out at the bottom', () => {
  const w = windowOf(0, 0);
  expect(w).toEqual({ x: 120, y: 40, w: 1680, h: 1080 });
  expect(CARD.wide - w.x - w.w).toBe(120);
  expect(w.y + w.h).toBeGreaterThan(CARD.high + CARD.round - 1);
});
test('a neighbour looks in by 100 at both sides', () => {
  expect(CARD.wide - windowOf(1, 0).x).toBe(100);
  expect(windowOf(-1, 0).x + windowOf(-1, 0).w).toBe(100);
});
test('the page is the whole screen, and the neighbours are out of it', () => {
  expect(windowOf(0, 1)).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
  expect(windowOf(1, 1).x).toBeGreaterThanOrEqual(1920);
  expect(windowOf(-1, 1).x + windowOf(-1, 1).w).toBeLessThanOrEqual(0);
});
test('the picture in the middle lies still, whether it is a card or the page', () => { for (const f of [0, 0.3, 1]) expect(pictureOf(0, f)).toBe(0); expect(pictureOf(1, 0)).toBe(CARD.drift); });
test('whatever can be seen of a window, its picture is there', () => {
  for (const full of [0, 0.25, 0.5, 1]) for (let off = -1; off <= 1; off += 0.05) {
    const w = windowOf(off, full), p = pictureOf(off, full), left = Math.max(0, w.x), right = Math.min(CARD.wide, w.x + w.w);
    if (right <= left) continue;
    expect(p).toBeLessThanOrEqual(left + 0.001);
    expect(p + CARD.wide).toBeGreaterThanOrEqual(right - 0.001);
  }
});
test('times are cut at both ends', () => { expect(during(0, [170, 380])).toBe(0); expect(during(275, [170, 380])).toBe(0.5); expect(during(400, [170, 380])).toBe(1); });
test('from a cover to a card', () => { const a = { x: 80, y: 600, w: 260, h: 390 }, b = windowOf(0, 0); expect(between(a, b, 0)).toEqual(a); expect(between(a, b, 1)).toEqual(b); });
test('three cards, and at the ends of the row two', () => { expect(around(4, 9)).toEqual([3, 4, 5]); expect(around(0, 9)).toEqual([0, 1]); expect(around(8, 9)).toEqual([7, 8]); expect(around(0, 1)).toEqual([0]); });
test('what is on its way out stays until it is far away', () => { expect(around(5, 12, [3, 4, 5])).toEqual([3, 4, 5, 6]); expect(around(8, 12, [3, 4, 5, 6])).toEqual([5, 6, 7, 8, 9]); });
/** A spring of Reanimated without a swing, so many ms after it began. */
const spring = ({ stiffness, damping, mass }: typeof SLIDE, ms: number) => { expect(damping / (2 * Math.sqrt(stiffness * mass))).toBeCloseTo(1, 1); const t = (Math.sqrt(stiffness / mass) * ms) / 1000; return 1 - (1 + t) * Math.exp(-t); };
test('the two springs go as they were measured', () => {
  expect(spring(SLIDE, 170)).toBeCloseTo(0.5, 1); expect(spring(SLIDE, 400)).toBeCloseTo(0.9, 1); expect(spring(OPENS, 140)).toBeCloseTo(0.5, 1); expect(spring(OPENS, 320)).toBeCloseTo(0.9, 1);
  for (let ms = 0; ms < 700; ms += 20) expect(Math.abs(opensAt(ms) - spring(OPENS, ms))).toBeLessThan(0.01);
  expect(opensAt(-50)).toBe(0); expect(opensAt(780)).toBe(1); expect(opensAt(5000)).toBe(1);
});
test('what isn\'t there yet is only made when nothing moves any more', () => {
  // Of the 1700 units it goes, seven at most are left
  expect((1 - spring(SLIDE, TIME.slid)) * 1700).toBeLessThan(7); expect(1 - spring(OPENS, TIME.grown)).toBeLessThan(0.005);
});
test('whoever presses quickly finds more cards at each side, and what they left stays for a while', () => { expect(around(5, 12, [], 0, 3)).toEqual([2, 3, 4, 5, 6, 7, 8]); expect(around(1, 12, [], 0, 3)).toEqual([0, 1, 2, 3, 4]); expect(around(8, 12, [2, 3, 4], 7)).toEqual([2, 3, 4, 7, 8, 9]); });
test('a fade is slow at both ends', () => { expect(softly(200, [200, 610])).toBe(0); expect(softly(405, [200, 610])).toBeCloseTo(0.5); expect(softly(610, [200, 610])).toBe(1); expect(softly(240, [200, 610])).toBeLessThan(0.05); });
test('a title that left the row while its card was open: back leads to the one that stood nearest', () => { const was = ['a', 'b', 'c', 'd', 'e']; expect(nearest(was, 2, was)).toBe(2); expect(nearest(was, 2, ['a', 'b', 'd', 'e'])).toBe(3); expect(nearest(was, 4, ['a', 'b'])).toBe(1); expect(nearest(was, 2, ['x'])).toBe(-1); });
test('with less motion the middle is never empty, and nothing slides', () => {
  for (const [at, was] of [[4, 3], [3, 4]] as const) for (let turn = 0; turn <= 2; turn += 0.1) {
    const all = [2, 3, 4, 5].map((n) => ({ n, ...calmly(n, at, was, turn) })), mid = all.filter((x) => x.off === 0);
    expect(mid.some((x) => x.seen >= 0.999)).toBe(true);
    for (const x of all) expect(Number.isInteger(x.off)).toBe(true);
  }
  expect(calmly(3, 4, 3, 2)).toEqual({ off: -1, seen: 1 });
  expect(calmly(4, 4, 4, 0)).toEqual({ off: 0, seen: 1 });
});
test('with less motion the words change their place only while they are as good as unseen', () => {
  // On the screen: the window has its own place as long as it is a card
  const on = (full: number) => { const w = windowOf(0, full > 0 ? 1 : 0), x = wordsCalmly(full); return { x: w.x + x.x, y: w.y + x.y, seen: x.seen }; };
  let was = on(0);
  expect(was.x).toBe(CARD.words); expect(on(1)).toEqual({ x: 0, y: 0, seen: 1 });
  for (let full = 0.01; full <= 1; full += 0.01) { const is = on(full); if (is.x !== was.x || is.y !== was.y) expect(Math.max(is.seen, was.seen)).toBeLessThan(0.05); expect(is.seen).toBeGreaterThan(0); was = is; }
});
test('a card lies on its cover when the row comes back', () => { expect(settles(1 - spring(OPENS, TIME.shuts - 2 * TIME.covers))).toBe(0); expect(settles(1)).toBe(1); expect(settles(0)).toBe(0); expect(settles(0.5)).toBeCloseTo(0.493, 2); });
