/* Which season a series opens with. Apart from the page, because its episodes are asked for before the page has begun to stand. */
import type { PlayTitle, TitleView } from '@/api/types';
import { held, real } from './answer';
import { fresh } from './watch';

/** Opens where something is going on: a hole, a download, or the season that is running now. */
export const start = (t: TitleView) => ((held(t) && real(t).find((s) => s.marks.some((m) => m === 'missing' || m === 'onTheWay' || m === 'soon'))) || real(t)[0] || t.seasons[0])?.number ?? 1;
/** The season an address asked for, else where somebody goes on who has begun with it, else where something is going on. */
export function opening(t: TitleView, p: PlayTitle | undefined, typed?: number): number {
  const has = (n?: number | null): n is number => n != null && t.seasons.some((s) => s.number === n), place = p && !fresh(p) ? p.next?.season : null;
  return has(typed) ? typed : has(place) ? place : start(t);
}
/** How many rows a season has when it opens: all of them, or the first twelve of a long one. */
export const FIRST = 12, LONG = 14;
export const rowsOf = (n: number, all: boolean) => (n > LONG && !all ? FIRST : n);
