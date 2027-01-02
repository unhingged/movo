import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { cardOf, titleQuery } from '@/api/titles';
import type { AskEpisode } from '@/api/types';
import type { What } from '@/player';
import { episodeOf, knownOf, type Known } from './known';

/** knownOf() with what the pages before have loaded. It is asked for again while movo answers. */
export function useKnown(first: What, name: string | undefined, on: boolean): Known | null {
  const id = first.titleId, { data: view } = useQuery({ ...titleQuery(id), enabled: on }), { data: mine } = usePlayTitle(id, on), card = useMemo(() => (on && !view ? cardOf(id) : undefined), [on, view, id]), { season } = episodeOf(first, mine);
  // The same as useEpisodes, which always asks
  const { data: names } = useQuery({ queryKey: ['requests', 'title', id, 'episodes', season], queryFn: () => api<AskEpisode[]>('GET', `/requests/title/${encodeURIComponent(id)}/episodes/${season}`), enabled: on && season !== null });
  return useMemo(() => (on ? knownOf(first, name, view ?? card, mine, names) : null), [on, first, name, view, card, mine, names]);
}
