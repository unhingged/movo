import { describe, expect, test } from 'bun:test';
import type { LibraryFolderView, StorageDisk } from '../../api/types';
import { before, called, countLine, diskCards, footLine, freedLine, pace, qualityLines, roomLine, since, someOf, stockLine, titleLine, type Stock } from './stock';

const GB = 1e9, TB = 1e12, DAY = 86_400_000;
const disk = (d: Partial<StorageDisk> = {}): StorageDisk => ({
  path: '/media/movies', name: '/media', kind: 'hard disk', state: 'fine', free: 412 * GB, total: 8 * TB, movies: 4 * TB, series: 2 * TB, unnamed: 0, downloads: 0, other: 1.588 * TB, titles: 2000, lately: 0, latelyTitles: 0,
  folders: [{ path: '/media/movies', use: 'movies', titles: 1666, size: 4 * TB }, { path: '/media/series', use: 'series', titles: 334, size: 2 * TB }], ...d,
});
const stock = (disks: StorageDisk[], s: Partial<Stock> = {}): Stock => ({ old: false, disks, titles: 2000, movies: 1666, series: 334, size: 6 * TB, qualities: [], ...s });
const gone = { state: 'gone', free: null, total: null, other: null } as const;

describe('the line in the account', () => {
  test('one disk: free of all', () => expect(stockLine(stock([disk()]))).toBe('412 GB free of 8.0 TB'));
  test('nearly full comes first', () => {
    expect(stockLine(stock([disk({ free: 21 * GB })]))).toBe('Only 21 GB free');
    expect(stockLine(stock([disk(), disk({ path: '/b', name: '/b', free: 21 * GB })]))).toBe('Only 21 GB free on /b');
  });
  test('several disks, one of them away, and none with a size', () => {
    expect(stockLine(stock([disk(), disk({ path: '/b', name: '/b', free: 1.3 * TB })]))).toBe('1.7 TB free on 2 disks');
    expect(stockLine(stock([disk(), disk({ path: '/b', name: '/b', ...gone })]))).toBe("/b isn't connected");
    expect(stockLine(stock([disk({ state: 'unknown', free: null, total: null, other: null })]))).toBe('What takes the room');
    expect(stockLine(stock([]))).toBe('No folders yet');
  });
  test('a small disk for downloads only is no warning about movies', () => expect(stockLine(stock([disk({ path: '/ssd', name: '/ssd', free: 60 * GB, folders: [{ path: '/ssd', use: 'unfinished', titles: 0, size: 0 }] }), disk()]))).toBe('472 GB free on 2 disks'));
});

describe('a disk', () => {
  test('its parts fill the bar, and what is hardly there is left out', () => {
    const [d] = diskCards(stock([disk({ downloads: 3 * GB, other: 1.585 * TB, unnamed: 0.01 * GB })]));
    expect(d!.parts.map((p) => [p.name, p.size])).toEqual([['Movies', '4.0 TB'], ['Series', '2.0 TB'], ['Unfinished downloads', '3.0 GB'], ['Everything else', '1.6 TB'], ['Free', '412 GB']]);
    expect(d!.bar.reduce((n, p) => n + p.at, 0)).toBeCloseTo(1, 3);
    expect([d!.head, d!.free, d!.of, d!.need]).toEqual([null, '412 GB free', 'of 8.0 TB', false]);
    expect(d!.folders).toEqual([{ path: '/media/movies', says: '1,666 movies' }, { path: '/media/series', says: '334 series' }]);
  });
  test('an empty one says 0 GB, and has nothing of it in the bar', () => {
    const [d] = diskCards(stock([disk({ movies: 0, series: 0, free: 7.4 * TB, other: 0.6 * TB })]));
    expect(d!.parts.map((p) => p.size)).toEqual(['0 GB', '0 GB', '600 GB', '7.4 TB']);
    expect(d!.bar.map((p) => p.key)).toEqual(['other', 'free']);
  });
  test('nearly full says so with a sign and words, and nothing about the pace', () => {
    const [d] = diskCards(stock([disk({ free: 21 * GB, lately: 500 * GB })]));
    expect([d!.icon, d!.need, d!.warns, d!.says]).toEqual(['warn', true, "Nearly full. New titles wait when they don't fit.", null]);
  });
  test('without a size it is still there, with what movo keeps on it and no bar', () => {
    const [d] = diskCards(stock([disk({ state: 'unknown', free: null, total: null, other: null })]));
    expect([d!.head, d!.free, d!.of, d!.bar.length]).toEqual(['/media', 'Size unknown', null, 0]);
    expect(d!.parts.map((p) => p.name)).toEqual(['Movies', 'Series']);
  });
  test('away and silent are not the same', () => {
    expect(diskCards(stock([disk(gone)]))[0]).toMatchObject({ free: 'Not connected', icon: 'warn', need: true });
    expect(diskCards(stock([disk({ ...gone, state: 'silent' })]))[0]).toMatchObject({ free: 'No answer yet', icon: 'clock', need: false });
  });
  test('two of the same name go by their folder', () => {
    const all = [disk({ path: '/a/Films', name: 'This Mac' }), disk({ path: '/b/Shows', name: 'This Mac' })];
    expect(all.map((d) => called(d, all))).toEqual(['Films', 'Shows']);
  });
});

test('how long the room lasts', () => {
  const at = (free: number, lately: number) => pace({ free: free * GB, lately: lately * GB, movies: 4 * TB, series: 0 });
  expect(at(412, 606)).toBe('606 GB came in the last 30 days. If that goes on, it is full in about 3 weeks.');
  expect(at(1300, 360)).toBe('360 GB came in the last 30 days. If that goes on, it is full in about 4 months.');
  expect(at(100, 1000)).toBe('1.0 TB came in the last 30 days. If that goes on, it is full in about 3 days.');
  expect(at(9000, 100)).toBe('100 GB came in the last 30 days.');
  expect(at(412, 0.2)).toBeNull();
  // Most of it is new: movo is being filled for the first time
  expect(at(412, 3000)).toBeNull();
});

test('titles, totals and qualities', () => {
  const now = Date.parse('2026-12-31T12:00:00Z'), title = { title: { id: 'm-1', kind: 'movie' as const, name: 'Dune', year: 2021 }, size: 84 * GB, resolution: 2160, addedAt: new Date(now - 3 * DAY).toISOString(), parts: [] };
  expect(titleLine(title, now)).toEqual({ id: 'm-1', name: 'Dune', sub: '4K, added 3 days ago', size: '84 GB' });
  expect(titleLine({ ...title, resolution: null, parts: [{ path: '/a', size: 1 }, { path: '/b', size: 1 }] }, now).sub).toBe('Added 3 days ago. On two disks');
  expect(countLine({ kind: 'series', sort: 'size' }, { total: 334, size: 10.1 * TB })).toBe('334 series, 10.1 TB');
  expect(countLine({ kind: 'all', sort: 'size' }, { total: 0, size: 0 })).toBe('0 titles');
  expect([freedLine(156e9, 2), freedLine(0, 2), freedLine(0, 1)]).toEqual(['156 GB freed', '2 titles deleted', '1 title deleted']);
  expect(footLine({ total: 1, size: 3 * GB })).toBe('1 title takes 3.0 GB. movo deletes something only when you say so.');
  const q = (resolution: number | null, titles: number, size: number) => ({ resolution, titles, size, movies: titles, moviesSize: size });
  expect(qualityLines(stock([], { qualities: [q(2160, 342, 14.4 * TB)] }))).toEqual([]);
  expect(qualityLines(stock([], { qualities: [q(2160, 342, 14.4 * TB), q(null, 2, 3 * GB)] }))).toEqual([{ key: '2160', name: '4K', size: '14.4 TB', sub: '342 titles. A movie takes about 42 GB' }, { key: 'none', name: 'Quality unknown', size: '3.0 GB', sub: '2 titles' }]);
});

test('how long something is here', () => {
  const now = Date.parse('2026-12-31T12:00:00Z'), at = (days: number) => since(new Date(now - days * DAY).toISOString(), now);
  expect([0, 1, 12, 59, 60, 138, 699, 700, 1040].map(at)).toEqual(['just now', 'yesterday', '12 days ago', '59 days ago', '2 months ago', '5 months ago', '23 months ago', '2 years ago', '2 years ago']);
});

test('which ones Make room shows', () => {
  expect(roomLine(12, 2000, null)).toBe('The 12 largest of 2,000 titles.');
  expect(roomLine(12, 1457, '/movies')).toBe('The 12 largest of 1,457 titles on /movies, the fullest disk.');
  expect(roomLine(7, 7, null)).toBe('7 titles, the largest first.');
  expect(roomLine(0, 0, null)).toBe('There is nothing here yet that could go.');
  expect(roomLine(12, undefined, null)).toBe('The 12 largest titles.');
  expect(roomLine(4, undefined, null)).toBe('4 titles, the largest first.');
  expect(someOf(['A', 'B', 'C', 'D', 'E'])).toEqual(['A', 'B', 'C', '2 more']);
});

test('a movo from before this page: folders on one disk are one card, and no part is made up', () => {
  const folder = (path: string, kind: 'movie' | 'series', free: number | null, total: number | null, titles: number, state = 'fine') => ({ id: path, path, kind, tag: null, titles, free, total, state }) as unknown as LibraryFolderView;
  const s = before([folder('/m', 'movie', 412 * GB, 8 * TB, 12, ), folder('/s', 'series', 412 * GB, 8 * TB, 3), folder('/n', 'movie', null, null, 1), folder('/x', 'movie', null, null, 4, 'gone')], undefined, { total: 20, size: 6 * TB });
  expect(s.disks.map((d) => [d.path, d.state, d.folders.length])).toEqual([['/m', 'fine', 2], ['/n', 'unknown', 1], ['/x', 'gone', 1]]);
  const [d] = diskCards(s);
  expect([d!.parts.length, d!.bar.map((p) => p.key), d!.says]).toEqual([0, ['used', 'free'], 'After its next update, movo also says here what is on the disk.']);
  expect(stockLine(s)).toBe("x isn't connected");
});
