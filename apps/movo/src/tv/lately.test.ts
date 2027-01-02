import { expect, test } from 'bun:test';
import { keyOf, latelyFrom, latelyOf, MOST, pastOf, put, ROOM, without, type Lately } from './lately';

const one = (id: string, name = id): Lately => ({ id, kind: 'movie', name, genre: 'Drama', cover: true });
test('the newest one comes first, and each title stands there once', () => {
  expect(put([one('a'), one('b')], one('b')).map((x) => x.id)).toEqual(['b', 'a']);
  expect(put([], one('a'))).toEqual([one('a')]);
});
test('there are never more than six', () => {
  let all: Lately[] = [];
  for (let i = 0; i < 20; i++) all = put(all, one(`t${i}`));
  expect(all).toHaveLength(MOST); expect(all[0]!.id).toBe('t19'); expect(all.at(-1)!.id).toBe('t14');
});
test('it always fits into the safe, also with long names in any writing', () => {
  let all: Lately[] = [];
  for (let i = 0; i < 10; i++) all = put(all, latelyOf({ id: `tmdb-series-${i}`, kind: 'series', name: '\u{1f600}'.repeat(200), genres: ['Drama'], hasPoster: true }));
  expect(all.length).toBeGreaterThan(1); expect(Buffer.byteLength(JSON.stringify(all))).toBeLessThanOrEqual(ROOM); expect(all[0]!.id).toBe('tmdb-series-9');
});
test('only what a card needs is kept, and a name isn\'t cut inside a letter', () => {
  const x = latelyOf({ id: 'a', kind: 'series', name: '\u{1f600}'.repeat(90), genres: [], hasPoster: false });
  expect(x).toEqual({ id: 'a', kind: 'series', name: '\u{1f600}'.repeat(80), cover: false });
});
test('whatever else lies in the safe changes nothing', () => {
  for (const x of [null, '', '{', '{}', '[1,null,"a",{"id":1,"name":"x","kind":"movie"},{"id":"x","name":"x","kind":"person"}]']) expect(latelyFrom(x)).toEqual([]);
  expect(latelyFrom(JSON.stringify([one('a'), { ...one('b'), cover: 1, more: 'x' }]))).toEqual([one('a'), { ...one('b'), cover: false }]);
});
test('the words that led to a title go, and all others stay', () => {
  expect(without(['Dune', 'tim'], ' dune ')).toEqual(['tim']);
  const all = ['tim']; expect(without(all, 'dune')).toBe(all); expect(without(all, '')).toBe(all);
});
test('the row has the titles first, then the words, and one card that clears it', () => {
  expect(pastOf([one('a')], ['heist', 'a']).map(keyOf)).toEqual(['a', '"heist', '"a', 'ends']);
  expect(pastOf([], ['heist'])).toEqual([{ words: 'heist' }, { ends: true }]);
});
test('without any search there is no row', () => { expect(pastOf([], [])).toEqual([]); });
