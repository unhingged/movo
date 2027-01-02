/* Settings for subtitles, after web/src/slices/subtitles/api.ts. What one person reads is in mine.ts. */
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, keep, queries, runs, useMe } from './client';
import type { SaveSubtitleSettings, SubtitleChange, SubtitleHistory, SubtitleSettings } from './types';

export const SERVICE = 'OpenSubtitles';
const useRuns = () => runs(useMe().data?.person), KEY = ['subtitles', 'settings'], saving = () => queries.isMutating({ mutationKey: ['save', 'subtitles'] });
/** While something is being saved, what somebody pressed counts, and not what the server knew a moment before. */
export const useSettings = () => useQuery({ queryKey: KEY, enabled: useRuns(), queryFn: async () => { const now = await api<SubtitleSettings>('GET', '/subtitles/settings'); return saving() ? queries.getQueryData<SubtitleSettings>(KEY) ?? now : now; }, refetchInterval: (q) => (q.state.data?.sweep ? 2500 : false) });
const settled = async (s: SubtitleSettings) => { await keep(KEY, s); void queries.invalidateQueries({ queryKey: ['subtitles'] }); };

/** Saves one thing at a time, one after the other. The switch moves at once, and goes back when the server says no. */
export const useSaveSettings = () => useMutation({
  mutationKey: ['save', 'subtitles'], scope: { id: 'save-subtitles' },
  mutationFn: (to: Partial<SaveSubtitleSettings>) => api<SubtitleSettings>('PUT', '/subtitles/settings', { home: null, skip: null, foreign: null, sounds: null, old: null, ...to } satisfies SaveSubtitleSettings),
  onMutate: async (to) => { const before = queries.getQueryData<SubtitleSettings>(KEY); if (before) await keep(KEY, { ...before, ...to } as SubtitleSettings); return before; },
  onError: (_, __, before) => { if (before) void keep(KEY, before); },
  onSuccess: (s) => (saving() < 2 ? settled(s) : undefined),
});
export const useSettingsCall = <A = void>(method: 'POST' | 'PUT' | 'DELETE', to: `/${string}`, done?: (s: SubtitleSettings) => void) => useMutation({ mutationFn: (body: A) => api<SubtitleSettings>(method, `/subtitles${to}`, body ?? undefined), onSuccess: async (s) => { await settled(s); done?.(s); } });
/** The newest changes. The whole list, with everything that can be taken back, is in the browser. */
export const useHistory = (on: boolean) => useQuery({ queryKey: ['subtitles', 'history', 'few'], enabled: on, queryFn: () => api<SubtitleHistory>('GET', '/subtitles/history?skip=0&take=50') });
export const turn = (id: string, way: 'undo' | 'again') => api<SubtitleChange>('POST', `/subtitles/history/${encodeURIComponent(id)}/${way}`).finally(() => queries.invalidateQueries({ queryKey: ['subtitles'] }));
