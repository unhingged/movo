/* Which titles stand at the top of Home on the TV, and why, and what the first row says. Nothing here knows a screen. */
import type { CarryOn, DiscoverView, TitleCard, TitleSeen } from '@/api/types';
import { rest } from '@/phone/find/watch';

/** A title up there. why: the words in the small frame. The last two come from a movo that knows them, and an older one says nothing. */
export interface Featured extends TitleCard { why: string; /** One finished sentence about it */ news?: string | null; /** There is a short piece of film of it */ glimpse?: boolean }
const MOST = 6;

/**
 * One from the library and one from what the world watches this week take turns, because only what is here can show a piece of itself. From the library comes what this person hasn't begun yet.
 * Somebody who can only watch gets nothing but the library. With too little of one kind the other fills up.
 */
export function featured(d: Pick<DiscoverView, 'lead' | 'rows'>, me: { viewer: boolean; going: { titleId: string }[]; seen: Pick<TitleSeen, 'titleId' | 'watched' | 'part'>[] }): Featured[] {
  const had = new Set([...me.going.map((x) => x.titleId), ...me.seen.filter((x) => x.watched || x.part).map((x) => x.titleId)]), used = new Set<string>(), all: Featured[] = [];
  // Only the lead says whether there is a lettering. For the others it is asked for, and without one the name stands there
  const row = d.rows.find((r) => r.key === 'new')?.titles ?? [], known = new Map(d.lead.map((t) => [t.id, t])), own = row.map((t) => known.get(t.id) ?? { ...t, hasLettering: true }), only = me.viewer && row.length > 0;
  const fresh = (only ? [...d.lead, ...own] : own).filter((t) => t.hasBackdrop && t.overview.length > 0 && !had.has(t.id)), library = fresh.length || !only ? fresh : d.lead, week = only ? [] : d.lead;
  const take = (from: TitleCard[], why: string) => { const t = from.find((x) => !used.has(x.id)); if (t) { used.add(t.id); all.push({ ...t, why }); } return !!t; };
  while (all.length < MOST) { const a = take(library, 'New in your library'), b = all.length < MOST && take(week, 'Popular this week'); if (!a && !b) break; }
  return all;
}

/** Inside a wide picture: "25 min left", "E4 · 25 min left", and for a next episode "E9 · 47 min". */
export const inside = (c: Pick<CarryOn, 'episode' | 'at' | 'length'>) => [c.episode !== null && `E${c.episode}`, rest({ ...c, episode: null })].filter(Boolean).join(' · ');
