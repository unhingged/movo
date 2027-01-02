import { expect, test } from 'bun:test';
import type { PlayTitle } from '@/api/types';
import { average, ink, shade } from './colour';
import { FAIR, fits, fold, name, read } from './near';
import { bestFirst, chosen, narrowed, NONE, start, times } from './narrow';
import { over, part, plays, rest, seen, since, stop, verb } from './watch';
import { added, age, dated, here, score, span } from './words';
import { firstMissing, wanted } from './wanted';

const now = Date.parse('2026-12-29T20:00:00Z');
const film = (x: Partial<PlayTitle> = {}): PlayTitle => ({ titleId: 'm-1', at: null, length: 10140, watched: false, facts: [], sound: [], subtitles: [], next: null, episodes: [], waits: null, files: [], ...x });
const e = (episode: number, watched = false, at: number | null = null) => ({ season: 1, episode, here: true, at, length: 2760, watched });
const next = (episode: number) => ({ season: 1, episode, name: 'Announcement', length: 2820, hasStill: true });

test('a film: begin, carry on, again', () => {
  expect([verb(undefined), verb(film()), verb(film({ at: 3852 })), verb(film({ watched: true }))]).toEqual(['Watch', 'Watch', 'Carry on, 1 h 45 min left', 'Watch again']);
  expect(plays(film({ watched: true }))).toEqual({ from: 0 });
  expect(part(film({ at: 5070 }))).toBe(0.5);
  expect(stop(film({ at: 3852 }), { at: 3852, watchedAt: '2026-12-28T19:00:00Z' } as never, now)).toEqual({ head: 'You stopped yesterday', sub: 'At 1:04:12 of 2:49:00.' });
  expect(stop(film(), undefined, now)).toBeNull();
});

test('a series: the next episode, one that was begun, and all seen', () => {
  const on = film({ length: 2820, next: next(9), episodes: [e(8, true), e(9)] }), half = film({ at: 1260, length: 2760, next: next(4), episodes: [e(3, true), e(4, false, 1260)] }), done = film({ watched: true, episodes: [e(1, true), e(2, true)], waits: { season: 2, number: 1 } });
  expect([verb(on), verb(half), verb(done)]).toEqual(['Watch episode 9', 'Carry on, 25 min left', 'Watch again']);
  expect(stop(on, undefined, now)).toEqual({ head: 'Next is episode 9', sub: 'Announcement, 47 min.' });
  expect(over(done) && plays(done)).toEqual({ season: 1, episode: 1, from: 0 });
  expect(stop(done, undefined, now)?.sub).toBe('Season 2, episode 1 comes next.');
  expect(seen(half, { season: 1, number: 4 })).toMatchObject({ known: true, watched: false, left: '25 min left', next: true });
  expect(verb(film({ length: 2760, next: next(1), episodes: [e(1), e(2)] }))).toBe('Watch');
});

test('under a card', () => {
  expect(rest({ episode: 9, at: 0, length: 2820 })).toBe('Episode 9, 47 min');
  expect(rest({ episode: null, at: 3852, length: 10140 })).toBe('1 h 45 min left');
  expect(since({ at: 0, watchedAt: '2026-12-28T19:00:00Z' }, now)).toBe('Next for you');
});

test('the filters', () => {
  expect(start('series')).toEqual({ ...NONE, kind: 'series' });
  expect(narrowed('Comedy', { ...NONE, genre: 'Comedy' })).toBe(false);
  expect(narrowed('Comedy', { ...NONE, genre: 'Comedy', rating: '7' })).toBe(true);
  expect(bestFirst({ ...NONE, genre: 'Comedy' }) && !bestFirst({ ...NONE, genre: 'Comedy', year: '2024' })).toBe(true);
  expect(chosen({ ...NONE, kind: 'movie', year: 'older', rating: '8', service: '9' }, { genres: [], languages: [], services: [{ id: '9', name: 'Netflix' }], region: 'HU' } as never).map(([, t]) => t)).toEqual(['Movies', 'Before 1980', '8 or better', 'On Netflix']);
  expect(times(2026).map(([, t]) => t)).toEqual(['2026', '2025', '2020s', '2010s', '2000s', '1990s', '1980s', 'Before 1980']);
});

test('spelling mistakes still find it', () => {
  const like = (typed: string, to: string) => fits(read(typed, 2026), [name(to)], null).like;
  expect(like('intersteler', 'Interstellar')).toBeGreaterThan(FAIR);
  expect(like('intersteler', 'Coco')).toBeLessThan(FAIR);
  expect(fold('Shōgun')).toBe('shogun');
});

test('words', () => {
  expect([span([1, 2, 3, 4]), span([1, 3])]).toEqual(['1 to 4', '1 and 3']);
  expect(age({ label: '16', country: 'HU' })).toEqual(['16+', 'From 16 years']);
  expect(score({ from: 'rottenTomatoes', value: 73, outOf: 100, votes: null, url: null, oldSince: null }).aloud).toBe('Rotten Tomatoes: 73% of critics');
});

test('the last six searches, each once', () => {
  expect(added(['Dune', 'a', 'b', 'c', 'd', 'e'], ' dune ')).toEqual(['dune', 'a', 'b', 'c', 'd', 'e']);
  expect(added([], '  ')).toEqual([]);
});

test('the dark of a picture keeps white words readable', () => {
  const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
  for (const c of [[250, 220, 40], [30, 90, 200], [128, 128, 128], [255, 0, 0]] as [number, number, number][]) expect(1.05 / (lum(shade(c)) + 0.05)).toBeGreaterThan(14);
  expect(average('00TI:j')).not.toBeNull();
  expect(average('')).toBeNull();
});

// ---------- Not here yet, under the library ----------

const stand = (kind: 'none' | 'onTheWay' | 'part' | 'here', seasonsHere = 0, seasonsMissing = 0) => ({ kind, requestId: null, state: null, seasonsHere, seasonsMissing, percent: 0, stuck: null, holdUntil: null, paused: false });
const card = (id: string, standing = stand('none')) => ({ id, kind: id.startsWith('s-') ? 'series' as const : 'movie' as const, name: id, year: 2020, overview: '', rating: null, genres: [], standing, hasPoster: true, hasBackdrop: true, hasLettering: false, minutes: null, seasons: null, comes: null });
const gap = (id: string, seasons: number[], missing: number, goneAt: string | null = null) => ({ title: card(id, stand('part', seasons.length, missing)), resolution: null, size: 0, addedAt: '', episodesMissing: 3, goneAt, seasons, lacks: null });

test('a series is here as soon as something of it is, also without one whole season', () => {
  expect([stand('part', 0, 3), stand('part', 2, 1), stand('here'), stand('onTheWay', 1), stand('onTheWay'), stand('none')].map((s) => here(card('s-1', s)))).toEqual([true, true, true, true, false, false]);
});
test('the first missing season, and none for a series that counts in years', () => {
  expect([firstMissing([1]), firstMissing([1, 2, 4]), firstMissing([2, 3]), firstMissing([]), firstMissing([2019, 2020])]).toEqual([2, 3, 1, 1, null]);
});
test('missing seasons come first, then what is popular and really not here', () => {
  const all = wanted([gap('s-1', [1], 1), gap('s-2', [1, 2], 0), gap('s-3', [1], 1, '2026-12-01')], [card('m-1'), card('m-2', stand('here')), card('m-3', stand('onTheWay')), card('s-1', stand('part', 1, 1)), card('s-4', stand('part')), card('m-1')], 'all', 9);
  expect(all.map((w) => [w.title.id, w.season])).toEqual([['s-1', 2], ['m-1', null], ['m-3', null]]);
});
test('only films, only series, and never more than fit', () => {
  const popular = [card('m-1'), card('s-5'), card('m-2'), card('m-3')], gaps = [gap('s-1', [1], 1)];
  expect(wanted(gaps, popular, 'movie', 9).map((w) => w.title.id)).toEqual(['m-1', 'm-2', 'm-3']);
  expect(wanted(gaps, popular, 'series', 9).map((w) => w.title.id)).toEqual(['s-1', 's-5']);
  expect(wanted(gaps, popular, 'all', 2)).toHaveLength(2);
});

test('only a black lettering is painted white, and one that lets nothing through is none', () => {
  /** The beginning of a thumbhash as expo-image writes it: this light on average, in these colours */
  const hash = (light: number, clear = true, p = 32, q = 32) => { const n = Math.round(light * 63) | (p << 6) | (q << 12) | (clear ? 1 << 23 : 0); return `${Buffer.from([n & 255, (n >> 8) & 255, n >> 16]).toString('base64')}AAAA`; };
  expect([0, 0.02, 0.11].map((l) => ink(hash(l)))).toEqual(['dark', 'dark', 'dark']);
  // Measured: red and blue, yellow with a thick black edge, two in gold, white
  expect([ink(hash(0.27, true, 36, 44)), ink(hash(0.33, true, 36, 28)), ink(hash(0.4, true, 38, 28)), ink(hash(0.48, true, 41, 37)), ink(hash(0.49, true, 41, 37)), ink(hash(0.89))]).toEqual(Array(6).fill('light'));
  expect(ink(hash(0.1, false))).toBe('');
});
test('a film says when it came out and how long it runs, as far as movo knows', () => {
  expect([dated({ year: 2019, minutes: 133 }), dated({ year: 2019, minutes: null }), dated({ year: null, minutes: 45 }), dated({ year: null, minutes: null })]).toEqual(['2019, 2 h 13 min', '2019', '45 min', '']);
});
