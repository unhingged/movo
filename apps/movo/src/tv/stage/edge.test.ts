import { describe, expect, test } from 'bun:test';
import { Edge } from './edge';

/** A thumb on the ring: the key goes down, the focus moves at once (or can't), and movo hears of the key only when it is let go. Never test with a press shorter than a person's: with 15 ms the page looked fine, with 130 ms it was pushed twice. */
const HOLDS = [30, 130, 250, 600], ASKS = 90;
function remote(android: boolean) {
  const edge = new Edge(android); let t = 10_000;
  return {
    /** Nobody touches anything */
    rest: (ms: number) => { t += ms; },
    /** The app gives the focus to something itself, like at the start of a page */
    gives: () => edge.moves(t, true),
    /** A finger on the glass moves it, without a key */
    swipes: () => edge.moves(t, false),
    /** moves: is there something that way? next: the next key goes down before movo has asked. Says if movo thinks nothing was there */
    press: (hold: number, moves: boolean, next?: number) => { if (android) edge.down(); if (moves) edge.moves(t + 3, false); t += hold; const nowhere = edge.key(t); if (next !== undefined && next < ASKS) { t += next; edge.moves(t, false); return nowhere(); } t += next ?? ASKS; return nowhere(); },
    /** The TV is slow: movo hears of the focus only after the key was let go */
    late: (hold: number, after: number) => { edge.down(); t += hold; const nowhere = edge.key(t); t += after; edge.moves(t, false); t += Math.max(0, ASKS - after); return nowhere(); },
    /** OK or Back, or a key that was held and is let go: it leads nowhere by itself */
    other: (hold: number) => { if (android) for (let i = 0; i <= hold; i += 50) edge.down(); t += hold; edge.key(t); },
  };
}

for (const android of [false, true]) describe(android ? 'Android TV' : 'Apple TV', () => {
  for (const hold of HOLDS) {
    test(`a press of ${hold} ms that moved the focus is not the end of a line`, () => {
      const r = remote(android); r.gives(); r.rest(2000);
      for (let i = 0; i < 6; i++) { expect(r.press(hold, true)).toBe(false); r.rest(160); }
    });
    test(`a press of ${hold} ms where nothing is further is the end, every time`, () => {
      const r = remote(android); r.gives(); r.rest(2000);
      expect(r.press(hold, true)).toBe(false); r.rest(160);
      for (let i = 0; i < 4; i++) { expect(r.press(hold, false)).toBe(true); r.rest(160); }
      expect(r.press(hold, true)).toBe(false);
    });
    test(`the very first press on a page, ${hold} ms, already gets its answer`, () => {
      const r = remote(android); r.gives(); r.rest(2000);
      expect(r.press(hold, false)).toBe(true);
    });
  }
  test('quick ones after each other: the next key is down before the answer is asked for', () => {
    const r = remote(android); r.gives(); r.rest(2000);
    for (let i = 0; i < 6; i++) expect(r.press(130, true, 40)).toBe(false);
  });
  test('after a held key, after OK and after Back it counts from there', () => {
    const r = remote(android); r.gives(); r.rest(2000);
    r.press(130, true); r.rest(300); r.other(1800); r.rest(300);
    expect(r.press(130, false)).toBe(true); r.rest(200); r.other(90); r.rest(900);
    expect(r.press(130, true)).toBe(false);
  });
});

test('Apple TV: a swipe moved the focus there, and the next press finds nothing further', () => {
  const r = remote(false); r.gives(); r.rest(2000); r.press(130, true); r.rest(500); r.swipes(); r.rest(900);
  expect(r.press(130, false)).toBe(true);
});

describe('Android TV that is slow', () => {
  for (const [hold, after] of [[0, 20], [60, 40], [130, 80], [130, 300]] as const) test(`word of the focus ${after} ms after a press of ${hold} ms belongs to that press`, () => {
    const r = remote(true); r.gives(); r.rest(2000); r.late(hold, after); r.rest(1000);
    expect(r.press(130, false)).toBe(true); r.rest(300); expect(r.press(130, true)).toBe(false);
  });
  test('a key somebody holds until the last cover is not the end of a line', () => {
    const r = remote(true); r.gives(); r.rest(2000); expect(r.press(1500, true)).toBe(false); r.rest(200); expect(r.press(130, false)).toBe(true);
  });
  test('all of it in the same moment, because the app was busy', () => {
    const edge = new Edge(true); edge.moves(1, false); edge.down(); edge.moves(5000, false); expect(edge.key(5000)()).toBe(false); edge.down(); expect(edge.key(5000)()).toBe(true);
  });
});
describe('a key that is held on an Android TV', () => {
  /** The key goes down, and after 0.5 s it counts as held */
  const at = (f: (e: Edge) => void) => { const e = new Edge(true); f(e); return e.holds(); };
  test('on the last one of a line: nothing was there', () => expect(at((e) => { e.moves(1000, false); e.key(1100); })).toBe(true));
  test('the page has just begun and nobody has pressed yet', () => expect(at((e) => { e.moves(1000, true); })).toBe(true));
  test('it moved the focus first, also when it stands at the end by now', () => expect(at((e) => { e.moves(1000, false); e.key(1100); e.moves(3003, false); e.down(); })).toBe(false));
});
