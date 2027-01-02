import { expect, test } from 'bun:test';
import type { CarryOn, PlayTitle, TitleCard, TitleView } from '@/api/types';
import { item, list, pick, rows, type Item, type Why } from './pick';

const one = (id: string): Item => ({ id, title: id, above: '', text: null, genre: null, year: null, seconds: null, marks: [], play: '', more: '', picture: `${id}-1.jpg`, from: { back: '"b"', letters: '"l"', written: false } });
const ids = (n: number, of: string) => Array.from({ length: n }, (_, i) => `${of}${i + 1}`), all = async (id: string) => one(id), names = (x: Item[]) => x.map((i) => i.id).join(' ');
const film = (x: Partial<TitleView> = {}) => ({ id: 'm-1', kind: 'movie', name: 'Glass Orchard', overview: ' Two sisters. ', year: 2019, minutes: 118, genres: ['Drama', 'Crime', 'War'], hasBackdrop: true, age: null, standing: { kind: 'here', seasonsHere: 0 }, ...x }) as TitleView;
const place = (x: Partial<PlayTitle> = {}): PlayTitle => ({ titleId: 'm-1', at: null, length: 7079, watched: false, facts: [], sound: [], subtitles: [], next: null, episodes: [], waits: null, files: [], ...x });
const next = { season: 2, episode: 4, name: 'The Pier', length: 2820, hasStill: true }, alone = { app: 'com.unhingged.movo', several: false }, together = { ...alone, several: true };

test('what somebody carries on with comes first, then what is new, then what is popular', async () => {
  expect(names(await pick({ carry: ['a', 'b'], new: ['c'], popular: ['d'] }, all))).toBe('a b c d');
  expect(await pick({ carry: [], new: [], popular: [] }, all)).toEqual([]);
});
test('ten at most, and one long row leaves room for the others', async () => {
  expect(names(await pick({ carry: ids(20, 'c'), new: ids(20, 'n'), popular: ids(20, 'p') }, all))).toBe('c1 c2 c3 c4 n1 n2 n3 n4 p1 p2');
  // What the others leave free is filled up, still in the same order
  expect(names(await pick({ carry: ids(20, 'c'), new: ['n1'], popular: [] }, all))).toBe('c1 c2 c3 c4 c5 c6 c7 c8 c9 n1');
});
test('a title stands there once, and one that does not belong there is asked for once', async () => {
  const asked: string[] = [], look = async (id: string, why: Why) => { asked.push(`${why} ${id}`); return id === 'x' ? null : one(id); };
  expect(names(await pick({ carry: ['a', 'x'], new: ['x', 'b'], popular: ['a', 'b', 'c'] }, look))).toBe('a b c');
  expect(asked).toEqual(['carry a', 'carry x', 'new b', 'popular c']);
});
test('nobody is asked about more titles than there is room for', async () => {
  let asked = 0;
  await pick({ carry: ids(20, 'c'), new: ids(20, 'n'), popular: ids(20, 'p') }, async (id) => { asked++; return one(id); });
  expect(asked).toBe(10);
});
test('only what is here, and only with a wide picture', () => {
  const card = (id: string, kind: string, hasBackdrop = true) => ({ id, hasBackdrop, standing: { kind } }) as TitleCard;
  expect(rows([{ titleId: 'a' } as CarryOn], [card('b', 'here'), card('c', 'here', false)], [card('d', 'none'), card('e', 'part'), card('f', 'onTheWay'), card('g', 'here'), card('h', 'here', false)])).toEqual({ carry: ['a'], new: ['b'], popular: ['e', 'g'] });
  expect(item('popular', film({ standing: { kind: 'onTheWay' } as TitleView['standing'] }), place(), alone)).toBeNull();
  expect(item('carry', film({ hasBackdrop: false }), place({ at: 60 }), alone)).toBeNull();
  expect(item('new', film({ id: 's-1', kind: 'series' }), place(), alone)).toBeNull(); // the next episode isn't here
});
test('what a film says and opens', () => {
  expect(item('carry', film(), place({ at: 1200, facts: ['4K', 'Dolby Vision', 'Dolby Atmos'], sound: ['English'] }), alone)).toEqual({
    id: 'm-1', title: 'Glass Orchard', above: 'Carry on watching', text: 'Two sisters.', genre: 'Drama, Crime', year: 2019, seconds: 7080, marks: ['4k', 'dolbyVision', 'atmos'],
    play: 'com.unhingged.movo://player?id=m-1', more: 'com.unhingged.movo://title/m-1',
  });
  expect(item('new', film({ overview: ' ', genres: [], minutes: null, year: null }), place({ length: null, facts: ['1080p', 'HDR10'] }), alone)).toMatchObject({ above: 'New in your library', text: null, genre: null, year: null, seconds: null, marks: ['hd', 'hdr'] });
});
test('a series says how long the next episode is, and leaves the choice of it to movo', () => {
  const s = item('carry', film({ id: 's-1', kind: 'series', minutes: 60, standing: { kind: 'part' } as TitleView['standing'] }), place({ next }), alone);
  expect(s).toMatchObject({ seconds: 2820, play: 'com.unhingged.movo://player?id=s-1' });
});
test('nothing that somebody has seen or begun is called new or popular', () => {
  for (const why of ['new', 'popular'] as const) for (const p of [{ at: 90 }, { watched: true }]) expect(item(why, film(), place(p), alone)).toBeNull();
});
test('a title for adults stands there only for the one person who carries on with it', () => {
  for (const label of ['18', '18+', 'NC-17', 'TV-MA', 'R18', 'R18+', 'X', '19']) {
    const t = film({ age: { label, country: 'HU' } });
    expect([label, item('carry', t, place({ at: 60 }), alone)?.id, item('carry', t, place({ at: 60 }), together), item('new', t, place(), alone), item('popular', t, place(), alone)]).toEqual([label, 'm-1', null, null, null]);
  }
  for (const label of ['16', '12', 'PG-13', 'R', 'KN', 'TV-14', 'U', '0+']) expect(item('new', film({ age: { label, country: 'HU' } }), place(), together)?.id).toBe('m-1');
});
test('the list is the same all week, and ends after about a month', () => {
  const day = 86_400_000, now = Date.parse('2026-12-28T10:00:00Z'), until = (at: number) => (JSON.parse(list([], at)) as { until: number }).until * 1000;
  expect(list([one('a')], now)).toBe(list([one('a')], now + day));
  for (let d = 0; d < 15; d++) { const left = (until(now + d * day) - now - d * day) / day; expect(left).toBeGreaterThanOrEqual(28); expect(left).toBeLessThanOrEqual(35); }
});
