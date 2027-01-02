import { expect, test } from 'bun:test';
import type { PlayTitle } from '@/api/types';
import { knownOf } from './known';

const mine = (x: Partial<PlayTitle> = {}): PlayTitle => ({ titleId: 'm-1', at: null, length: null, watched: false, facts: [], sound: [], subtitles: [], next: null, episodes: [], waits: null, files: [], ...x });
const next = (season: number, episode: number) => ({ season, episode, name: null, length: null, hasStill: false });
const film = { name: 'Glass Orchard', hasBackdrop: true };
const parts = [1, 2, 3].map((episode) => ({ season: 1, episode, here: true, at: episode === 2 ? 30 : null, length: 120, watched: episode === 1 }));

test('a movie shows its place and its languages, and marks none of them', () => {
  const k = knownOf({ titleId: 'm-1' }, undefined, film, mine({ at: 64, length: 360, sound: ['English', 'Hungarian'], subtitles: ['English'] }))!;
  expect([k.film.name, k.at, k.film.length, k.tongues, k.list, k.backdrop]).toEqual(['Glass Orchard', 64, 360, true, false, true]);
  expect(k.film.sounds.map((s) => [s.name, s.on])).toEqual([['English', false], ['Hungarian', false]]);
  expect([k.film.subtitle, k.film.chapters]).toEqual([null, []]);
});
test('where it was asked to begin counts more than where it stopped', () => expect(knownOf({ titleId: 'm-1', from: 100 }, undefined, film, mine({ at: 64, length: 360 }))!.at).toBe(100));
test('an episode has its own place, and its name when it is known', () => {
  const k = knownOf({ titleId: 's-1', season: 1, episode: 2 }, undefined, { name: 'Low Tide', hasBackdrop: false }, mine({ episodes: parts, next: next(1, 2), subtitles: ['English'] }), [{ number: 2, name: 'What the Water Said', out: true, here: true, airs: null }])!;
  expect([k.at, k.film.length, k.film.episodeName, k.list, k.tongues, k.backdrop]).toEqual([30, 120, 'What the Water Said', true, true, false]);
});
test('the languages of the next episode are not said of another one', () => expect(knownOf({ titleId: 's-1', season: 1, episode: 3 }, undefined, film, mine({ episodes: parts, next: next(1, 2), subtitles: ['English'], sound: ['English'] }))!.tongues).toBe(false));
test('a series without an episode goes on with its next one', () => expect(knownOf({ titleId: 's-1' }, undefined, film, mine({ episodes: parts, next: next(1, 2) }))!.film.episode).toBe(2));
test('only a name is enough, and without one there is nothing to show', () => {
  const k = knownOf({ titleId: 'm-1', from: 100 }, 'Glass Orchard')!;
  expect([k.film.name, k.at, k.film.length, k.tongues, k.list]).toEqual(['Glass Orchard', 0, 0, false, false]);
  expect(knownOf({ titleId: 'm-1' }, undefined)).toBeNull();
});
