import { describe, expect, test } from 'bun:test';
import type { AudioTrack } from 'expo-video';
import type { PlayEven, PlayStart } from '../api/types';
import { placeOf, sameTrack, trackOf } from './even';

type Film = Pick<PlayStart, 'how' | 'even' | 'sounds'>;
const film = (on: number, n: number, even?: PlayEven | null, how: PlayStart['how'] = 'repack'): Film => ({ how, even, sounds: Array.from({ length: n }, (_, i) => ({ id: `in-${i + 1}`, on: i === on })) as PlayStart['sounds'] });
/** Two English sounds as movo names them: as they are, then both a little, then both a lot */
const NAMES = ['', ', a little even', ', a lot even'].flatMap((e) => [`1. English, Dolby Digital 5.1${e}`, `2. English, AAC stereo${e}`]);
const android = (names = NAMES) => names.map((name) => ({ id: `sound:${name}`, language: 'en', label: 'English', name, isDefault: false, autoSelect: false })) as unknown as AudioTrack[];
/** What an Apple TV set to English makes of a list with these languages: its first sound is called "English", the other English ones have movo's whole name, and every Hungarian one is "Hungarian" */
const apple = (...languages: string[]) => ['', ', a little even', ', a lot even'].flatMap((e, step) => languages.map((language, i) => { const name = `${i + 1}. ${language}${e}`; return { language, label: language !== 'en' ? 'Hungarian' : step || i ? name : 'English', name, isDefault: !step && !i, autoSelect: true }; })) as unknown as AudioTrack[];
const steps = (n: number, all: AudioTrack[]) => (['off', 'little', 'lot'] as const).flatMap((e) => Array.from({ length: n }, (_, i) => trackOf(film(i, n, e), all)));

describe('which of the sounds it is', () => {
  test('all as they are, then all a little even, then all a lot', () => {
    const all = (['off', 'little', 'lot'] as const).flatMap((e) => [0, 1].map((i) => placeOf(film(i, 2, e))));
    expect(all).toEqual([0, 1, 2, 3, 4, 5].map((at) => ({ at, of: 6 })));
    expect(placeOf(film(2, 3, 'lot'))).toEqual({ at: 8, of: 9 });
    expect(placeOf(film(0, 1, 'little', 'convert'))).toEqual({ at: 1, of: 3 });
  });
  test('a movo that does not know it, and a film where it can not be, have each sound once', () => { for (const even of [undefined, null]) expect(placeOf(film(1, 2, even))).toEqual({ at: 1, of: 2 }); });
  test('so has a file that goes out as it is', () => expect(placeOf(film(1, 2, 'off', 'asIs'))).toEqual({ at: 1, of: 2 }));
  test('nothing is on', () => expect(placeOf(film(-1, 2, 'little')).at).toBe(-1));
});

describe('the player\'s word for it', () => {
  for (const [name, all] of [['Apple', apple('en', 'en')], ['Android', android()]] as const) test(`each step of each English sound is another one on ${name}`, () => {
    expect(steps(2, all)).toEqual(all);
    for (const [i, a] of all.entries()) for (const [j, b] of all.entries()) expect(sameTrack(a, b)).toBe(i === j);
  });
  // The player would take the first "Hungarian" each time, and nobody would hear a step
  test('Apple can only be asked for the first Hungarian one', () => { const all = apple('en', 'hu'); expect(steps(2, all)).toEqual([all[0]!, all[1]!, all[2]!, null, all[4]!, null]); });
  test('so it is with two Hungarian sounds and no even sound', () => { const all = apple('en', 'hu', 'hu').slice(0, 3); expect([0, 1, 2].map((i) => trackOf(film(i, 3), all))).toEqual([all[0]!, all[1]!, null]); });
  // Apple's player leaves out a sound without a language. Another number means that the places aren't the same either
  test('it does not know all of them: nothing is guessed', () => {
    const all = apple('en', 'en');
    expect(trackOf(film(0, 2, 'little'), all.slice(1))).toBeNull(); expect(trackOf(film(0, 2, 'little'), [])).toBeNull(); expect(trackOf(film(0, 2, 'off'), all.slice(0, 2))).toBeNull(); expect(trackOf(film(0, 2), all)).toBeNull();
  });
});
