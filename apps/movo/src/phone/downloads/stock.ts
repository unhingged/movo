import type { DiskState, LibraryFolderView, LibraryView, PlacesView, StorageDisk, StorageFolder, StorageTitle, StorageView } from '../../api/types';
import { ago, gb, many } from '../../look/text';

/* The numbers and the words of Storage, the same on a phone, a tablet and a TV. Drawn in prototype/demo/phone-storage.js. */

/** Below this it is nearly full, as everywhere in movo. */
const LOW = 100e9, GB = 1e9;
/** old: a movo from before this page. It knows what is free, and nothing about what is on a disk. */
export interface Stock extends StorageView { old: boolean }
const last = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path, low = (t: string) => t.charAt(0).toLowerCase() + t.slice(1), high = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const films = (d: StorageDisk) => d.folders.some((f) => f.use === 'movies' || f.use === 'series'), tight = (d: StorageDisk) => d.free != null && d.free < LOW && films(d);

/** What a disk is called. Two of the same name, or one without, go by their folder. */
export const called = (d: StorageDisk, all: StorageDisk[]) => (d.name && all.filter((x) => x.name === d.name).length === 1 ? d.name : last(d.path));

// ---------- A movo from before this page ----------

/** Folders on one disk have the same numbers, and an older movo says nothing else about it. */
export function before(folders: LibraryFolderView[], places: PlacesView | undefined, all: Pick<LibraryView, 'total' | 'size'>): Stock {
  const disks: StorageDisk[] = [], add = (path: string, free: number | null, total: number | null, state: DiskState, folder: StorageFolder) => {
    const there = free == null || total == null ? undefined : disks.find((d) => d.total === total && Math.abs(d.free! - free) < 1e8), place = [places?.movies, places?.series, places?.unfinished].find((p) => p?.path === path);
    if (there) { if (!there.folders.some((f) => f.path === path)) there.folders.push(folder); return; }
    disks.push({ path, name: place?.disk ?? null, kind: place?.diskKind ?? null, state, free, total, movies: 0, series: 0, unnamed: 0, downloads: 0, other: null, titles: 0, lately: 0, latelyTitles: 0, folders: [folder] });
  };
  for (const f of folders) add(f.path, f.free, f.total, f.state === 'gone' || f.state === 'emptied' ? 'gone' : f.free == null || f.total == null ? 'unknown' : 'fine', { path: f.path, use: f.kind === 'series' ? 'series' : 'movies', titles: f.titles, size: 0 });
  const way = places?.temp ? places.unfinished : undefined;
  if (way?.path) add(way.path, way.free, way.total, !way.there ? 'gone' : way.free == null || way.total == null ? 'unknown' : 'fine', { path: way.path, use: 'unfinished', titles: 0, size: 0 });
  for (const d of disks) if (d.state !== 'fine') d.free = d.total = null;
  return { old: true, disks, titles: all.total, movies: 0, series: 0, size: all.size, qualities: [] };
}

// ---------- One line, for the account ----------

/** True with one disk and with several. One that is nearly full comes before the sum of all. */
export function stockLine(s: Stock): string {
  if (!s.disks.some(films)) return 'No folders yet';
  const here = s.disks.filter((d) => d.free != null), worst = here.filter(tight).sort((a, b) => a.free! - b.free!)[0], off = s.disks.find((d) => d.state === 'gone');
  if (worst) return `Only ${gb(worst.free!)} free${here.length > 1 ? ` on ${called(worst, s.disks)}` : ''}`;
  if (off) return `${called(off, s.disks)} isn't connected`;
  if (!here.length) return 'What takes the room';
  return here.length > 1 ? `${gb(here.reduce((n, d) => n + d.free!, 0))} free on ${here.length} disks` : `${gb(here[0]!.free!)} free of ${gb(here[0]!.total!)}`;
}

// ---------- A disk ----------

export type PartKey = 'movies' | 'series' | 'unnamed' | 'downloads' | 'other' | 'free' | 'used';
export interface DiskPart { key: PartKey; name: string; size: string; /** Of the whole bar, 0 to 1 */ at: number }
export interface DiskCard {
  key: string; /** With several disks, or when there is nothing else to say about this one */ head: string | null; kind: string | null;
  icon: 'warn' | 'clock' | null; need: boolean; /** Not a number, only words */ off: boolean; free: string; of: string | null; /** Beside the sign, in its colour */ warns: string | null; says: string | null;
  /** The bar, and the same in words. Without a size there is no bar, only what movo keeps there */ bar: DiskPart[]; parts: DiskPart[]; folders: { path: string; says: string }[]; label: string;
}
const PARTS: [PartKey & keyof StorageDisk, string][] = [['movies', 'Movies'], ['series', 'Series'], ['unnamed', 'No title yet'], ['downloads', 'Unfinished downloads'], ['other', 'Everything else'], ['free', 'Free']];
/** How much of the ink of the letters each part has. Steps of one grey: a colour would mean that something is wrong. */
export const INK: Record<PartKey, number> = { movies: 1, used: 1, series: 0.58, unnamed: 0.48, downloads: 0.38, other: 0.22, free: 0.08 };
const SAY: Record<Exclude<DiskState, 'fine'>, [icon: DiskCard['icon'], title: string, text: string]> = {
  unknown: [null, 'Size unknown', "This disk doesn't tell movo how large it is or what is free. Everything still works, but movo can't warn you before it is full."],
  gone: ['warn', 'Not connected', "movo can't find these folders right now. What is on them stays in the library, and works again once the disk is back."],
  silent: ['clock', 'No answer yet', 'This disk is slow to answer, or asleep. movo keeps asking, and shows it as soon as it answers.'],
};
const where = (f: StorageFolder) => (f.use === 'finished' ? 'Downloads' : f.use === 'unfinished' ? 'Unfinished downloads' : f.use === 'series' ? many(f.titles, 'series', 'series') : many(f.titles, 'movie'));

/** What came in the last 30 days, and when the disk is full if that goes on. Only when somebody can do something with it: a library that is being filled for the first time, or years of room, say nothing. */
export function pace(d: Pick<StorageDisk, 'lately' | 'free' | 'movies' | 'series'>): string | null {
  if (d.lately < GB || d.free == null || d.lately > (d.movies + d.series) / 2) return null;
  const months = d.free / d.lately, days = Math.round(months * 30);
  const left = months >= 24 ? '' : months >= 1.75 ? `about ${Math.round(months)} months` : days >= 14 ? `about ${Math.round(days / 7)} weeks` : days >= 2 ? `about ${days} days` : 'a day or two';
  return `${gb(d.lately)} came in the last 30 days.${left ? ` If that goes on, it is full in ${left}.` : ''}`;
}

export function diskCards({ disks, old }: Stock): DiskCard[] {
  return disks.map((d, i) => {
    const said = d.state === 'fine' ? null : SAY[d.state], full = tight(d), known = d.free != null && d.total != null, name = called(d, disks);
    const there = old ? [] : PARTS.map(([key, text]) => ({ key, name: text, n: d[key] as number | null })).filter((p): p is typeof p & { n: number } => p.n != null && (p.n >= 0.05 * GB || p.key === 'free' || ((p.key === 'movies' || p.key === 'series') && d.folders.some((f) => f.use === p.key))));
    // Two that are measured at different moments can be more than the disk
    const whole = Math.max(d.total ?? 0, there.reduce((n, p) => n + p.n, 0), 1), parts: DiskPart[] = there.map((p) => ({ key: p.key, name: p.name, size: p.n ? gb(p.n) : '0 GB', at: p.n / whole }));
    const free = said ? said[1] : `${gb(d.free ?? 0)} free`, of = said || !known ? null : `of ${gb(d.total!)}`, warns = full && !said ? "Nearly full. New titles wait when they don't fit." : null;
    const says = said ? said[2] : old ? (i ? null : 'After its next update, movo also says here what is on the disk.') : full ? null : pace(d), head = disks.length > 1 || said ? name : null;
    return {
      key: d.path, head, kind: head && d.kind ? high(d.kind) : null, icon: said ? said[0] : full ? 'warn' : null, need: full || d.state === 'gone', off: !!said, free, of, warns, says,
      bar: said || !known ? [] : old ? [{ key: 'used', name: 'Used', size: gb(d.total! - d.free!), at: 1 - d.free! / Math.max(1, d.total!) }, { key: 'free', name: 'Free', size: gb(d.free!), at: d.free! / Math.max(1, d.total!) }] : parts.filter((p) => p.at > 0),
      parts, folders: d.folders.map((f) => ({ path: f.path, says: where(f) })), label: [head, of ? `${free} ${of}` : free, warns, says].filter(Boolean).map((x) => x!.replace(/\.$/, '')).join('. '),
    };
  });
}

// ---------- Titles ----------

export type Order = 'size' | 'added' | 'oldest' | 'name';
export interface By { kind: 'all' | 'movie' | 'series'; sort: Order }
export const LARGEST: By = { kind: 'all', sort: 'size' };
/** Without the oldest first on an older movo: that one can't. */
export const ORDERS: [Order, string][] = [['size', 'Largest first'], ['added', 'Newest first'], ['oldest', 'Oldest first'], ['name', 'By name']];
export const res = (lines: number | null) => (lines === 2160 ? '4K' : lines ? `${lines}p` : null);
const TIMES = ['', '', 'two', 'three', 'four'];
/** How long it is here, in words that help to decide: nobody counts 1,040 days. */
export function since(at: string, now = Date.now()): string {
  const days = Math.floor((now - Date.parse(at)) / 86_400_000);
  return days < 60 ? low(ago(at, now)) : days < 700 ? `${Math.round(days / 30.44)} months ago` : `${Math.max(2, Math.floor(days / 365.25))} years ago`;
}
export interface TitleLine { id: string; name: string; sub: string; size: string }
export const titleLine = (t: StorageTitle, now?: number): TitleLine => {
  const q = res(t.resolution), came = since(t.addedAt, now), n = t.parts.length;
  return { id: t.title.id, name: t.title.name, size: gb(t.size), sub: `${q ? `${q}, added` : 'Added'} ${came}${n > 1 ? `. On ${TIMES[n] ?? n} disks` : ''}` };
};
/** "1,640 movies, 29.3 TB" */
export const countLine = (by: By, of: { total: number; size: number }) => `${by.kind === 'series' ? many(of.total, 'series', 'series') : many(of.total, by.kind === 'movie' ? 'movie' : 'title')}${of.total ? `, ${gb(of.size)}` : ''}`;
/** What a deletion brought. The disk is measured, and may have nothing more yet: a download still has the same file, or a shared folder is late to say so. */
export const freedLine = (freed: number, gone: number) => (freed > 0 ? `${gb(freed)} freed` : `${many(gone, 'title')} deleted`);
export const footLine = (of: { total: number; size: number }) => `${many(of.total, 'title')} ${of.total === 1 ? 'takes' : 'take'} ${gb(of.size)}. movo deletes something only when you say so.`;

/** What each quality takes. With only one there is nothing to compare. */
export const qualityLines = (s: Stock) => (s.qualities.length < 2 ? [] : s.qualities.map((q) => ({ key: String(q.resolution ?? 'none'), name: res(q.resolution) ?? 'Quality unknown', size: gb(q.size), sub: `${many(q.titles, 'title')}${q.movies > 2 ? `. A movie takes about ${gb(q.moviesSize / q.movies)}` : ''}` })));

// ---------- Make room ----------

/** An older movo gives so many and says nothing about the others. With fewer than that there are none. */
export const FIRST = 12;
export const others = (shown: number, all: number | undefined) => all == null && shown >= FIRST;
/** Which ones the list has. all: how many there are on that disk, nothing when an older movo doesn't say. at: the disk, when there are several. */
export function roomLine(shown: number, all: number | undefined, at: string | null): string {
  const on = at ? ` on ${at}, the fullest disk` : '';
  if (!shown) return 'There is nothing here yet that could go.';
  if (others(shown, all)) return `The ${shown} largest titles${on}.`;
  return all != null && shown < all ? `The ${shown} largest of ${many(all, 'title')}${on}.` : `${many(shown, 'title')}${on}${shown > 1 ? ', the largest first' : ''}.`;
}
/** The names in the question before something is deleted. Many of them would fill the screen. */
export const someOf = (names: string[]) => (names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names);
