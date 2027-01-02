/* What the page of a genre shows: the titles at its top, and the rows by theme under them. In the order of the Apple TV app: what one has, then popular movies, popular series, and the best. Nothing here knows a screen. */
import type { Listed } from '@/api/themes';
import type { TitleCard, TitleSeen } from '@/api/types';
import { called, NONE, start, TASTE } from '@/phone/find/narrow';
import type { Featured } from './featured';

/** One row: its name, and what is asked for. */
export interface Theme extends Listed { key: string; name: string }
export const nameOf = (id: string) => (id === 'all' ? 'Everything' : called(id));

/** The rows of a page. All movies and all series have one for each genre, and a genre has its movies and its series apart. */
export function themesOf(id: string): Theme[] {
  const by = start(id), row = (name: string, more: Partial<typeof NONE>, best = false): Theme => ({ key: `${best ? 'best' : 'popular'} ${more.kind ?? by.kind} ${more.genre ?? by.genre}`, name, by: { ...by, ...more }, best });
  if (by.kind) return [row('Popular now', {}), row('Best rated', {}, true), ...TASTE.filter((g) => !start(g).kind).map((genre) => row(called(genre), { genre }))];
  return [row('Popular movies', { kind: 'movie' }), row('Popular series', { kind: 'series' }), row('Best rated movies', { kind: 'movie' }, true), row('Best rated series', { kind: 'series' }, true)];
}

/** What of this is here and somebody hasn't watched, the best rated first. */
export function unseenOf(here: TitleCard[], seen: Pick<TitleSeen, 'titleId' | 'watched'>[]): TitleCard[] {
  const had = new Set(seen.filter((x) => x.watched).map((x) => x.titleId));
  return here.filter((t) => !had.has(t.id)).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
}

const MOST = 6;
/**
 * The titles at the top. One from the library and one from each list take turns, as on Home. Only with a large picture and a few words about it.
 * begun: somebody is in the middle of it, so it has its place on Home. Whoever can only watch sees what is here, as long as there is something.
 */
export function topOf(id: string, here: TitleCard[], lists: TitleCard[][], me: { viewer: boolean; begun: Set<string> }): Featured[] {
  const fits = (t: TitleCard) => t.hasBackdrop && t.overview.length > 0, own = here.filter((t) => fits(t) && !me.begun.has(t.id)), used = new Set<string>(), all: Featured[] = [];
  const popular = id === 'all' || start(id).kind ? 'Popular now' : `Popular in ${nameOf(id)}`;
  // Only the page of a title says for sure whether it has a lettering. It is asked for, and without one the name stands there
  const from: [TitleCard[], string][] = [[own, 'In your library'], ...(me.viewer && own.length ? [] : lists.map((l): [TitleCard[], string] => [l.filter(fits), popular]))];
  for (let more = true; more && all.length < MOST;) {
    more = false;
    for (const [list, why] of from) { const t = all.length < MOST && list.find((x) => !used.has(x.id)); if (t) { used.add(t.id); all.push({ ...t, hasLettering: true, why }); more = true; } }
  }
  return all;
}

/** Which rows stand there, in which order. Those that were there when the page came keep their places. One that comes later goes after them, so nothing moves under somebody's eyes. */
export function placed(was: string[], now: string[]): string[] {
  const stay = was.filter((k) => now.includes(k)), more = now.filter((k) => !was.includes(k));
  return more.length || stay.length < was.length ? [...stay, ...more] : was;
}
