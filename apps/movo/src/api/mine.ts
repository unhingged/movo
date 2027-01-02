import { useMutation, useMutationState, useQuery } from '@tanstack/react-query';
import { api, keep, queries } from './client';
import type { AccountForm, MyNews, MySubtitles, NewsTopic, SaveMyNews, SaveMySubtitles, SubtitlesView } from './types';

/* What each person chooses for themselves: their name and email, what reaches them, and the languages they read. The keys are those of the web app. */

const again = (...keys: string[][]) => Promise.all(keys.map((queryKey) => queries.invalidateQueries({ queryKey })));

/** What is left out stays as it is. An email of null is none, so the old one has to come along. */
export const saveAccount = async (to: AccountForm) => { await api('PUT', '/account', to); await again(['me'], ['people'], ['notify', 'mine']); };
export const savePassword = async (current: string, password: string) => { await api('PUT', '/account/password', { current, password }); await again(['people']); };
export const deleteAccount = () => api('DELETE', '/account');

// ---------- What reaches me ----------

export const useMyNews = () => useQuery({ queryKey: ['notify', 'mine'], queryFn: () => api<MyNews>('GET', '/notify/mine') });
export interface NewsSaid { phoneOn?: boolean; own?: boolean; choice?: { topic: NewsTopic; phone?: boolean; email?: boolean } }
/** Changes go out one after the other. What waits for its answer lies on top of what movo said last, so one that is refused is gone by itself. */
export function useNews(m: MyNews, wrong: (e: Error) => void) {
  const mutationKey = ['notify', 'mine'], waits = useMutationState({ filters: { mutationKey, status: 'pending' }, select: (x) => x.state.variables as NewsSaid });
  const save = useMutation({
    mutationKey, scope: { id: 'notify mine' },
    mutationFn: ({ phoneOn, own, choice }: NewsSaid) => api<MyNews>('PUT', '/notify/mine', { phoneOn: phoneOn ?? null, own: own ?? null, choices: choice ? [{ movo: null, phone: null, email: null, ...choice }] : null } satisfies SaveMyNews),
    onSuccess: (now) => { void again(['notify', 'ntfy']); return keep(['notify', 'mine'], now); },
    onError: wrong,
  });
  return { now: waits.reduce<MyNews>((n, { choice, ...say }) => ({ ...n, ...say, choices: n.choices.map((c) => (c.topic === choice?.topic ? { ...c, ...choice } : c)) }), m), save: save.mutate };
}

// ---------- What I read ----------

export const useSubtitlesView = () => useQuery({ queryKey: ['subtitles', 'view'], queryFn: () => api<SubtitlesView>('GET', '/subtitles') });
export const useMyReads = (on = true) => useQuery({ queryKey: ['subtitles', 'mine'], queryFn: () => api<MySubtitles>('GET', '/subtitles/mine'), enabled: on });
const READS = ['subtitles', 'mine'], last = () => queries.isMutating({ mutationKey: ['save', 'mine'] }) < 2;
/** The switch moves at once, and goes back when movo says no. Of several in a row only the last answer counts. */
export const useSaveReads = () => useMutation({
  mutationKey: ['save', 'mine'], scope: { id: 'save-mine' },
  mutationFn: (to: SaveMySubtitles) => api<MySubtitles>('PUT', '/subtitles/mine', to),
  onMutate: async (to) => { const before = queries.getQueryData<MySubtitles>(READS); if (before) await keep(READS, { ...before, ...to, same: false }); return before; },
  onError: (_, __, before) => { if (before) void keep(READS, before); },
  onSuccess: async (m) => { if (!last()) return; await keep(READS, m); void again(['subtitles']); },
});
export const readLikeHome = async () => { await keep(READS, await api<MySubtitles>('DELETE', '/subtitles/mine')); void again(['subtitles']); };
