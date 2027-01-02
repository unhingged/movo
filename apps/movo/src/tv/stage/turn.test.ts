import { describe, expect, test } from 'bun:test';
import { around, Few, LATER, nextOf, PATIENCE, readyOf, Shelfful, stage, type Ready } from './turn';

const y: Ready = 'yes', w: Ready = 'waits', n: Ready = 'never';
describe('when the next title may come', () => {
  test('nothing asked yet, on its way, there', () => { expect(readyOf(undefined, 0)).toBe('waits'); expect(readyOf({ at: 0 }, 900)).toBe('waits'); expect(readyOf({ at: 0, came: true }, 900_000)).toBe('yes'); });
  test('it takes too long: passed over, and back as soon as it is there', () => { expect(readyOf({ at: 0 }, PATIENCE + 1)).toBe('never'); expect(readyOf({ at: 0, came: true }, PATIENCE + 1)).toBe('yes'); });
  test('refused: passed over for a while, then asked for again', () => { expect(readyOf({ at: 0, failed: 100 }, 200)).toBe('never'); expect(readyOf({ at: 0, failed: 100 }, 100 + LATER)).toBe('waits'); });
});
describe('which one comes next', () => {
  test('to both sides, and round', () => { expect(nextOf(0, 1, [y, y, y])).toBe(1); expect(nextOf(2, 1, [y, y, y])).toBe(0); expect(nextOf(0, -1, [y, y, y])).toBe(2); });
  test('one that is on its way is waited for', () => { expect(nextOf(0, 1, [y, w, y])).toBe(1); });
  test('one that never comes is passed over, to both sides', () => { expect(nextOf(0, 1, [y, n, y])).toBe(2); expect(nextOf(0, -1, [y, y, n])).toBe(1); expect(nextOf(4, 1, [n, n, y, y, y])).toBe(2); });
  test('nothing else to show: it stays', () => { expect(nextOf(1, 1, [n, y, n])).toBe(1); expect(nextOf(0, 1, [y])).toBe(0); });
});
describe('what is made ready', () => {
  test('the next, the one before, the one after next', () => { expect(around(0, 6)).toEqual([1, 5, 2]); expect(around(5, 6)).toEqual([0, 4, 1]); expect(around(0, 6, -1)).toEqual([5, 1, 4]); });
  test('few titles: each once, and never the one that is seen', () => { expect(around(0, 1)).toEqual([]); expect(around(0, 2)).toEqual([1]); expect(around(1, 3)).toEqual([2, 0]); });
});
describe('not more than two at once', () => {
  const jobs = () => { const began: string[] = [], ends: Record<string, () => void> = {}; return { began, ends, job: (k: string) => () => { began.push(k); return new Promise<void>((ok) => { ends[k] = ok; }); } }; }, soon = () => new Promise((ok) => setTimeout(ok, 0));
  test('the third waits, and the newest wish is next', async () => {
    const few = new Few(2), { began, ends, job } = jobs();
    for (const k of ['a', 'b', 'c', 'd']) few.ask(k, job(k));
    await soon(); expect(began).toEqual(['a', 'b']);
    ends.a!(); await soon(); expect(began).toEqual(['a', 'b', 'd']);
  });
  test('a card the focus has left never begins', async () => {
    const few = new Few(1), { began, ends, job } = jobs();
    few.ask('a', job('a')); few.ask('b', job('b')); few.drop('b'); await soon(); ends.a!(); await soon();
    expect(began).toEqual(['a']);
  });
  test('one that fails makes room, and nobody hears of it', async () => {
    const few = new Few(1), { began, job } = jobs();
    few.ask('x', () => Promise.reject(new Error('gone'))); few.ask('b', job('b')); await soon();
    expect(began).toEqual(['b']);
  });
});
test('the one used longest ago makes room', () => { const s = new Shelfful<number>(2); s.put('a', 1); s.put('b', 2); s.get('a'); s.put('c', 3); expect([s.get('a'), s.get('b'), s.get('c')]).toEqual([1, undefined, 3]); });
test('one after the other', () => { expect(stage(0, 440, 0, 320)).toBe(0); expect(stage(0.1, 440, 60, 320)).toBe(0); expect(stage(1, 440, 120, 320)).toBe(1); expect(stage(0.5, 440, 0, 320)).toBeGreaterThan(stage(0.5, 440, 60, 320)); });
