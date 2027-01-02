import { expect, test } from 'bun:test';
import type { PlayScreen, PlayStart } from '../api/types';
import { bright, dimOf, heavier, heavy, lighter, refused } from './light';

const film = (how: PlayStart['how'], ...facts: string[]) => ({ how, facts }), none = { hdr: [] }, some = { hdr: ['hdr10'] };

test('which films have HDR', () => {
  for (const x of ['HDR10', 'HDR10+', 'HLG', 'Dolby Vision']) expect(bright(film('repack', '1080p', x))).toBe(true);
  expect(bright(film('repack', '4K', 'Dolby Atmos'))).toBe(false);
});

test('how an HDR film gets onto a screen without it', () => {
  expect(dimOf(film('convert', '1080p', 'Dolby Vision'), none)).toBe('made');
  expect(dimOf(film('repack', '1080p', 'Dolby Vision'), none)).toBe('copied');
  expect(dimOf(film('convert', '1080p'), none)).toBe(null);
  expect(dimOf(film('convert', '1080p', 'Dolby Vision'), some)).toBe(null);
});

test('only a film that movo has to make anew because of its colours is asked for once more, smaller', () => {
  expect([heavy('made', false), heavy('copied', false), heavy(null, false)]).toEqual([true, false, false]);
  // Somebody chose the size, and "As it is" is one too
  expect(heavy('made', true)).toBe(false);
});

test('only what movo makes anew gets smaller', () => {
  const s = { video: [{ codec: 'h264', bits: 8, height: 2160 }, { codec: 'hevc', bits: 10, height: 2160 }], hdr: [] } as unknown as PlayScreen;
  expect(lighter(s).video.map((v) => v.height)).toEqual([720, 2160]);
  expect(s.video[0]!.height).toBe(2160);
});

test('a refused HDR film is asked for without HDR, and then as a normal picture', () => { expect(refused(some)).toBe(1); expect(refused(none)).toBe(2); });

test('picture subtitles make a film smaller that was copied until then, unless somebody chose the size', () => { expect([heavier('copied', false), heavier('copied', true), heavier('made', false), heavier(null, false)]).toEqual([true, false, false, false]); });
