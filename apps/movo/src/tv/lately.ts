import type { TitleCard } from '@/api/types';

/** A title somebody opened from search, with just enough to draw its card. */
export interface Lately { id: string; kind: TitleCard['kind']; name: string; genre?: string; /** It has a cover */ cover: boolean }
/** So many are kept: two screens of their row. The device's safe takes two kilobytes, and a letter can take four of them. */
export const MOST = 6, ROOM = 1900;

export const latelyOf = (t: Pick<TitleCard, 'id' | 'kind' | 'name' | 'genres' | 'hasPoster'>): Lately => ({ id: t.id, kind: t.kind, name: [...t.name].slice(0, 80).join(''), ...(t.genres[0] ? { genre: t.genres[0] } : {}), cover: t.hasPoster });
const size = (text: string) => [...text].reduce((n, c) => { const p = c.codePointAt(0)!; return n + (p < 0x80 ? 1 : p < 0x800 ? 2 : p < 0x10000 ? 3 : 4); }, 0);
/** The newest first, each of them once. When they get too long for the safe, the oldest go. */
export function put(before: Lately[], one: Lately): Lately[] {
  const all = [one, ...before.filter((x) => x.id !== one.id)].slice(0, MOST);
  while (all.length > 1 && size(JSON.stringify(all)) > ROOM) all.pop();
  return all;
}
/** What lies in the safe. Whatever isn't a title any more is left out. */
export function latelyFrom(text: string | null): Lately[] {
  try {
    const all: unknown = JSON.parse(text ?? '[]');
    return Array.isArray(all) ? all.filter((x): x is Lately => !!x && typeof x === 'object' && typeof x.id === 'string' && typeof x.name === 'string' && (x.kind === 'movie' || x.kind === 'series')).slice(0, MOST).map((x) => ({ id: x.id, kind: x.kind, name: x.name, ...(typeof x.genre === 'string' ? { genre: x.genre } : {}), cover: x.cover === true })) : [];
  } catch { return []; }
}
/** The words that led to a title don't stand there a second time, next to its card. */
export const without = (words: string[], typed: string) => { const q = typed.trim().toLowerCase(), left = words.filter((w) => w.toLowerCase() !== q); return left.length === words.length ? words : left; };

/** One card of the row "Recent searches": a title that was opened, words that led to none, or the one that clears it all. */
export type Past = { title: Lately } | { words: string } | { ends: true };
/** The titles first, because one sees them at once, then the words. Without any there is no row, so nothing to clear. */
export const pastOf = (opened: Lately[], words: string[]): Past[] => (opened.length + words.length ? [...opened.map((title) => ({ title })), ...words.map((w) => ({ words: w })), { ends: true }] : []);
/** A title can have the same name as words somebody typed. */
export const keyOf = (p: Past) => ('title' in p ? p.title.id : 'words' in p ? `"${p.words}` : 'ends');
