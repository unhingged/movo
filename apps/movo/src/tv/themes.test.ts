import { describe, expect, test } from 'bun:test';
import type { TitleCard } from '@/api/types';
import { nameOf, placed, themesOf, topOf, unseenOf } from './themes';

const card = (id: string, more: Partial<TitleCard> = {}): TitleCard => ({ id, kind: 'movie', name: id, year: 2020, overview: 'A few words.', rating: 7, genres: ['Comedy'], standing: { kind: 'none' } as never, hasPoster: true, hasBackdrop: true, hasLettering: false, minutes: 100, seasons: null, comes: null, ...more });
const nobody = { viewer: false, begun: new Set<string>() };

describe('the rows of a genre', () => {
  test('popular movies, popular series, then the best', () => {
    expect(themesOf('Comedy').map((t) => t.name)).toEqual(['Popular movies', 'Popular series', 'Best rated movies', 'Best rated series']);
    expect(themesOf('Comedy')[2]).toMatchObject({ best: true, by: { kind: 'movie', genre: 'Comedy' } });
    expect(themesOf('all')[1]).toMatchObject({ best: false, by: { kind: 'series', genre: '' } });
  });
  test('all movies have a row for each genre', () => {
    const all = themesOf('movie');
    expect(all.slice(0, 3).map((t) => t.name)).toEqual(['Popular now', 'Best rated', 'Comedy']);
    expect(all.every((t) => t.by.kind === 'movie')).toBe(true);
    expect(all.some((t) => t.by.genre === 'series' || t.by.genre === 'movie')).toBe(false);
  });
  test('no two rows are the same one', () => { for (const id of ['all', 'movie', 'series', 'Drama']) { const keys = themesOf(id).map((t) => t.key); expect(new Set(keys).size).toBe(keys.length); } });
  test('its name is the one of the tile', () => { expect([nameOf('movie'), nameOf('Sci-fi'), nameOf('all')]).toEqual(['Movies', 'Sci-fi', 'Everything']); });
});

describe('what is here and not watched', () => {
  test('best first, without what was watched', () => {
    expect(unseenOf([card('a', { rating: 6 }), card('b', { rating: 8 }), card('c', { rating: 9 }), card('d', { rating: null })], [{ titleId: 'c', watched: true }, { titleId: 'a', watched: false }]).map((t) => t.id)).toEqual(['b', 'a', 'd']);
  });
});

describe('the titles at the top', () => {
  const ids = (x: { id: string }[]) => x.map((t) => t.id), many = (p: string) => Array.from({ length: 8 }, (_, i) => card(`${p}${i}`));
  test('the library and the lists take turns, six in all', () => {
    const top = topOf('Comedy', many('h'), [many('m'), many('s')], nobody);
    expect(ids(top)).toEqual(['h0', 'm0', 's0', 'h1', 'm1', 's1']);
    expect(top.map((t) => t.why).slice(0, 2)).toEqual(['In your library', 'Popular in Comedy']);
  });
  test('a title stands there once', () => { expect(ids(topOf('Comedy', [card('x')], [[card('x'), card('y')]], nobody))).toEqual(['x', 'y']); });
  test('no picture or no words: it has no place there', () => { expect(topOf('movie', [card('a', { hasBackdrop: false })], [[card('b', { overview: '' })]], nobody)).toEqual([]); });
  test('what somebody has begun is on Home', () => { expect(ids(topOf('movie', [card('a'), card('b')], [], { viewer: false, begun: new Set(['a']) }))).toEqual(['b']); });
  test('who can only watch gets what is here', () => {
    expect(ids(topOf('Comedy', [card('a')], [[card('m')]], { ...nobody, viewer: true }))).toEqual(['a']);
    expect(ids(topOf('Comedy', [], [[card('m')]], { ...nobody, viewer: true }))).toEqual(['m']);
  });
});

describe('nothing moves when a row comes late', () => {
  test('it goes after the others', () => { expect(placed(['here', 'best'], ['here', 'popular', 'best'])).toEqual(['here', 'best', 'popular']); });
  test('the same rows are the same list', () => { const was = ['a', 'b']; expect(placed(was, ['a', 'b'])).toBe(was); });
  test('one that is empty now goes', () => { expect(placed(['a', 'b'], ['b'])).toEqual(['b']); });
});
