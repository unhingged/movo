import { describe, expect, test } from 'bun:test';
import type { PlayTitle, SeasonMark, TitleView } from '@/api/types';
import { FIRST, LONG, opening, rowsOf, start } from './opening';

const season = (number: number, ...marks: string[]) => ({ number, marks: marks as SeasonMark[] });
const series = (seasons: ReturnType<typeof season>[], here = true) => ({ seasons, addedAt: here ? '2026-12-01T00:00:00Z' : null, goneAt: null }) as unknown as TitleView;
const begun = (n: number | null) => ({ at: 60, watched: false, episodes: [], next: n === null ? null : { season: n, episode: 2 } }) as unknown as PlayTitle, untouched = { at: null, watched: false, episodes: [], next: { season: 2, episode: 1 } } as unknown as PlayTitle;

describe('which season is open first', () => {
  const three = series([season(0), season(1), season(2, 'missing'), season(3)]);
  test('the one where something is going on, else the first, and never the specials', () => { expect(start(three)).toBe(2); expect(start(series([season(0), season(1), season(2)]))).toBe(1); expect(start(series([season(0), season(1), season(2, 'missing')], false))).toBe(1); });
  test('only specials, or nothing known at all', () => { expect(start(series([season(0)]))).toBe(0); expect(start(series([]))).toBe(1); });
  test('where somebody goes on comes before that', () => { expect(opening(three, begun(3))).toBe(3); expect(opening(three, begun(null))).toBe(2); expect(opening(three, untouched)).toBe(2); expect(opening(three, begun(9))).toBe(2); });
  test('what an address asks for comes first, when there is such a season', () => { expect(opening(three, begun(3), 1)).toBe(1); expect(opening(three, begun(3), 0)).toBe(0); expect(opening(three, begun(3), 7)).toBe(3); expect(opening(three, undefined)).toBe(2); });
});

test('as many quiet rows as there will be real ones', () => { expect(rowsOf(8, false)).toBe(8); expect(rowsOf(LONG, false)).toBe(LONG); expect(rowsOf(LONG + 1, false)).toBe(FIRST); expect(rowsOf(LONG + 1, true)).toBe(LONG + 1); });
