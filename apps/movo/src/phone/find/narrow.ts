/* What somebody narrows a list down to, after web/src/slices/catalogue/Filters.tsx. The sheet "Filters" changes it, and the list behind it follows at once. */
import { useSyncExternalStore } from 'react';
import type { Narrow } from '@/api/titles';
import type { DiscoverFilters } from '@/api/types';

export const NONE: Narrow = { kind: '', genre: '', year: '', rating: '', language: '', service: '' };
/** The same as in the web app. */
export const TASTE = ['movie', 'series', 'Comedy', 'Drama', 'Sci-fi', 'Mystery', 'Family', 'Animation', 'Romance', 'Action'];
const CALLED: Record<string, string> = { movie: 'Movies', series: 'Series' };
export const called = (g: string) => CALLED[g] ?? g;
/** What a tile, a chip or a link stands for: "movie" is a kind, "Comedy" a genre, "all" everything. */
export const start = (id: string): Narrow => (id === 'movie' || id === 'series' ? { ...NONE, kind: id } : id === 'all' ? NONE : { ...NONE, genre: id });

export const KINDS: [string, string][] = [['movie', 'Movies'], ['series', 'Series']];
export const RATINGS: [string, string][] = ['6', '7', '8'].map((n) => [n, `${n} or better`]);
/** This year and the one before, and then ten years at a time. Nobody looks for exactly 1994. */
export const times = (now = new Date().getFullYear()): [string, string][] => [[String(now), String(now)], [String(now - 1), String(now - 1)], ...Array.from({ length: Math.floor(now / 10) - 197 }, (_, i): [string, string] => { const d = `${Math.floor(now / 10) * 10 - i * 10}s`; return [d, d]; }), ['older', 'Before 1980']];

/** The best rated of a genre. With anything else that would hide what few people rated, so then the most popular come first. */
export const bestFirst = (by: Narrow) => !!(by.genre || by.rating) && !by.year && !by.language && !by.service;

/** What somebody chose, as words to show and to take away again. */
export function chosen(by: Narrow, all?: DiscoverFilters): [keyof Narrow, string][] {
  const name = (l: { id: string; name: string }[] | undefined, id: string) => l?.find((x) => x.id === id)?.name ?? id;
  const words: [keyof Narrow, string][] = [['genre', by.genre], ['kind', KINDS.find(([k]) => k === by.kind)?.[1] ?? ''], ['year', by.year === 'older' ? 'Before 1980' : by.year], ['rating', by.rating && `${by.rating} or better`], ['language', by.language && name(all?.languages, by.language)], ['service', by.service && `On ${name(all?.services, by.service)}`]];
  return words.filter(([, t]) => t);
}

// ---------- Between the list and its sheet ----------

// A list for each address: Comedy and Drama can both be open, in two tabs
const now = new Map<string, Narrow>(), ears = new Set<() => void>();
const get = (of: string) => { let x = now.get(of); if (!x) now.set(of, (x = start(of))); return x; };
export const narrow = (of: string, change: Partial<Narrow>) => { now.set(of, { ...get(of), ...change }); ears.forEach((f) => f()); };
/** Back to what the tile stands for. Also when the list is left, so it begins anew the next time. */
export const widen = (of: string) => { now.delete(of); ears.forEach((f) => f()); };
export const useNarrow = (of: string) => useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, () => get(of));
/** Whether it is more than what the tile stands for. */
export const narrowed = (of: string, by: Narrow) => { const s = start(of); return (Object.keys(s) as (keyof Narrow)[]).some((k) => by[k] !== s[k]); };
