import { expect, test } from 'bun:test';
import type { PlayTitle, TitleView } from '@/api/types';
import { clipsOf, factsOf, meansOf, pairs, sendOf, turnsOf, warned } from './extras';
import { MEANS } from './signs';
import { calm, cardOf, footOf, holds, lineOf, sourcesOf } from './tells';
import { starts } from './watch';

const day = new Date('2027-01-01T20:00:00Z');
const title = (x: Partial<TitleView> = {}) => ({ id: 'm-1', kind: 'movie', name: 'A film', originalName: 'A film', year: 2014, lastYear: null, released: '2014-11-07', running: false, minutes: 169, genres: ['Drama'], language: 'English', by: [], cast: [], seasons: [], countries: [], studios: [], networks: [], next: null, request: null, copy: null, files: null, addedAt: null, goneAt: null, owners: ['Zoé'], scores: [], scoreCredits: [], awards: null, trailers: [], hasPoster: true, hasBackdrop: true, streaming: null, collection: null, age: null, ...x }) as unknown as TitleView;
const play = (x: Partial<PlayTitle> = {}): PlayTitle => ({ titleId: 'm-1', at: null, length: 2760, watched: false, facts: [], sound: [], subtitles: [], next: null, episodes: [], waits: null, files: [], ...x });
const next = (episode: number) => ({ season: 1, episode, name: 'Half Loop', length: 2760, hasStill: true });
const video = (key: string, kind?: string) => ({ key, name: key, language: 'en', official: true, ...(kind ? { kind } : {}) }) as never;

test('the button says what starts', () => {
  expect(starts(undefined, true)).toEqual({ label: 'Watch', short: '', left: '' });
  expect(starts(play({ next: next(1), episodes: [{ season: 1, episode: 1, here: true, at: null, length: 2760, watched: false }] }), true)).toEqual({ label: 'Watch episode 1', short: 'Episode 1', left: '' });
  // Begun in the middle of one: the number stands there too
  expect(starts(play({ at: 1260, next: next(3), episodes: [{ season: 1, episode: 3, here: true, at: 1260, length: 2760, watched: false }] }), true)).toEqual({ label: 'Carry on episode 3', short: 'Episode 3', left: '25 min left' });
  expect(starts(play(), false)).toEqual({ label: 'Watch', short: '', left: '' });
  expect(starts(play({ at: 1260 }), false)).toEqual({ label: 'Carry on', short: '', left: '25 min left' });
  expect(starts(play({ watched: true }), false).label).toBe('Watch again');
});

test('trailers and extras: each with a picture of movo, and nothing where there is nothing', () => {
  expect(clipsOf(title())).toBeNull();
  // An older movo only knows trailers, and has no other wide pictures
  const old = clipsOf(title({ trailers: [video('a'), video('b')] }))!;
  expect(old.head).toBe('Trailers');
  expect(old.clips.map((c) => c.art)).toEqual(['/art/m-1/backdrop', '/art/m-1/backdrop']);
  expect(old.clips[0]!.at).not.toEqual(old.clips[1]!.at);
  const now = clipsOf(title({ trailers: [video('a')], videos: [video('a', 'trailer'), video('b', 'behind'), video('c', 'clip')], scenes: 2 }))!;
  expect([now.head, ...now.clips.map((c) => c.art)]).toEqual(['Trailers and extras', '/art/m-1/scene/1', '/art/m-1/scene/2', '/art/m-1/backdrop']);
  // The whole large picture stands at the top already, so a card shows a part of it as soon as others have their own
  expect(now.clips[2]!.at[2]).toBeGreaterThan(1);
  expect(clipsOf(title({ trailers: [video('a')], hasBackdrop: false }))).toMatchObject({ head: 'Trailer', clips: [{ art: '/art/m-1/poster' }] });
  expect(clipsOf(title({ trailers: [video('a')], hasBackdrop: false, hasPoster: false }))!.clips[0]!.art).toBeNull();
  // A part never shows anything beside the picture
  for (const c of clipsOf(title({ videos: Array.from({ length: 8 }, (_, i) => video(`${i}`, 'clip')) }))!.clips) for (const n of c.at.slice(0, 2)) { expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThanOrEqual(1); }
});

test('a press plays what was pressed, and only a trailer gives its turn to another one', () => {
  const t = title({ trailers: [video('a'), video('b')], videos: [video('a', 'trailer'), video('b', 'teaser'), video('c', 'behind')], scenes: 0 }), keys = (key: string | null) => turnsOf(t, key).map((v) => v.key);
  expect(keys(null)).toEqual(['a', 'b']);
  expect(keys('b')).toEqual(['b', 'a']);
  expect(keys('c')).toEqual(['c']);
  expect(keys('gone')).toEqual(['a', 'b']);
});

test('short facts stand beside each other, long ones alone, and none is lost', () => {
  const all: [string, string][] = [['Released', '2014'], ['Awards', 'Won one and was named for five others'], ['Length', '2 h 49 min'], ['Kind', 'Drama']];
  expect(pairs(all)).toEqual([[all[0]!, all[2]!], [all[1]!], [all[3]!]]);
  const rows = factsOf(title({ warnings: ['Violence', 'Strong language'] }), ['More scores', 'In a browser'], day);
  // On a line of its own, away from the age, because the two can come from different countries
  expect(rows.at(-2)).toEqual([['Contains', 'Violence, strong language']]);
  expect(rows.at(-1)).toEqual([['More scores', 'In a browser']]);
  for (const none of [title(), title({ warnings: [] })]) expect(factsOf(none, undefined, day).flat().some(([k]) => k === 'Contains')).toBe(false);
});

test('every small sign that can stand there has its line, without a dash and with an end', () => {
  expect(Object.keys(MEANS).sort()).toEqual(['4K', '5.1', '6.1', '7.1', 'AD', 'CC', 'Dolby Atmos', 'Dolby Vision', 'Full HD', 'HD', 'HDR', 'HDR10+', 'SD', 'SDH']);
  for (const x of Object.values(MEANS)) expect(x).toMatch(/^[^—–]+\.$/);
  expect(meansOf(title())).toEqual([]);
});

test('what goes out never has the address of this movo in it', () => {
  const t = { id: 's-1396', name: 'A series', year: 2008 };
  expect(sendOf(t)).toEqual({ name: 'A series (2008)', message: 'A series (2008)\nmovo://title/s-1396' });
  // The number stands behind the #, which a browser keeps to itself
  expect(sendOf(t, 'https://example.org/t/').message).toBe('A series (2008)\nhttps://example.org/t/#s-1396');
  expect(sendOf({ ...t, year: null }).name).toBe('A series');
});

test('the last line of an episode', () => {
  const ep = (x = {}) => ({ season: 1, number: 2, name: 'Part 2', airs: '2022-03-04', minutes: 47, picture: true, mark: 'here', ...x }) as never, t = title({ kind: 'series' }), one = (x = {}) => play({ episodes: [{ season: 1, episode: 2, here: true, at: null, length: 2760, watched: false, ...x }] });
  expect(footOf(cardOf(ep(), t, one()))).toEqual({ text: '47 min', more: '', icon: 'play', bar: 0, ink: null });
  expect(footOf(cardOf(ep(), t, one(), 'Hungarian'))).toMatchObject({ text: '47 min', more: 'no Hungarian subtitles' });
  expect(footOf(cardOf(ep(), t, one({ at: 1260 })))).toMatchObject({ text: '25 min left', icon: 'play', ink: null });
  expect(footOf(cardOf(ep(), t, one({ at: 1260 }))).bar).toBeGreaterThan(0.4);
  expect(footOf(cardOf(ep(), t, one({ watched: true })))).toMatchObject({ text: 'Watched', icon: 'check' });
  expect(footOf(cardOf(ep({ mark: 'missing' }), t, play()))).toMatchObject({ text: 'Missing', icon: 'warn', ink: 'need' });
  expect(footOf(cardOf(ep({ mark: 'none' }), t, play()))).toMatchObject({ icon: null, ink: null });
});

test('a phone leaves the line out as long as nothing is going on', () => {
  const me = { id: 'p1', name: 'Lili', role: 'member' } as never, here = title({ addedAt: '2026-12-01T10:00:00Z', copy: { coming: false, resolution: 1080, sound: ['English'], subtitles: [], size: 8e9 } as never });
  expect(calm(here, lineOf(here, me, { play: play() }))).toBe(true);
  expect(calm(title(), lineOf(title(), me))).toBe(false);
  const lacks = { ...here, kind: 'series' as const, seasons: [{ number: 1, episodes: 2, airs: null, marks: ['here', 'missing'] as never }] };
  expect(calm(lacks, lineOf(lacks, me, { play: play() }))).toBe(false);
  expect(holds(lacks.seasons[0]!)).toBe('1 of 2 here');
});

test('the sources name what somebody presses, and the TV keeps its words', () => {
  const t = title({ trailers: [video('a')] });
  expect(sourcesOf(t)).toEqual(['Trailers come from YouTube. Nothing is asked there until you press Trailer.']);
  expect(sourcesOf(t, 'a trailer')).toEqual(['Trailers come from YouTube. Nothing is asked there until you press a trailer.']);
});

test('what could upset somebody is one value, and only its first word is large', () => expect(warned(title({ warnings: ['Violence', 'Strong language', 'Smoking'] }))).toEqual(['Contains', 'Violence, strong language, smoking']));
test('an older server, or a database that knows nothing: no such line', () => { expect(warned(title())).toBeNull(); expect(warned(title({ warnings: [] }))).toBeNull(); });
