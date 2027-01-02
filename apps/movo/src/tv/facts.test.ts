import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { expect, test } from 'bun:test';
import type { TitleView } from '@/api/types';
import { infoOf, MORE_SCORES } from '@/phone/find/tells';
import { aloud, answered, clipRows, columnsOf, dayOf, holdSays, languagesOf, longOf, meansHere, playFirst, turnSays } from './facts';

test('every sentence ends once', () => {
  expect(aloud(['About episode 1, Last Orders', 'Who rings?', '', null, 'It ends well.', '1 April 2022'])).toBe('About episode 1, Last Orders. Who rings? It ends well. 1 April 2022.');
});
test('an episode says how long it is, and what is left of a begun one', () => {
  expect(longOf({ minutes: 53 }, { can: true, how: '12 min left' })).toBe('12 min left');
  expect(longOf({ minutes: 53 }, { can: false, how: 'Missing' })).toBe('53 min');
  expect(longOf({ minutes: null }, { can: false, how: 'Missing' })).toBe('');
});
test('one that comes says when, and never the day alone', () => {
  const date = (d: string) => `on ${d}`;
  expect(dayOf({ mark: 'soon', airs: '2027-01-03' }, { how: 'Comes tomorrow' }, date)).toBe('Comes tomorrow');
  expect(dayOf({ mark: 'soon', airs: null }, { how: 'No date yet' }, date)).toBe('No date yet');
  expect(dayOf({ mark: 'here', airs: '2022-04-01' }, { how: '53 min' }, date)).toBe('on 2022-04-01');
  expect(dayOf({ mark: 'missing', airs: null }, { how: 'Missing' }, date)).toBe('');
});
test('no fact gets lost, and an empty column is left out', () => {
  const all: [string, string][] = [['Released', '2022'], ['Country', 'Hungary'], ['Something new', 'yes']];
  expect(columnsOf(all)).toEqual([['Information', [['Released', '2022'], ['Something new', 'yes']]], ["Where it's from", [['Country', 'Hungary']]]]);
  expect(columnsOf([])).toEqual([]);
});
test('every row of the phone stands on a TV too, in the same words, and in its order within a column', () => {
  const day = new Date('2026-12-29T20:00:00Z'), all = { id: 'm-1', name: 'A film', originalName: 'Egy film', year: 2014, lastYear: null, released: '2014-11-07', running: false, minutes: 169, genres: ['Drama', 'Thriller'], language: 'Hungarian', by: [], cast: [], seasons: [], next: null, request: null, copy: null, files: null, addedAt: null, goneAt: null, owners: [], scores: [{ from: 'imdb', value: 8, outOf: 10, votes: 849_612, url: null, oldSince: null }], scoreCredits: [], awards: 'Won 2 prizes', trailers: [], status: null, age: { country: 'HU', from: 16 }, countries: ['Hungary'], studios: ['A studio'], networks: ['A channel'], collection: { id: 1, name: 'All of them', part: 2, of: 3 }, streaming: { services: [{ name: 'One' }, { name: 'Two' }], credit: 'JustWatch' } } as unknown as TitleView;
  for (const t of [{ ...all, kind: 'movie', networks: [] }, { ...all, kind: 'series', status: 'ended', collection: null }] as TitleView[]) {
    const rows = [...infoOf(t, day), MORE_SCORES], columns = columnsOf(rows), here = columns.flatMap(([, x]) => x);
    expect(rows.length).toBeGreaterThan(12);
    expect(columns.map(([head]) => head)).toEqual(['Information', "Where it's from", 'Elsewhere']);
    expect(rows.filter((x) => here.includes(x))).toEqual(rows);
    expect(here).toHaveLength(rows.length);
    for (const [, x] of columns) expect(x).toEqual(rows.filter((r) => x.includes(r)));
  }
});
test('a season says what holding OK does, and its menu what OK does', () => {
  const all = [{ done: false, label: 'Mark season 1 as watched' }, { done: true, label: 'Season 1 is watched' }, { done: true, label: 'The specials are watched' }];
  expect(all.map(holdSays)).toEqual(['Hold OK to mark season 1 as watched', 'Season 1 is watched. Hold OK to change that', 'The specials are watched. Hold OK to change that']);
  expect(all.map(turnSays)).toEqual(['Mark season 1 as watched', "I haven't watched season 1", "I haven't watched the specials"]);
});

// ---------- What came with the second look at Apple's page ----------

const title = (x: Partial<TitleView>) => ({ id: 's-1', kind: 'series', name: 'A series', trailers: [], hasBackdrop: true, hasPoster: true, addedAt: '2026-12-01', goneAt: null, copy: null, age: null, ...x }) as TitleView;
const video = (key: string, kind?: string) => ({ key, name: key, language: 'en', official: true, ...(kind ? { kind } : {}) }) as never;
test('trailers and extras are two rows, each only when there is something in it', () => {
  const both = clipRows(title({ videos: [video('a', 'trailer'), video('b', 'teaser'), video('c', 'behind')], scenes: 2 }));
  expect([both.trailers?.head, both.extras?.head]).toEqual(['Trailers', 'Extra']);
  // Each keeps the picture it has on a phone, also when it stands in the other row
  expect(both.trailers!.clips.map((c) => c.art)).toEqual(['/art/s-1/scene/1', '/art/s-1/scene/2']);
  expect(both.extras!.clips[0]!.art).toBe('/art/s-1/backdrop');
  expect(clipRows(title({}))).toEqual({ trailers: null, extras: null });
  // A movie has one row for both
  const film = clipRows({ ...title({ videos: [video('a', 'trailer'), video('c', 'behind')], scenes: 2 }), kind: 'movie' } as TitleView);
  expect([film.trailers?.head, film.trailers?.clips.length, film.extras]).toEqual(['Trailers and extras', 2, null]);
  // A server up to 0.4.0 only knows trailers
  expect(clipRows(title({ trailers: [video('a')] }))).toMatchObject({ trailers: { head: 'Trailer' }, extras: null });
});
const sound = (language: string | null, channels: number, x: { atmos?: boolean; describes?: boolean; comment?: boolean } = {}) => ({ language, name: '', channels, atmos: false, describes: false, comment: false, ...x }), words = (language: string, x: { sounds?: boolean; forced?: boolean } = {}) => ({ language, name: '', sounds: false, forced: false, ...x }), none = { sound: [], subtitles: [], next: null };
test('each language stands once in the list, with everything there is of it', () => {
  expect(languagesOf({ ...none, tracks: { sounds: [sound('English', 8, { atmos: true }), sound('English', 6), sound('English', 2, { describes: true }), sound('Hungarian', 2), sound(null, 1), sound('English', 2, { comment: true })], subtitles: [words('English'), words('English', { sounds: true }), words('French', { sounds: true }), words('Hungarian'), words('Klingon', { forced: true })] } })).toEqual([
    ['Sound', 'English (Dolby Atmos, 5.1, AD, commentary), Hungarian (stereo), Language not named (mono)'], ['Subtitles', 'English (also SDH), French (SDH), Hungarian, Klingon (only foreign words)'],
  ]);
});
test('without that it says which languages there are, and never what nobody has read', () => {
  expect(languagesOf({ ...none, sound: ['English', 'Hungarian'] })).toEqual([['Sound', 'English, Hungarian']]);
  expect(languagesOf({ ...none, sound: ['English'], tracks: null })).toEqual([['Sound', 'English']]);
  expect(languagesOf({ ...none, tracks: { sounds: [sound('English', 2)], subtitles: [] } })).toEqual([['Sound', 'English (stereo)'], ['Subtitles', 'None']]);
  expect(languagesOf(none)).toEqual([]); expect(languagesOf(undefined)).toEqual([]);
});
test('of a series it says which episode that is', () => {
  expect(languagesOf({ ...none, sound: ['English'], next: { season: 2, episode: 3 } as never }).at(-1)).toEqual(['Read from', 'Season 2, episode 3. Others can be different.']);
});
test('every sign on the page gets its line, and those in the list of languages too', () => {
  const copy = { coming: false, resolution: 2160, hdr: true, dolbyVision: false, sound: [], subtitles: [], size: 1, source: null, allResolution: 2160, allHdr: true, allDolbyVision: false, hasSubtitles: true } as never, t = title({ copy });
  expect(meansHere(t, []).map((x) => x.sign.text)).toEqual(['4K', 'HDR', 'CC']);
  expect(meansHere(t, [['Sound', 'English (Dolby Atmos, AD)'], ['Subtitles', 'English (also SDH)']]).map((x) => x.sign.text)).toEqual(['4K', 'HDR', 'Dolby Atmos', 'CC', 'SDH', 'AD']);
  expect(meansHere(title({}), [['Sound', 'English, Hungarian']])).toEqual([]);
  for (const x of meansHere(t, [])) expect(x.text).toEndWith('.');
});

test('who plays in it comes first, and who made it still has room', () => {
  const p = (id: number, as = '') => ({ id, name: `${id}`, as }) as never, ids = (l: { id: unknown }[]) => l.map((x) => x.id), cast = [1, 2, 3, 4].map((n) => p(n));
  expect(ids(playFirst([p(9, 'Director'), ...cast], cast, 5))).toEqual([1, 2, 3, 4, 9]);
  expect(ids(playFirst([p(9, 'Director'), p(8, 'Writer'), ...cast], cast, 4))).toEqual([1, 2, 9, 8]);
  // Somebody who made it and plays in it stands where they stand among those who play
  expect(ids(playFirst([p(3, 'Creator, Charles'), p(1), p(2), p(4)], cast, 11))).toEqual([1, 2, 3, 4]);
  expect(ids(playFirst([p(9, 'Director')], [], 11))).toEqual([9]); expect(playFirst([], [], 11)).toEqual([]);
});
test('what failed once counts as answered, also while somebody else asks it again', async () => {
  const client = new QueryClient(), of = { queryKey: ['x'], queryFn: () => Promise.reject(new Error('no')), retry: false }, first = new QueryObserver(client, of), off = first.subscribe(() => {});
  expect(answered(first.getCurrentResult())).toBe(false);
  await Bun.sleep(5);
  expect(answered(first.getCurrentResult())).toBe(true);
  // A second part of the page comes, and asks for the same
  const second = new QueryObserver(client, of), away = second.subscribe(() => {});
  expect([first.getCurrentResult().status, answered(first.getCurrentResult()), answered(second.getCurrentResult())]).toEqual(['pending', true, true]);
  off(); away(); client.clear();
});
