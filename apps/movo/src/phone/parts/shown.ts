import { useSyncExternalStore } from 'react';
import { EVERYTHING, type Shown } from '@/api/library';
import type { LibraryTitle } from '@/api/types';
import { gb, list, many } from '@/look';

/* What the library shows. The sheet "Sort and filter" changes it, and the list behind it follows at once. It stays while the app is open. */
let now = EVERYTHING;
const ears = new Set<() => void>();
export const show = (change: Partial<Shown>) => { now = { ...now, ...change }; ears.forEach((f) => f()); };
export const useShown = () => useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, () => now);
/** Newest first, or the best match while somebody searches: movo decides that by itself. */
export const SORTS: [Shown['sort'], string][] = [['', 'Newest first'], ['name', 'A to Z'], ['year', 'By year'], ['size', 'Largest first']];
export const sorted = (by: Shown) => (by.sort === '' && by.q ? 'best match first' : { '': 'newest first', name: 'A to Z', year: 'by year', size: 'largest first' }[by.sort]);
/** The line over the covers: how many there are, which ones, and in which order. */
export const headSays = (of: { total: number; size: number }, by: Shown) => [many(of.total, 'title'), by.subtitles && 'with subtitles missing', by.genre, by.gaps && 'not complete', sorted(by) + (by.sort === 'size' ? `, ${gb(of.size)}` : '')].filter(Boolean).join(', ').replace(', with', ' with');

const lacks = ({ lacks: l, title }: LibraryTitle) => l && (title.kind === 'series' ? `${many(l.episodes, 'episode')} without ${l.language.name}` : `No ${l.language.name} yet`);
const res = (p: number | null) => (p === 2160 ? '4K' : p ? `${p}p` : '');
const span = (n: number[]) => (n.length > 2 && n.every((x, i) => !i || x === n[i - 1]! + 1) ? `${n[0]} to ${n.at(-1)}` : list(n.map(String)));

/** What stands on the cover of a title in the library: only what is unusual about it. What a screen reader says is the whole sentence. */
export function coverSays(t: LibraryTitle, by: Shown): [tag: string, aloud: string] {
  const { title: { year, standing: at }, goneAt, episodesMissing: gaps, seasons: here, size, resolution } = t, lack = by.subtitles && lacks(t);
  if (goneAt) return ['File gone', 'The file is gone'];
  if (lack) return [lack, lack];
  // Seasons only when they are whole. With one of six episodes, "Season 1 here" isn't true
  if (gaps) return [`${gaps} missing`, at.seasonsMissing && at.seasonsHere === here.length ? `Season${here.length > 1 ? 's' : ''} ${span(here)} here, ${at.seasonsMissing} missing` : `${many(gaps, 'episode')} missing`];
  return [by.sort === 'size' ? gb(size) : by.sort === 'year' && year ? String(year) : '', [year, by.sort === 'size' ? gb(size) : res(resolution)].filter(Boolean).join(', ')];
}
