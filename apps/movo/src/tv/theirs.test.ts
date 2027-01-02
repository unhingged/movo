import { expect, test } from 'bun:test';
import type { TitleCard } from '@/api/types';
import { partOf, theirs } from './theirs';

const one = (id: string, kind: 'movie' | 'series', is: 'here' | 'way' | 'none') => ({ id, kind, name: id, genres: [], hasPoster: true, standing: is === 'here' ? { kind: 'here', seasonsHere: 1, percent: 100 } : is === 'way' ? { kind: 'onTheWay', state: 'downloading', percent: 40, seasonsHere: 0 } : { kind: 'none', seasonsHere: 0, percent: 0 } }) as unknown as TitleCard;
test('there is a row for each kind, and none without titles', () => {
  expect(theirs([one('a', 'series', 'none'), one('b', 'movie', 'none')]).map((r) => [r.head, r.titles.map((t) => t.id)])).toEqual([['Movies', ['b']], ['Series', ['a']]]);
  expect(theirs([one('b', 'movie', 'none')]).map((r) => r.head)).toEqual(['Movies']);
  expect(theirs([])).toEqual([]);
});
test('what is here stands first, then what is on its way, and the rest keeps its order', () => {
  expect(theirs([one('z', 'movie', 'none'), one('w', 'movie', 'way'), one('a', 'movie', 'none'), one('h', 'movie', 'here')])[0]!.titles.map((t) => t.id)).toEqual(['h', 'w', 'z', 'a']);
});
test('the line says both, or only whether it is here', () => {
  expect(partOf('Cooper', 'Not here yet')).toBe('Cooper · Not here yet');
  expect(partOf('', 'Here')).toBe('Here');
  expect(partOf('Commissioner Gordon', 'Not here yet')).toBe('Not here yet');
});
