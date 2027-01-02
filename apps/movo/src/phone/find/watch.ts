/* Where somebody is in a film or a series, in words: after web/src/slices/play/Parts.tsx. Change both. */
import type { CarryOn, EpisodeRef, PlayEpisode, PlayNext, PlayTitle } from '@/api/types';
import { ago, clock, long } from '@/look/text';

const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const left = (at: number, length: number) => `${long(length - at)} left`;

/** Nobody has seen anything of it yet. */
export const fresh = (p: PlayTitle) => p.at === null && !p.watched && !p.episodes.some((e) => e.watched);
/** They have seen what is here. */
export const over = (p: PlayTitle) => p.at === null && !p.next && (p.watched || p.episodes.some((e) => e.watched));
/** The first one that is here, for somebody who begins again. */
const first = (p: PlayTitle) => p.episodes.find((e) => e.here && e.season > 0) ?? p.episodes.find((e) => e.here);

/** What the player opens. from 0: at the start, whatever movo remembers. */
export interface Play { season?: number; episode?: number; from?: number }
export function plays(p: PlayTitle | undefined): Play {
  const again = !!p && over(p), one: PlayNext | PlayEpisode | null | undefined = again ? first(p) : p?.next;
  return { ...(one ? { season: one.season, episode: one.episode } : {}), ...(again ? { from: 0 } : {}) };
}
/** The main button: "Carry on, 1 h 45 min left", "Watch episode 9". Which episode was begun stands in the line above, as in the browser. */
export function verb(p: PlayTitle | undefined): string {
  if (!p) return 'Watch';
  if (p.at !== null) return p.length ? `Carry on, ${left(p.at, p.length)}` : 'Carry on';
  return over(p) ? 'Watch again' : p.next && !fresh(p) ? `Watch episode ${p.next.episode}` : 'Watch';
}
/** The same for the page of a title, where the button is narrow and says what starts: "Watch episode 1", "Carry on episode 3". short: for where not even that has room. left: "25 min left", which stands under it with a bar. */
export function starts(p: PlayTitle | undefined, series: boolean): { label: string; short: string; left: string } {
  if (!p) return { label: 'Watch', short: '', left: '' };
  const on = p.at !== null, one = series && !over(p) ? p.next : null;
  return { label: over(p) ? 'Watch again' : `${on ? 'Carry on' : 'Watch'}${one ? ` episode ${one.episode}` : ''}`, short: one ? `Episode ${one.episode}` : '', left: on && p.length ? left(p.at!, p.length) : '' };
}
export const part = (p: { at: number | null; length: number | null } | undefined) => (p?.at && p.length ? Math.min(1, p.at / p.length) : 0);

/** Under a name: "Episode 9, 47 min", "Episode 4, 25 min left", "1 h 45 min left". whole: a tablet has room for the season too, "Season 1, episode 9. 47 min". */
export const rest = (c: Pick<CarryOn, 'episode' | 'at' | 'length'> & { season?: number | null }, whole?: boolean) => whole && c.season != null && c.episode !== null ? [`Season ${c.season}, episode ${c.episode}`, c.length !== null && (c.at ? left(c.at, c.length) : long(c.length))].filter(Boolean).join('. ') : [c.episode !== null && `Episode ${c.episode}`, c.length !== null && (c.at ? left(c.at, c.length) : long(c.length))].filter(Boolean).join(', ');
/** Over the name: "You stopped yesterday". A next episode was never begun. */
export const since = (c: Pick<CarryOn, 'at' | 'watchedAt'>, now?: number) => (c.at ? `You stopped ${low(ago(c.watchedAt, now))}` : 'Next for you');

/** What the page says first, for somebody who has begun with it. Null: nothing to say. */
export function stop(p: PlayTitle | undefined, c: CarryOn | undefined, now?: number): { head: string; sub: string } | null {
  if (!p) return null;
  const of = p.length ? ` of ${clock(p.length)}` : '';
  if (p.at !== null) return { head: c ? since(c, now) : 'You stopped in the middle', sub: `${p.next ? `Season ${p.next.season}, episode ${p.next.episode}, at` : 'At'} ${clock(p.at)}${of}.` };
  if (over(p)) return p.waits ? { head: 'You have watched all that is here', sub: `Season ${p.waits.season}, episode ${p.waits.number} comes next.` } : { head: 'You have watched it', sub: '' };
  return p.next && !fresh(p) ? { head: `Next is episode ${p.next.episode}`, sub: [p.next.name, p.next.length && long(p.next.length)].filter(Boolean).join(', ') + (p.next.name || p.next.length ? '.' : '') } : null;
}

/** One episode of it. next: the one they would watch now. */
export function seen(p: PlayTitle | undefined, { season, number }: EpisodeRef) {
  const e = p?.episodes.find((x) => x.season === season && x.episode === number);
  return { known: !!e?.here, watched: !!e?.watched, at: part(e), left: e?.at && e.length ? left(e.at, e.length) : '', next: !!p?.next && !fresh(p) && p.next.season === season && p.next.episode === number };
}
