import { expect, test } from 'bun:test';
import type { Credit, EpisodeView, PersonView, PlayTitle, SeasonView, TitleView } from '@/api/types';
import { groupsOf, knowsAll, peopleOf } from '@/api/makers';
import { asked, backTo, beginsAt, cardOf, copyOf, infoOf, lineOf, seasonHas, seasonLine, sourcesOf } from './tells';

const now = Date.parse('2026-12-29T20:00:00Z'), day = new Date(now);
const who = (role: string) => ({ id: 'p1', name: 'Lili', role }) as PersonView, me = who('member'), boss = who('owner');
const title = (x: Partial<TitleView> = {}): TitleView => ({ id: 'm-1', kind: 'movie', name: 'A film', originalName: 'A film', year: 2014, lastYear: null, released: '2014-11-07', running: false, minutes: 169, genres: ['Drama'], language: 'English', by: [], cast: [], seasons: [], next: null, request: null, copy: null, files: null, addedAt: null, goneAt: null, owners: ['Zoé'], scores: [], scoreCredits: [], awards: null, trailers: [], status: null, age: null, countries: [], studios: [], networks: [], collection: null, streaming: null, ...x }) as unknown as TitleView;
const play = (x: Partial<PlayTitle> = {}): PlayTitle => ({ titleId: 'm-1', at: null, length: 10140, watched: false, facts: [], sound: [], subtitles: [], next: null, episodes: [], waits: null, files: [], ...x });
const copy = { coming: false, resolution: 2160, hdr: true, dolbyVision: false, source: null, sound: ['English', 'Hungarian'], subtitles: [], size: 24e9 };
const season = (number: number, ...marks: SeasonView['marks']): SeasonView => ({ number, episodes: marks.length, airs: '2022-02-18', marks });
const ep = (number: number, x: Partial<EpisodeView> = {}): EpisodeView => ({ season: 1, number, name: `Part ${number}`, airs: '2022-03-04', minutes: 47, picture: true, mark: 'here', ...x });
const seen = (episode: number, watched = false, at: number | null = null, s = 1) => ({ season: s, episode, here: true, at, length: 2760, watched });

test('one line says how it stands', () => {
  const film = title({ addedAt: '2026-12-01T10:00:00Z', copy }), line = (t: TitleView, p?: PlayTitle, as = me) => { const l = lineOf(t, as, { play: p, going: p?.at ? ({ at: p.at, watchedAt: '2026-12-28T19:00:00Z' } as never) : undefined }, now); return [l.head, l.rest, l.tone]; };
  // Its size is one of the small signs over it
  expect(line(film, play())).toEqual(['Ready to watch,', 'with English and Hungarian sound', null]);
  expect(line(title({ addedAt: '2026-12-01T10:00:00Z', copy: { ...copy, resolution: 1080 } }), play())).toEqual(['Ready to watch,', 'with English and Hungarian sound', null]);
  // movo hasn't read the file yet, so there is no sign
  expect(line(title({ addedAt: '2026-12-01T10:00:00Z', copy: { ...copy, resolution: 1080, allResolution: null } }), play())).toEqual(['Ready to watch', 'in 1080p, with English and Hungarian sound', null]);
  expect(line(title({ addedAt: '2026-12-01T10:00:00Z', copy: { ...copy, resolution: null } }), play())).toEqual(['Ready to watch,', 'with English and Hungarian sound', null]);
  expect(line(film, play({ at: 3852 }))).toEqual(['You stopped yesterday', '', null]);
  expect(line(film, play({ watched: true }))).toEqual(['You have watched it', '', null]);
  expect(line(title())).toEqual(['Not in the library yet.', 'movo is looking at what is out there.', null]);
  expect(line(title({ goneAt: '2026-12-28T10:00:00Z', files: [] }), undefined, boss)).toEqual(['The file is gone.', 'Somebody deleted or moved it yesterday. If it comes back, movo sees it by itself.', 'need']);
  const series = title({ id: 's-1', kind: 'series', addedAt: '2026-12-01T10:00:00Z', seasons: [season(1, 'here', 'here')] }), next = { season: 1, episode: 2, name: 'Half Loop', length: 2820, hasStill: true };
  expect(line(series, play({ next, episodes: [seen(1, true), seen(2)] }))).toEqual(['Season 1, episode 2.', 'Half Loop, 47 min', null]);
  expect(line(series, play({ at: 600, next, episodes: [seen(1, true), seen(2, false, 600)] }))[0]).toBe('You stopped yesterday in season 1, episode 2');
  expect(line({ ...series, seasons: [season(1, 'here', 'missing')] }, play())[2]).toBe('need');
});

test('movo only says that it is looking for as long as it can be known', () => {
  const data = { looking: true, forecast: null, needsYes: false } as never, at = 1_000_000, ask = (x: { error?: unknown; errorUpdatedAt?: number; data?: never } = {}, far = false) => { const a = asked({ data, error: null, errorUpdatedAt: 0, dataUpdatedAt: at, ...x }, far); return lineOf(title(), me, { ask: a }, now).rest; };
  expect(ask()).toBe('movo is looking at what is out there.');
  // One failure, and it is asked again at once
  expect(ask({ error: new Error('502'), errorUpdatedAt: at + 1000 })).toBe('movo is looking at what is out there.');
  expect(ask({ error: new Error('502'), errorUpdatedAt: at + 12_000 })).toBe('movo can look for a copy.');
  expect(ask({ error: new Error('offline'), errorUpdatedAt: at + 1000 }, true)).toBe('movo can look for a copy.');
  // What it had found stays
  const offer = { looking: true, needsYes: false, forecast: { offer: { facts: { resolution: 1080 } }, size: 4e9, minutes: null, short: 0, episodes: 1 } } as never;
  expect(ask({ data: offer, error: new Error('502'), errorUpdatedAt: at + 12_000 })).toMatch(/^movo found it in /);
});

test('the copy in one line, and nothing for what is not out yet', () => {
  const specs = { head: 'Your copy', cells: [['Picture', '4K, HDR', 'Sharp on a big TV'], ['Sound', 'English', 'The original'], ['Size', '24 GB', '2 h 49 min']] as [string, string, string][] };
  expect(copyOf(title({ addedAt: 'x', copy }), specs, { tone: 'need', icon: 'warn', head: 'No Hungarian subtitles yet', sub: 'movo looks for them tonight', to: { on: 'all' } }, day)).toMatchObject({ kind: 'have', bits: ['4K HDR', 'English', '24 GB'], sub: 'No Hungarian subtitles yet. movo looks for them tonight', tone: 'need' });
  const would = { head: "What you'd get", cells: [['Picture', 'Not known', ''], ['Sound', 'English', ''], ['Subtitles', 'English and German', ''], ['Size', '8 GB', '']] as [string, string, string][] };
  expect(copyOf(title(), would, null, day)).toMatchObject({ kind: 'would', bits: ['English', '8 GB'], sub: 'English and German subtitles', rows: [['Picture', 'Not known', ''], ['Sound', 'English', ''], ['Size', '8 GB', '']] });
  expect(copyOf(title({ released: '2027-03-04' }), would, null, day)).toBeNull();
});

test('Information leaves out what movo does not know', () => {
  const t = title({ age: { label: '16', country: 'HU' }, scores: [{ from: 'imdb', value: 8.7, outOf: 10, votes: 2_412_345, url: null, oldSince: null }], streaming: { country: 'HU', services: [{ id: '1', name: 'One' }, { id: '2', name: 'Two' }], credit: 'JustWatch' } as never });
  expect(infoOf(t, day)).toEqual([['Released', '2014'], ['Length', '2 h 49 min'], ['Age', 'From 16, in Hungary'], ['Kind', 'Drama'], ['Original language', 'English'], ['At IMDb', '2.4 million votes'], ['Streaming on', 'One and Two']]);
  expect(sourcesOf(t).at(-1)).toBe('Where it streams comes from JustWatch.');
  expect(infoOf(title({ kind: 'series', minutes: 47, status: 'ended', scores: [{ from: 'imdb', value: 8, outOf: 10, votes: 849_612, url: null, oldSince: null }] }), day)).toContainEqual(['At IMDb', '850,000 votes']);
  expect(infoOf(title({ released: '2027-03-04' }), day)[0]![1]).toContain('4 March');
});

test('who made it comes first, and everybody is there once', () => {
  const p = (id: number, name: string, as: string | null = null): Credit => ({ id, name, as });
  expect(peopleOf({ kind: 'series', by: [p(1, 'Steve'), p(2, 'John')], cast: [p(1, 'Steve', 'Charles'), p(3, 'Selena', 'Mabel')] }).map((x) => [x.id, x.as])).toEqual([[1, 'Creator, Charles'], [2, 'Created by'], [3, 'Mabel']]);
  expect(peopleOf({ kind: 'movie', by: [], cast: [], people: [p(9, 'New', 'Director')] })).toHaveLength(1);
  expect(groupsOf({ cast: [], crew: [p(1, 'Wes', 'Director, writer')] })).toEqual([['Crew', [p(1, 'Wes', 'Director, writer')]]]);
  expect([knowsAll({}), knowsAll({ everybody: null }), knowsAll({ everybody: 0 }), knowsAll({ everybody: 21 })]).toEqual([false, false, false, true]);
});

test('the row of episodes begins where somebody goes on', () => {
  const eps = [ep(1), ep(2), ep(3, { mark: 'missing' }), ep(4)], on = play({ next: { season: 1, episode: 2, name: '', length: null, hasStill: false }, episodes: [seen(1, true), seen(2)] });
  expect([beginsAt(1, eps, on), beginsAt(1, eps, play()), beginsAt(1, [ep(1), ep(2)], play())]).toEqual([1, 2, 0]);
  expect(seasonHas(season(1, 'here', 'missing'))).toBe('1 missing');
  expect(seasonHas(season(2, 'none', 'none'))).toBe('Not here');
  expect(seasonLine(season(1, 'here', 'here'), eps.slice(0, 2))).toBe('2 episodes, 2022. All here');
  expect(cardOf(ep(2), title({ kind: 'series' }), play({ episodes: [seen(2, false, 1260)] }), 'Hungarian')).toMatchObject({ can: true, how: '25 min left', mute: 'No Hungarian subtitles yet', aloud: 'Carry on with episode 2, Part 2. 25 min left. No Hungarian subtitles yet' });
  expect(cardOf(ep(3, { mark: 'missing' }), title({ kind: 'series' }), play())).toMatchObject({ can: false, how: 'Missing', tone: 'need', gap: true });
});

test('taking a mark back leaves alone what was watched before', () => {
  const p = play({ episodes: [seen(1, true), seen(2), seen(1, false, null, 2), seen(2, false, null, 2)] });
  expect(backTo(p, true, null, null)).toEqual([{ on: false, season: 1, episode: 2 }, { on: false, season: 2, episode: null }]);
  expect(backTo(p, true, 2, null)).toEqual([{ on: false, season: 2, episode: null }]);
  expect(backTo(p, false, 1, null)).toEqual([{ on: true, season: 1, episode: null }]);
  expect(backTo(p, true, 1, 2)).toEqual([{ on: false, season: 1, episode: 2 }]);
});
