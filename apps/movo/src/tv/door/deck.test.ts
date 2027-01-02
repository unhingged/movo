import { describe, expect, test } from 'bun:test';
import { step, type Line, type Way } from '../play/couch';
import { across, deck, linesOf, lost, type Deck } from './deck';

const FIELDS: Line = [{ id: 'who', x: 48 / 960, w: 420 / 960 }, { id: 'pw', x: 492 / 960, w: 420 / 960 }], FORGOT: Line = [{ id: 'forgot', x: 48 / 960, w: 170 / 960 }];
const types = (d: Deck, id: string | null) => d.keys.find((k) => k.id === id)?.types ?? id;
/** The keys of the drawing (walk-in.txt), and what has the focus after each */
const walk = (d: Deck, lines: Line[], from: string, keys: string) => { let at = from; return keys.split(' ').map((k) => { at = step(lines, at, ({ u: 'up', d: 'down', l: 'left', r: 'right' } as Record<string, Way>)[k]!) ?? at; return types(d, at)!; }); };

describe('the keyboard at the door', () => {
  test('Apple TV: from letter to letter, and up to the fields', () => {
    const d = deck(false, 'who', 'abc'), l = linesOf([FIELDS, FORGOT], d, true);
    expect(walk(d, l, 'k0', 'r l u r r d')).toEqual(['b', 'a', 'abc', 'ABC', '123', 'f']);
    expect(walk(d, l, '123', 'u u r l d d')).toEqual(['forgot', 'who', 'pw', 'who', 'forgot', 'abc']);
  });
  test('Apple TV: an address begins with numbers', () => {
    const d = deck(false, 'addr', '123'), l = linesOf([], d, true);
    expect(walk(d, l, 'k0', 'r r u r l d d r r u d')).toEqual(['2', '3', '123', '123', 'abc', '1', ' ', 'del', 'go', '@', 'go']);
    expect(types(d, lost(linesOf([], d, false), d))).toBe('/');
  });
  test('without anything to go on with, the last button is passed over', () => {
    const d = deck(false, 'pw', 'abc'), l = linesOf([FIELDS, FORGOT], d, false);
    expect(walk(d, l, 'k0', 'd r r u u u u')).toEqual([' ', 'del', 'del', 'd', 'ABC', 'forgot', 'who']);
  });
  test('Android TV: rows', () => {
    const d = deck(true, 'pw', 'abc'), l = linesOf([FIELDS], d, true);
    expect(walk(d, l, 'k0', 'd d d r r r r r r')).toEqual(['a', 'z', 'abc', 'ABC', '123', ' ', 'del', 'go', 'go']);
    expect(types(d, lost(linesOf([FIELDS], d, false), d))).toBe('.');
  });
  test('the way between two lines leads both ways, and nowhere from a third one', () => {
    const d = deck(false, 'who', 'abc'), l = linesOf([FIELDS, FORGOT], d, true);
    expect(across(l, 3, 'k0')).toBe('space'); expect(across(l, 3, 'space')).toBe('k1'); expect(across(l, 3, 'who')).toBeNull(); expect(across(l, 3, null)).toBeNull();
  });
  test('nothing lies on anything else, and all of it is as wide as drawn', () => {
    for (const rows of [false, true]) for (const f of ['who', 'pw', 'addr'] as const) for (const m of ['abc', 'ABC', '123'] as const) {
      const d = deck(rows, f, m), by = Map.groupBy(d.keys, (k) => k.y);
      for (const l of by.values()) [...l].sort((a, b) => a.x - b.x).forEach((k, i, all) => { expect(k.x).toBeGreaterThanOrEqual(0); expect(k.x + k.w).toBeLessThanOrEqual(d.width + 0.01); if (i) expect(k.x).toBeGreaterThanOrEqual(all[i - 1]!.x + all[i - 1]!.w - 0.01); });
      expect(new Set(d.keys.map((k) => k.id)).size).toBe(d.keys.length);
    }
  });
});
