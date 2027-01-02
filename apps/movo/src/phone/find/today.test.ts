import { describe, expect, test } from 'bun:test';
import type { TitleCard } from '@/api/types';
import { dayOf, dice, forToday, two } from './today';

const card = (id: string, rating: number | null) => ({ id, rating }) as TitleCard, many = (n: number) => Array.from({ length: n }, (_, i) => card(`t${i}`, 9 - i * 0.05)), none = new Set<string>(), ids = (l: TitleCard[]) => l.map((t) => t.id);

describe('the row with the large pictures', () => {
  test('six at most, best rated first', () => {
    const l = forToday(many(40), '2027-01-01', none);
    expect(l.length).toBe(6);
    expect(l.map((t) => t.rating!)).toEqual([...l.map((t) => t.rating!)].sort((a, b) => b - a));
  });
  test('the same all day, and others tomorrow', () => {
    expect(ids(forToday(many(40), '2027-01-01', none))).toEqual(ids(forToday(many(40).reverse(), '2027-01-01', none)));
    expect(ids(forToday(many(40), '2027-01-02', none))).not.toEqual(ids(forToday(many(40), '2027-01-01', none)));
  });
  test('in a month every one of the best thirty has its turn, and never one after them', () => {
    const had = new Set(Array.from({ length: 31 }, (_, i) => ids(forToday(many(40), `2027-01-${String(i + 1).padStart(2, '0')}`, none))).flat());
    expect(had.size).toBeGreaterThan(27);
    for (const id of had) expect(Number(id.slice(1))).toBeLessThan(30);
  });
  test('one that has been watched goes, and the others stay', () => {
    const all = many(20), before = ids(forToday(all, '2027-01-01', none)), now = ids(forToday(all.filter((t) => t.id !== before[2]), '2027-01-01', none));
    expect(before.filter((id) => now.includes(id)).length).toBe(5);
  });
  test('not what stands on the page already, and nothing without a rating', () => {
    expect(ids(forToday([...many(8), card('x', null)], '2027-01-01', new Set(['t0', 't1'])))).not.toContain('t0');
    expect(ids(forToday([...many(3), card('x', null)], '2027-01-01', none))).not.toContain('x');
  });
  test('fewer than three: no row', () => { expect(forToday(many(2), '2027-01-01', none)).toEqual([]); expect(forToday(many(3), '2027-01-01', none).length).toBe(3); });
  test('a day is that of the person, not of London', () => { expect(dayOf(new Date(2027, 0, 1, 0, 5))).toBe('2027-01-01'); expect(dayOf(new Date(2027, 11, 31, 23, 55))).toBe('2027-12-31'); });
  test('the dice are even', () => { const l = Array.from({ length: 1000 }, (_, i) => dice(`tmdb-${i}`, '2027-01-01')); expect(l.filter((x) => x < 0.5).length).toBeGreaterThan(430); expect(l.filter((x) => x < 0.5).length).toBeLessThan(570); });
});

test('on a tablet two large cards are whole and the third looks in', () => {
  // The room beside the list: 11 inches upright and on its side, 13 inches upright and on its side
  for (const room of [698, 942, 888, 1108]) { const seen = room - 2 * (two(room) + 18); expect(seen).toBeGreaterThanOrEqual(56); expect(seen).toBeLessThan(two(room)); }
});
