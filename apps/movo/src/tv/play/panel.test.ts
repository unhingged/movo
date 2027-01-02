import { expect, mock, test } from 'bun:test';
import type { subsOf as Subs } from './panel';

mock.module('../../api/device', () => ({ DEVICE: { kind: 'appleTv', tv: true, tablet: false } }));
const { moved, soundOf, speedOf, spotsOf, subsOf } = await import('./panel');

const film = { titleId: 'm-1', how: 'asIs', why: [], facts: ['4K', 'HDR10'], rate: 40_000, sounds: [{ id: 'a', name: 'English, Dolby TrueHD 5.1', on: true }, { id: 'b', name: 'Hungarian, AC3 5.1', on: false }], subtitles: [{ id: 'en', name: 'English', picture: false, fresh: false }, { id: 'hu', name: 'Hungarian', picture: false, fresh: true }], finds: null } as never as Parameters<typeof Subs>[0];
const with_ = (more: object) => ({ ...(film as object), ...more }) as typeof film, likes = { size: 'normal', dress: 'box', all: false } as const;
const p = (more: object = {}) => ({ subtitle: null, move: 0, speed: 1, most: 0, light: false, dim: null, ...more }) as never as Parameters<typeof Subs>[1];
const find = (code: string, name: string, reads: boolean, state = 'missing', why: string | null = null) => ({ language: { code, name }, reads, state, why });
const lines = (parts: ReturnType<typeof subsOf>) => spotsOf(parts).all.map((l) => l.map((c) => c.id).join(' '));

test('without subtitles there is nothing to set about them', () => { expect(lines(subsOf(film, p(), likes))).toEqual(['sub:', 'sub:en', 'sub:hu']); expect(spotsOf(subsOf(film, p(), likes)).now).toBe('sub:'); });
test('with them their size, their look and when they come', () => { const s = subsOf(film, p({ subtitle: film.subtitles[1] }), likes); expect(lines(s)).toEqual(['sub:', 'sub:en', 'sub:hu', 'size:small size:normal size:large', 'dress:box dress:shadow dress:yellow', 'move:-1 move:1']); expect(spotsOf(s).now).toBe('sub:hu'); });
test('those that are pictures can not be changed', () => { expect(lines(subsOf(film, p({ subtitle: { ...film.subtitles[0], picture: true } }), likes))).not.toContain('move:-1 move:1'); });
test('a language that somebody reads has a row, the others wait behind one', () => {
  const f = with_({ finds: [find('de', 'German', true), find('fr', 'French', false), find('es', 'Spanish', false)] });
  expect(lines(subsOf(f, p(), likes)).slice(3, 5)).toEqual(['find:de', 'finds']);
  expect(lines(subsOf(f, p(), { ...likes, all: true })).slice(3, 6)).toEqual(['find:de', 'find:fr', 'find:es']);
});
test('what movo is at can be read and not pressed', () => {
  const s = subsOf(with_({ finds: [find('de', 'German', true, 'looking'), find('fr', 'French', true, 'none', 'None of them fits this copy.'), find('es', 'Spanish', true, 'waits', 'It goes on tomorrow.')] }), p(), likes), rows = s.flatMap((x) => (x.kind === 'few' && !x.one ? x.rows : []));
  expect(rows.map((r) => [r.name, r.says])).toEqual([['Looking for German', 'You can go on watching meanwhile.'], ['Find French', 'None of them fits this copy.'], ['Spanish', 'It goes on tomorrow.']]); expect(lines(s)).toContain('find:fr'); expect(lines(s)).not.toContain('find:de');
});
test('speed, picture and why', () => { const s = speedOf(film, p()); expect(lines(s)).toEqual(['rate:0.75 rate:1 rate:1.25 rate:1.5', 'most:0', 'most:8000', 'most:4000', 'most:1500']); expect(spotsOf(s).now).toBe('rate:1'); expect(s.at(-1)).toMatchObject({ kind: 'how', word: 'As it is.' }); });
test('an HDR film on a TV without HDR has the size ticked that plays', () => {
  const s = speedOf(with_({ how: 'convert', why: ["This screen can't show HDR, so movo turns it into a normal picture."] }), p({ most: 4000, light: true, dim: 'made' })), rows = s.flatMap((x) => (x.kind === 'few' ? x.rows : []));
  expect(rows.map((r) => [r.name, r.says, r.on])).toEqual([['As it is', '1080p, without HDR', false], ['Good', '1080p. 3.6 GB an hour', false], ['Small', '720p. 1.8 GB an hour', true], ['Very small', '480p, for a bad line. 0.7 GB an hour', false]]);
  expect(s.at(-1)).toMatchObject({ kind: 'how', word: 'Converted.', text: "This TV can't show HDR, so movo turns it into a normal picture." });
});
test('earlier and later', () => { expect([0, -0.5, 1, 1.5].map(moved)).toEqual(['As they are', '0.5 s earlier', '1 s later', '1.5 s later']); });
test('each sound is a row, and says what kind it is', () => { const s = soundOf(film); expect(lines(s)).toEqual(['sound:a', 'sound:b']); expect(spotsOf(s).now).toBe('sound:a'); expect(s[1]).toMatchObject({ rows: [{ name: 'English', says: 'Dolby TrueHD 5.1', on: true }, { name: 'Hungarian', says: 'AC3 5.1', on: false }] }); });
test('how even it is stands under the sounds', () => {
  const s = soundOf(with_({ even: 'little' })); expect(lines(s)).toEqual(['sound:a', 'sound:b', 'even:off even:little even:lot']); expect(spotsOf(s).now).toBe('sound:a');
  expect(s.slice(2)).toMatchObject([{ kind: 'head', text: 'Even sound' }, { kind: 'seg', items: [{ name: 'Off', on: false }, { name: 'A little', on: true }, { name: 'A lot', on: false }] }, { kind: 'how', text: 'Loud parts get quieter, voices get clearer.' }]);
});
test('a movo from before, and a film that can not have it, say nothing of it', () => { for (const more of [{}, { even: null }, { even: 'off', sounds: [] }]) expect(JSON.stringify(soundOf(with_(more)))).not.toContain('even'); });
test('a menu with nothing to choose says so, and that has the focus', () => { expect(spotsOf(subsOf(with_({ subtitles: [], finds: null }), p(), likes))).toEqual({ all: [[{ id: 'note', x: 0, w: 1 }]], now: 'note' }); expect(lines(soundOf(with_({ sounds: [] })))).toEqual(['note']); });
