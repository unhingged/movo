import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { api, queries } from './client';
import { useRuns } from './downloads';
import type { BackupEvery, BackupsView, BackupView, HappenedView, HelloView, LogView, OfferView, OverviewView, PlayBusy, QualitySettings, ScoresView, SearchView, ServerView, TryResult } from './types';

/* The server itself: its version, its backups, and what happened there. After web/src/slices/notify/api.ts. */

const again = (...keys: string[][]) => Promise.all(keys.map((queryKey) => queries.invalidateQueries({ queryKey })));
export const useServer = () => useQuery({ queryKey: ['settings', 'server'], queryFn: () => api<ServerView>('GET', '/server'), enabled: useRuns(), refetchInterval: (q) => (q.state.data?.update.step ? 1000 : false) });
export const useBackups = () => useQuery({ queryKey: ['notify', 'backup'], queryFn: () => api<BackupsView>('GET', '/backup'), enabled: useRuns() });
export const useHistory = () => useQuery({ queryKey: ['settings', 'history'], queryFn: () => api<HappenedView[]>('GET', '/server/history'), enabled: useRuns() });

/** Everything the overview of a tablet says about requests, and the newest title for its light. */
export const useOverview = () => useQuery({ queryKey: ['requests', 'overview'], queryFn: () => api<OverviewView>('GET', '/overview'), enabled: useRuns() });
export const useScores = () => useQuery({ queryKey: ['settings', 'scores'], queryFn: () => api<ScoresView>('GET', '/catalogue/scores'), enabled: useRuns() });
export const useBusy = () => useQuery({ queryKey: ['play', 'busy'], queryFn: () => api<PlayBusy>('GET', '/play/busy'), enabled: useRuns() });
export const useQuality = () => useQuery({ queryKey: ['quality'], queryFn: () => api<QualitySettings>('GET', '/quality'), enabled: useRuns() });

/** Titles for a search that only shows what movo would do. */
export const useTitles = (settled: string) => useQuery({ queryKey: ['titles', 'search', settled, undefined], queryFn: () => api<SearchView>('GET', `/discover/search?q=${encodeURIComponent(settled)}`), enabled: !!settled, placeholderData: keepPreviousData });
/** Asks the sites and downloads nothing. With offers it asks nobody, and judges those once more. */
export const tryOut = (to: { titleId: string; qualityId: string | null; season: number | null; indexerId: string | null; offers: OfferView[] | null }) => api<TryResult>('POST', '/search/try', to);

/** Asks once more whether there is a newer version. */
export const useLook = (say: (now: ServerView) => void) => useMutation({ mutationFn: () => api<ServerView>('POST', '/server/look'), onSuccess: (now) => { queries.setQueryData(['settings', 'server'], now); say(now); } });
export const useBackUp = (say: () => void) => useMutation({ mutationFn: () => api<BackupView>('POST', '/backup'), onSuccess: async () => { await again(['notify', 'backup'], ['settings', 'history']); say(); } });
export const useOften = () => useMutation({ mutationFn: (every: BackupEvery) => api('PUT', '/backup/every', { every }), onSettled: () => again(['notify', 'backup']) });
export const readLog = async () => (await api<LogView>('GET', '/server/log')).text;

/** Restarts movo and waits until another one answers than the one that said goodbye. Then everything is asked again. */
export async function restart() {
  const { id } = await api<HelloView>('POST', '/server/restart');
  for (let i = 0; i < 170; i++) {
    await new Promise((go) => { setTimeout(go, 700); });
    const now = await api<HelloView>('GET', '/server/hello').catch(() => null);
    if (now && now.id !== id) { await queries.anew(); return true; }
  }
  return false;
}
