/* What the player asks movo about a title. The addresses and the first words in the keys are those of the web app, so its live messages fit here too. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { EpisodeView, TitleView } from '@/api/types';

const at = encodeURIComponent;
export const useTitle = (id: string, on = true) => useQuery({ queryKey: ['titles', 'one', id], queryFn: () => api<TitleView>('GET', `/titles/${at(id)}`), enabled: on, refetchInterval: (q) => { const s = q.state.data?.standing; return s?.kind === 'onTheWay' && s.state === 'downloading' ? 5000 : false; } });
export const useSeason = (id: string, season: number, on = true) => useQuery({ queryKey: ['titles', 'one', id, 'season', season], queryFn: () => api<EpisodeView[]>('GET', `/titles/${at(id)}/seasons/${season}`), enabled: on, placeholderData: (before) => before });
