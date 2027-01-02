import { expect, test } from 'bun:test';
import { drawn, FAR, lay, Long, onWay, wayOf } from './laid';

const SIZE = { wide: 205, card: 300, gap: 20 }, three = lay([{ of: 1, count: 9 }, { of: 2, count: 3 }, { of: 3, count: 8, card: true }], SIZE), index = (key: string) => three.all.findIndex((p) => p.key === key);

test('every episode has its place before anything of its season is known, and a season that is not here has its card before them', () => {
  expect(three.all).toHaveLength(21);
  expect(three.all[0]).toEqual({ key: '1-1', of: 1, n: 1, x: 40, wide: 205 });
  expect(three.all[9]).toEqual({ key: '2-1', of: 2, n: 1, x: 40 + 9 * 225, wide: 205 });
  expect(three.all[12]).toEqual({ key: '3-0', of: 3, n: 0, x: 40 + 12 * 225, wide: 300 });
  expect(three.all[13]!.x).toBe(40 + 12 * 225 + 320);
  expect([...three.begins]).toEqual([[1, 0], [2, 9], [3, 12]]);
  expect(three.ends).toBe(40 + 12 * 225 + 320 + 8 * 225 - 20);
});
test('a season nobody knows the episodes of has a card too, so every season has a place', () => {
  const two = lay([{ of: 1, count: 2 }, { of: 2, count: 0 }], SIZE);
  expect(two.all.map((p) => p.key)).toEqual(['1-1', '1-2', '2-0']);
  expect(lay([], SIZE)).toEqual({ all: [], begins: new Map(), ends: 40 });
});
test('the row stands until the next one would be cut off, and goes on over the end of a season by the same step', () => {
  const way = new Long(three), steps: number[] = [];
  for (let i = 0; i < 12; i++) { const was = way.now; way.go(i); steps.push(way.now - was); }
  // Four of them are whole from the start
  expect(steps).toEqual([0, 0, 0, 0, 225, 225, 225, 225, 225, 225, 225, 225]);
  // Back again it stands as long as what one gets to can be seen
  const back: number[] = [];
  for (let i = 10; i >= 6; i--) { const was = way.now; way.go(i); back.push(way.now - was); }
  expect(back).toEqual([0, 0, 0, -225, -225]);
});
test('over the card of a season that is not here it goes so far that the episode behind it is whole', () => {
  const way = new Long(three, 8);
  way.go(11); way.go(13);
  expect(three.all[13]!.x + 205 - way.now).toBe(960 - 40);
});
test('at its end it goes no further, and it begins where somebody goes on', () => {
  const way = new Long(three, 20);
  expect(way.now).toBe(three.ends + 40 - 960);
  expect(new Long(three, 4).now).toBe(4 * 225);
  expect(new Long(lay([{ of: 1, count: 3 }], SIZE), 2).now).toBe(0);
});
test('a season that arrives takes its card away, and what somebody looks at stands where it stood', () => {
  const before = lay([{ of: 1, count: 4, card: true }, { of: 2, count: 9 }], SIZE), after = lay([{ of: 1, count: 4 }, { of: 2, count: 9 }], SIZE), way = new Long(before, 7), seen = before.all[7]!.x - way.now;
  expect(way.lays(after)).toBe(-320);
  expect(after.all.find((p) => p.key === before.all[7]!.key)!.x - way.now).toBe(seen);
  // What changes further right moves nothing
  expect(new Long(after).lays(lay([{ of: 1, count: 4 }, { of: 2, count: 12 }], SIZE))).toBe(0);
});
test('who listens hears of every new place and of nothing else', () => {
  const way = new Long(three); let n = 0;
  const off = way.hear(() => n++);
  way.go(0); way.go(3); expect(n).toBe(0);
  way.go(4); expect(n).toBe(1);
  off(); way.go(5); expect(n).toBe(1);
});
test('only what is near is drawn, and for a long way also the place it goes to', () => {
  expect(drawn(three, [[0, 0]], 300)).toEqual([[0, 5]]);
  expect(drawn(three, [[900, 900]], 0)).toEqual([[3, 8]]);
  const far = lay([{ of: 1, count: 100 }, { of: 2, count: 100 }], SIZE), to = far.all[150]!.x - 40, near = drawn(far, [[0, 0], ...wayOf(0, to)], 0);
  expect(near).toHaveLength(2);
  expect(near[0]![0]).toBe(0); expect(near[1]![1]).toBeGreaterThanOrEqual(153);
  // Everything that can be seen on the way is there
  for (let part = 0; part <= 1; part += 0.01) { const now = onWay(0, to, part); far.all.forEach((p, i) => { if (p.x + p.wide > now && p.x < now + 960) expect(near.some(([a, b]) => i >= a && i <= b)).toBe(true); }); }
  // Two stretches that touch are one
  expect(drawn(three, [[0, 0], [225, 225]], 0)).toEqual([[0, 5]]);
});
test('a short way is gone as a whole, a long one leaves out its middle, and both begin and end where they should', () => {
  for (const [from, to] of [[0, 900], [900, 0], [0, 30_000], [30_000, 500]] as const) {
    expect(onWay(from, to, 0)).toBe(from); expect(onWay(from, to, 1)).toBe(to);
    const side = Math.sign(to - from);
    for (let part = 0.01; part < 1; part += 0.01) expect((onWay(from, to, part) - from) * side).toBeGreaterThan(0);
  }
  expect(onWay(0, 30_000, 0.25)).toBe(FAR / 4);
  expect(onWay(0, 30_000, 0.75)).toBe(30_000 - FAR / 4);
});
