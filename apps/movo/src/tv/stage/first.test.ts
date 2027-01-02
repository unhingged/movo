import { describe, expect, test } from 'bun:test';
import { pageBack, type Stand } from './first';

const down: Stand = { mine: true, deep: true, tops: true, away: true, menu: false, over: 0, plays: false };
describe('Back on a page', () => {
  test('the page of a title goes to its start first when it is scrolled', () => expect(pageBack(down)).toBe('start'));
  test('and closes in every other case', () => { for (const other of [{ mine: false }, { tops: false }, { away: false }, { menu: true }, { over: 1 }, { plays: true }]) expect(pageBack({ ...down, ...other })).toBeNull(); });
  test('a page with the menu goes to its start, and from there opens the menu', () => { expect(pageBack({ ...down, deep: false, tops: false })).toBe('start'); expect(pageBack({ ...down, deep: false, tops: false, away: false })).toBe('menu'); });
  test('but not while something lies over it, or the menu is open', () => { for (const other of [{ mine: false }, { menu: true }, { over: 1 }, { plays: true }]) for (const away of [true, false]) expect(pageBack({ ...down, deep: false, away, ...other })).toBeNull(); });
});
