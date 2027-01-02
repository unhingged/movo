import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { api, art, queries } from '@/api/client';
import type { EpisodeView, TitleView } from '@/api/types';
import { playTitle, useCarryOn, usePlayTitle } from '@/api/play';
import { useTitleAsk, useWrong } from '@/api/requests';
import { useSubs, useTitleSubs } from '@/api/subs';
import { cardOf, titleQuery, useLike } from '@/api/titles';
import { held } from './answer';
import { litReady } from './lit';
import { nameReady } from './name';
import { READS, wideReady } from './wide';
import { opening } from './opening';
import { here } from './words';

/* The page of a title asks for everything at once, and shows what belongs together at once. One answer after the other would push the page down with each. */

const lately = new Map<string, number>();
/** A finger lies on a title: its page begins to come before it opens. Not the search for a copy, which would be too much for somebody who only scrolls. */
export function prepare(id: string) {
  if (Date.now() - (lately.get(id) ?? 0) < 15_000) return;
  lately.set(id, Date.now());
  const card = cardOf(id), ask = (q: { queryKey: unknown[]; queryFn: () => Promise<unknown> }) => void queries.prefetchQuery({ ...q, staleTime: 10_000 });
  ask(titleQuery(id));
  if (card && here(card)) ask(playTitle(id));
  if (card?.hasBackdrop !== false) { if (READS) void wideReady(id); else { const { uri, headers } = art(`/art/${encodeURIComponent(id)}/backdrop?size=large`); void Image.prefetch(uri, { headers, cachePolicy: 'memory-disk' }).catch(() => false); } }
  void nameReady(id, card && !card.hasLettering); void litReady(id, card?.hasPoster, card?.hasBackdrop === false);
}

/** The episodes of a season, before it is opened. The same question as useSeason asks. */
export const prepareSeason = (id: string, n: number) => void queries.prefetchQuery({ queryKey: ['titles', 'one', id, 'season', n], queryFn: () => api<EpisodeView[]>('GET', `/titles/${encodeURIComponent(id)}/seasons/${n}`), staleTime: 10_000 });

/** So long the words of a page wait for the last of what decides how they lie. After that they come with what is known. */
const LONGEST = 700;
/** Asks for everything the top of the page needs, and says when it is there. */
export function useWhole(id: string, t: TitleView | undefined, typed?: number): boolean {
  const card = cardOf(id), at = t ? held(t) : !!card && here(card), ask = useTitleAsk(id, true), play = usePlayTitle(id, at), view = useSubs(), subs = useTitleSubs(id), wrong = useWrong(id), going = useCarryOn(), [late, setLate] = useState(false), [was, setWas] = useState(''), said = (q: { data: unknown; error: unknown }) => q.data !== undefined || q.error !== null;
  // It stands further down, and would come after everything else
  useLike(id);
  const season = t?.kind === 'series' && t.seasons.length > 0 && (!at || said(play)) ? opening(t, play.data, typed) : undefined;
  useEffect(() => { if (season !== undefined) prepareSeason(id, season); }, [id, season]);
  const all = !!t && said(ask) && said(wrong) && (!at || (said(play) && said(view) && said(subs) && said(going)));
  useEffect(() => { if (!t || all) return; const n = setTimeout(() => setLate(true), LONGEST); return () => clearTimeout(n); }, [!!t, all]);
  // Once it is there it stays, whatever is asked again
  if (!!t && (all || late) && was !== id) setWas(id);
  return !!t && (all || late || was === id);
}
