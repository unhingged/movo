import { describe, expect, test } from 'bun:test';
import type { Shown } from '@/api/library';
import { emptySays, filterAloud, filtered, filterSays } from './sifted';

const all: Shown = { kind: 'all', gaps: false, subtitles: false, genre: '', sort: '', q: '' }, boss = { admin: true, folders: 2 }, scan = { waiting: 3, running: false, problem: null as string | null, key: true };

describe('the entry that narrows', () => {
  test('nothing is left out', () => { expect([filterSays(all), filterAloud(all), filtered(all)]).toEqual(['Filter', 'Filter', false]); });
  test('one filter says its name, more say how many', () => {
    expect(filterSays({ ...all, genre: 'Comedy' })).toBe('Comedy');
    expect(filterSays({ ...all, genre: 'Comedy', gaps: true })).toBe('2 filters');
    expect(filterAloud({ ...all, genre: 'Comedy', gaps: true })).toBe('Filter: Comedy, Not complete');
  });
  test('a kind is no filter', () => { expect(filtered({ ...all, kind: 'movie' })).toBe(false); });
});

describe('a place with nothing in it', () => {
  test('a filter that fits nothing can be taken away', () => { expect(emptySays({ ...all, gaps: true }, boss)).toMatchObject({ title: 'Nothing fits these filters', does: 'all' }); });
  test('it says which kind is missing', () => { expect(['all', 'movie', 'series'].map((kind) => emptySays({ ...all, kind: kind as 'all' }, { admin: false }).title)).toEqual(['Nothing in the library yet', 'No movies yet', 'No series yet']); });
  test('no folders, for who runs movo only', () => {
    expect(emptySays(all, { admin: true, folders: 0 }).title).toBe('movo has no folders yet');
    expect(emptySays(all, { admin: false, folders: 0 }).title).toBe('Nothing in the library yet');
  });
  test('files that wait are not nothing', () => {
    expect(emptySays(all, boss, { ...scan, running: true })).toMatchObject({ title: 'Reading your folders', text: '3 files to go. You can carry on meanwhile.' });
    expect(emptySays(all, boss, { ...scan, waiting: 1, problem: 'The movie database is away.' })).toMatchObject({ title: '1 file still has no title', text: 'The movie database is away.' });
    expect(emptySays(all, boss, { ...scan, problem: 'x', key: false }).text).toContain('a key');
    expect(emptySays(all, { admin: false }, { ...scan, running: true }).title).toBe('Nothing in the library yet');
  });
  test('no long dashes', () => { for (const b of [all, { ...all, gaps: true }, { ...all, subtitles: true }, { ...all, genre: 'Drama' }]) expect(emptySays(b, boss).text).not.toMatch(/[–—]/); });
});
