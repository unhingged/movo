import { expect, test } from 'bun:test';
import type { CopyView, TitleView } from '@/api/types';
import { lightSign, MEANS, meanOf, signOf, signsOf, sized, sizeOnly, soundSign } from './signs';

const copy: CopyView = { coming: false, resolution: 2160, hdr: true, dolbyVision: false, source: null, sound: ['English'], subtitles: ['English'], size: 24e9 };
const title = (x: Partial<TitleView> = {}, more: object = {}) => ({ kind: 'movie', addedAt: '2026-12-01T10:00:00Z', goneAt: null, age: { label: '12', country: 'HU' }, copy: { ...copy, ...more }, ...x }) as TitleView;
const words = (t: TitleView) => signsOf(t).map((s) => s.text).join(' '), spoken = (t: TitleView) => signsOf(t).map((s) => s.aloud).join(', ');
const ALL = { dolbyVision: true, atmos: true, hasSubtitles: true, sdh: true, audioDescription: true };
/** What the server says about a file it has read */
const read = (lines: number, more: object = {}) => ({ resolution: lines, hdr: false, allResolution: lines, allHdr: false, allDolbyVision: false, atmos: false, channels: 2, hasSubtitles: false, sdh: false, audioDescription: false, ...more });

test('a file that has everything, in this order, and only 4K is filled', () => {
  expect(words(title({}, ALL))).toBe('12+ 4K Dolby Vision Dolby Atmos CC SDH AD');
  expect(signsOf(title({}, ALL)).filter((s) => s.draw?.every((x) => x.full)).map((s) => s.text)).toEqual(['4K']);
  expect(spoken(title({}, ALL))).toBe('From 12 years, 4K, Dolby Vision, Dolby Atmos, subtitles, subtitles for the hard of hearing, audio description');
});

test('every file says how large its picture is, a small one too', () => {
  for (const [lines, sign] of [[240, 'SD'], [480, 'SD'], [576, 'SD'], [720, 'HD'], [1080, 'Full HD'], [1440, 'Full HD'], [2160, '4K'], [4320, '4K']] as const) { expect(words(title({ age: null }, read(lines)))).toBe(sign); expect(sized(title({}, read(lines)))).toBe(true); }
  expect(spoken(title({ age: null }, read(480)))).toBe('standard definition');
  expect(signsOf(title({ age: null }, read(480)))[0]!.thin).toBe(true);
  expect(signsOf(title({ age: null }, read(1080)))[0]!.draw).toEqual([{ text: 'Full' }, { text: 'HD', full: true }]);
});

test('a film that is cut wide is not taken for a smaller one', () => {
  // server/Movo.Play/Engine/Facts.cs looks at the width too: the lines are what 16:9 would have. This is the same sum, so that whoever changes one of the two sees what the signs say then
  const lines = (w: number, h: number) => { const unit = Math.max(h, Math.round((w * 9) / 16 / 8) * 8); return [[4000, 4320], [1800, 2160], [1300, 1440], [900, 1080], [650, 720], [540, 576], [400, 480], [0, unit]].find(([from]) => unit >= from!)![1]!; };
  for (const [w, h, sign] of [[3840, 1600, '4K'], [3840, 2160, '4K'], [1920, 800, 'Full HD'], [1920, 1080, 'Full HD'], [1440, 1080, 'Full HD'], [1280, 536, 'HD'], [1280, 720, 'HD'], [960, 720, 'HD'], [1024, 576, 'SD'], [720, 304, 'SD'], [720, 576, 'SD'], [640, 480, 'SD'], [320, 240, 'SD']] as const) expect([w, h, words(title({ age: null }, read(lines(w, h))))]).toEqual([w, h, sign]);
});

test('the light: one sign, the best that is true', () => {
  const light = (more: object) => words(title({ age: null }, read(2160, more)));
  expect(light({ allHdr: true })).toBe('4K HDR');
  expect(light({ allHdr: true, allHdr10Plus: true })).toBe('4K HDR10+');
  expect(light({ allHdr: true, allHdr10Plus: null })).toBe('4K HDR');
  expect(light({ allHdr: true, allDolbyVision: true, allHdr10Plus: true })).toBe('4K Dolby Vision');
  // It can't be HDR10+ without being HDR
  expect(light({ allHdr: false, allHdr10Plus: true })).toBe('4K');
  expect(lightSign('hdr10Plus').aloud).toBe('HDR10 plus');
});

test('the sound: only the best, and stereo has none', () => {
  const sound = (more: object) => words(title({ age: null }, read(1080, more)));
  for (const [channels, sign] of [[null, ''], [1, ''], [2, ''], [6, ' 5.1'], [7, ' 6.1'], [8, ' 7.1']] as const) expect(sound({ channels })).toBe(`Full HD${sign}`);
  expect(sound({ channels: 8, atmos: true })).toBe('Full HD Dolby Atmos');
  expect(soundSign(6, null)!.aloud).toBe('5.1 surround sound'); expect(soundSign(undefined, undefined)).toBeNull();
});

test('what the server does not say gets no sign', () => {
  expect(words(title())).toBe('12+ 4K HDR'); // an older server
  expect(words(title({}, { atmos: null, hasSubtitles: null, sdh: false, audioDescription: null }))).toBe('12+ 4K HDR');
  expect(words(title({}, { resolution: 1080, hdr: false, hasSubtitles: true }))).toBe('12+ Full HD CC');
  expect(words(title({ age: null }, { resolution: null, hdr: false }))).toBe('');
});

test('a title that is not here has only its age', () => {
  for (const x of [{ addedAt: null, copy: null }, { addedAt: null, copy: { ...copy, coming: true } }, { goneAt: '2026-12-28T10:00:00Z' }]) { expect(words(title(x))).toBe('12+'); expect(sized(title(x))).toBe(false); }
});

test('a copy that is on its way says nothing about the one that is here', () => expect(words(title({}, { ...ALL, coming: true }))).toBe('12+'));

test('a better copy has its sign only while it is really coming', () => {
  const ask = (more: object = {}, to: number | null = 2160) => ({ state: 'downloading', askedAt: '2026-12-20T10:00:00Z', stuck: null, paused: false, release: { facts: { resolution: to } }, ...more }) as never;
  const sign = (request: never, lines = 480, x: Partial<TitleView> = {}) => words(title({ age: null, request, ...x }, read(lines)));
  expect(sign(ask())).toBe('SD → 4K');
  expect(sign(ask({ state: 'importing' }, 1080), 720)).toBe('HD → Full HD');
  // Somebody only asked for it, or it is being looked for
  for (const state of ['asked', 'approved', 'searching', 'nothing', 'found', 'ready', 'declined']) expect(sign(ask({ state }))).toBe('SD');
  expect(sign(ask({ stuck: { code: 'stalled' } }))).toBe('SD'); expect(sign(ask({ paused: true }))).toBe('SD');
  // Not larger, or nobody knows how large
  expect(sign(ask({}, 576))).toBe('SD'); expect(sign(ask({}, null))).toBe('SD'); expect(sign(ask({ release: null }))).toBe('SD'); expect(sign(ask({}, 1080), 2160)).toBe('4K'); expect(sign(ask(), 2160)).toBe('4K');
  // It is here, and only its request isn't over yet
  expect(sign(ask(), 480, { addedAt: '2026-12-21T10:00:00Z' })).toBe('SD');
  // A request for a series is about episodes that are missing
  expect(sign(ask(), 480, { kind: 'series' })).toBe('SD');
  const s = signsOf(title({ age: null, request: ask() }, read(480, { allHdr: true })));
  expect(s.map((x) => x.aloud).join(', ')).toBe('standard definition, and 4K is on its way, HDR');
  expect(s[0]!.thin).toBe(true); expect(s[0]!.of).toBeUndefined();
  expect(meanOf(s[0]!)).toBe('A better copy is on its way. You have SD now, and 4K is coming.');
});

test('a series says what is true for each episode, and how far their sizes go', () => {
  const t = (more: object) => title({ kind: 'series' }, more), every = { allResolution: 2160, allHdr: true, allDolbyVision: true };
  expect(words(t({}))).toBe('12+'); // an older server
  expect(words(t(ALL))).toBe('12+ Dolby Atmos CC SDH AD'); expect(sized(t(ALL))).toBe(false);
  expect(words(t({ ...ALL, ...every }))).toBe('12+ 4K Dolby Vision Dolby Atmos CC SDH AD');
  // The best episode has Dolby Vision, and the others only HDR
  expect(words(t({ ...ALL, ...every, resolution: 1080, allResolution: 1080, allDolbyVision: false }))).toBe('12+ Full HD HDR Dolby Atmos CC SDH AD');
  expect(words(t({ dolbyVision: true, allResolution: null, allHdr: null, allDolbyVision: null }))).toBe('12+');
  const mixed = signsOf(t({ ...read(720), resolution: 1080 })).slice(1);
  expect(mixed.map((x) => [x.text, x.aloud, meanOf(x)])).toEqual([['HD – Full HD', 'from HD to Full HD', 'Its episodes differ. The smallest picture is HD, and the best one is Full HD.']]);
  expect(signsOf(t({ ...read(480), resolution: 2160 }))[1]!.aloud).toBe('from standard definition to 4K');
  // 480 and 576 are both SD, and a name that promises less than the smallest file changes nothing
  expect(words(t({ ...read(480), resolution: 576 }))).toBe('12+ SD'); expect(words(t({ ...read(1080), resolution: 720 }))).toBe('12+ Full HD');
});

test('a movie: what was read from the file counts more than its name', () => {
  expect(words(title({}, { resolution: 2160, hdr: true, allResolution: 1080, allHdr: false, allDolbyVision: false }))).toBe('12+ Full HD');
  expect(words(title({}, { resolution: 1080, hdr: false, allResolution: 2160, allHdr: true, allDolbyVision: true }))).toBe('12+ 4K Dolby Vision');
});

test('three answers of a real server', () => {
  // 3840 x 1600, 5.1, with audio description and SDH
  expect(words(title({}, read(2160, { channels: 6, sdh: true, audioDescription: true, hasSubtitles: true })))).toBe('12+ 4K 5.1 CC SDH AD');
  // Its name says 2160p HDR, and it is 1920 x 800 in stereo
  expect(words(title({}, read(1080, { hdr: true })))).toBe('12+ Full HD');
  // The same one in the first half minute: nothing has been read yet, and a promise is no sign
  const fresh = title({}, { allResolution: null, allHdr: null, allDolbyVision: null, atmos: null, channels: null, sdh: null, audioDescription: null, hasSubtitles: null });
  expect(words(fresh)).toBe('12+'); expect(sized(fresh)).toBe(false);
});

test('every sign but the age has one short line about it', () => {
  const all = [...[480, 720, 1080, 2160].map(sizeOnly), ...(['dolbyVision', 'hdr10Plus', 'hdr'] as const).map(lightSign), ...[6, 7, 8].map((n) => soundSign(n, false)!), soundSign(2, true)!, ...signsOf(title({ age: null }, ALL))];
  for (const s of all) expect(meanOf(s)).toMatch(/^[A-Z4][^—–]+\.$/);
  // None without a sign
  expect(Object.keys(MEANS).filter((x) => !all.some((s) => s.text === x))).toEqual([]);
  expect(meanOf(signOf({ label: '16', country: 'HU' })!)).toBeUndefined();
});

test('the age alone, for the top of Home', () => {
  expect(signOf({ label: '16', country: 'HU' })).toEqual({ text: '16+', aloud: 'From 16 years' });
  // An older movo doesn't say it
  expect(signOf(undefined)).toBeNull(); expect(signOf(null)).toBeNull();
});
