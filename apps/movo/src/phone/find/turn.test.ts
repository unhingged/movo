import { describe, expect, test } from 'bun:test';
import { after, begin, comes, covered, decide, done, fill, further, lands, PATIENCE, places, slid, want, type Row, melt, settle, shines } from './turn';

const ids = ['a', 'b', 'c', 'd'], none = new Set<string>(), all = (r: Row) => places(r).map((n) => r.who[n]).join('');

describe('which one is next', () => {
  test('it goes around, both ways', () => { expect(after(ids, 'd', 1, none)).toBe('a'); expect(after(ids, 'a', -1, none)).toBe('d'); });
  test('one that does not come is passed over', () => { expect(after(ids, 'a', 1, new Set(['b', 'c']))).toBe('d'); expect(after(ids, 'a', 1, new Set(['b', 'c', 'd']))).toBeNull(); expect(after(['a'], 'a', 1, none)).toBeNull(); });
  test('the first one has the line for itself', () => { expect(all(fill(begin('a'), ids, none, 0))).toBe('a'); expect(all(fill(begin('a'), ids, none, 1))).toBe('dab'); expect(all(fill(begin('a'), ids, none))).toBe('cdabc'); });
  test('two titles stand on both sides', () => { expect(all(fill(begin('a'), ['a', 'b'], none))).toBe('ababa'); });
  test('a neighbour that fails is replaced, the others stay', () => { const r = fill(begin('a'), ids, none); expect(all(fill(r, ids, new Set(['b'])))).toBe('cdacd'); expect(fill(r, ids, none)).toBe(r); });
});

describe('by a finger', () => {
  test('three quick swipes go three on', () => { let r = fill(begin('a'), ids, none); for (let i = 0; i < 3; i++) r = fill(slid(r, 1), ids, none); expect(r.who[r.at]).toBe('d'); expect(r.at).toBe(3); expect(done(r, 3).who).toEqual({ 1: 'b', 2: 'c', 3: 'd', 4: 'a', 5: 'b' }); });
  test('the second one is there before anything new is drawn', () => { const r = slid(fill(begin('a'), ids, none), 1); expect(r.who[r.at + 1]).toBe('c'); });
  test('nothing beside it: it stays', () => { const r = begin('a'); expect(slid(r, 1)).toBe(r); });
  test('quicker than the network: every swipe counts, and the last one is what comes', () => {
    let r = further(fill(begin('a'), ids, none, 1), ids, none, 1);
    expect(r.wish).toBe(1);
    r = further(r, ids, none, 1);
    expect(r.who[r.wish!]).toBe('c'); expect(r.wish!).toBeGreaterThan(2);
    r = further(r, ids, none, -1);
    expect(r.wish).toBe(1);
    expect(further(r, ids, none, -1).wish).toBeNull();
  });
});

describe('one covers the other', () => {
  test('the new one lies above everything that is seen, also when it is the one before', () => {
    let r = fill(begin('b'), ids, none);
    r = want(r, 'a');
    const to = r.wish!; r = fill(covered(r, to), ids, none);
    expect(to).toBe(Math.max(...places(r)) - 2);
    expect(r.under).toEqual([0]); expect(all(r)).toBe('dabcdcdabc'); expect(r.wish).toBeNull();
    expect(all(done(r, to))).toBe('cdabc');
  });
  test('pressed again in the middle: both stay under the third until that one covers them', () => {
    let r = fill(begin('a'), ids, none);
    r = fill(covered(want(r, 'b'), 1), ids, none);
    r = want(r, 'd'); r = fill(covered(r, r.wish!), ids, none);
    expect(r.under).toEqual([0, 1]); expect(r.who[r.at]).toBe('d');
    // An old end says nothing about the new one
    expect(done(r, 1)).toBe(r);
    expect(done(r, r.at).under).toEqual([]);
  });
  test('a dot right after a finger: both that can still be seen stay under the new one', () => { const r = want(fill(slid(fill(begin('a'), ids, none), 1), ids, none), 'd'); expect(covered(r, r.wish!, [0, 2]).under).toEqual([0, 2, 1]); });
  test('the one that was seen stays beside the new one', () => { const r = done(fill(covered(fill(begin('a'), ids, none), 1), ids, none), 1); expect(all(r)).toBe('dabcd'); });
  test('pressing the one that is seen takes the wish back', () => { const r = want(fill(begin('a'), ids, none), 'c'); expect(want(r, 'a').wish).toBeNull(); });
});

test('when its time has come', () => { expect(decide(true, 0)).toBe('go'); expect(decide(false, 0)).toBe('stay'); expect(decide(false, PATIENCE)).toBe('pass'); });

test('where a finger lets go', () => {
  expect(lands(-240, -100, 402)).toBe(1); expect(lands(-60, -900, 402)).toBe(1); expect(lands(60, 900, 402)).toBe(-1);
  expect(lands(-60, 0, 402)).toBe(0); expect(lands(-240, 600, 402)).toBe(0); expect(lands(0, 0, 402)).toBe(0);
});

describe('words and buttons under a finger', () => {
  test('none as long as a finger has the row', () => { expect(comes(true, 0, 0, 0)).toBe('none'); expect(comes(true, 1, 1, 0)).toBe('none'); });
  test('let go too early: the old ones', () => { expect(comes(false, 0, 0, 0)).toBe('same'); });
  test('on the next one: none until its buttons are drawn, then its own', () => { expect(comes(false, 1, 0, 0)).toBe('none'); expect(comes(false, 1, 1, 0)).toBe('new'); });
  test('two quick swipes: those of the first are never seen', () => { expect(comes(false, 2, 1, 0)).toBe('none'); expect(comes(false, 2, 2, 0)).toBe('new'); });
});

describe('two pictures while a finger turns', () => {
  const steps = (from: number, to: number, n = 200) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n), near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.02);
  test('the new one is a third there after a third of the way, and whole before two thirds', () => { near(melt(0.33), 0.39); near(melt(0.48), 0.68); expect(melt(0.62)).toBe(1); expect(melt(0)).toBe(0); });
  test('at rest only the one at its place is seen', () => { for (const n of [-1, 0, 1, 2]) { expect(shines(n, 0, 0)).toBe(n === 0 ? 1 : 0); expect(shines(n, 0, 1)).toBe(n === 1 ? 1 : 0); expect(shines(n, 1, 0)).toBe(n === 0 ? 1 : 0); } });
  test('going on, the old one stays whole until it is covered', () => { for (const p of steps(0, 0.62)) expect(shines(0, 0, p)).toBe(1); expect(shines(0, 0, 0.9)).toBe(0); });
  test('it comes the same way in both directions', () => { for (const p of steps(0.01, 0.99)) near(shines(1, 0, p), 1 - shines(0, 0, -p)); });
  test('the page never shines through', () => { for (const [base, to] of [[0, 1], [0, -1]] as const) for (const pos of steps(base, to)) { const [low, top] = [Math.floor(pos), Math.floor(pos) + 1].map((n) => shines(n, base, pos)); expect((1 - low!) * (1 - top!)).toBeLessThan(0.05); } });
  test('nothing jumps, however the finger goes: on, back, and on over the next one', () => {
    let base = 0, last = [1, 0, 0, 0].map((x) => x);
    for (const pos of [...steps(0, 0.8), ...steps(0.8, 0.3), ...steps(0.3, 1.4), ...steps(1.4, 0.7), ...steps(0.7, 2.3), ...steps(2.3, 2)]) {
      const now = [0, 1, 2, 3].map((n) => shines(n, base, pos));
      now.forEach((x, n) => expect(Math.abs(x - last[n]!)).toBeLessThan(0.1));
      base = settle(base, pos); last = now;
    }
    expect(base).toBe(2);
  });
  test('a place that is known a moment late changes nothing', () => { for (const pos of [1, 1.2, 1.6, 2, -1.3]) for (const n of [-2, -1, 0, 1, 2]) expect(shines(n, 0, pos)).toBe(shines(n, settle(0, pos), pos)); });
});
