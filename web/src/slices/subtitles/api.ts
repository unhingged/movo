import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { api, keep, queries } from '../../api/client';
import { runs, useMe } from '../../api/me';
import type { MySubtitles, SaveMySubtitles, SaveSubtitleSettings, SubtitleChange, SubtitleDetail, SubtitleHistory, SubtitleLanguage, SubtitleLook, SubtitleNeed, SubtitlePiece, SubtitleSettings, SubtitlesView, SubtitleTell, TitleSubtitles } from '../../api/types';
import { list, many } from '../../kit';
import { follow, at as at1 } from './follow';
import { names, SERVICE, waits } from './words';

/** One episode of a series. A film has none. */
export interface Spot { season: number; episode: number }
export const spot = (at?: Spot | null) => ({ season: at?.season ?? null, episode: at?.episode ?? null });
const at = encodeURIComponent, asked = (s?: Spot | null) => (s ? `?season=${s.season}&episode=${s.episode}` : '');
/** The address of one language of a title, with what to do there. */
export const path = (id: string, lang: string, what = '', s?: Spot | null): `/${string}` => `/subtitles/titles/${at(id)}/${at(lang)}${what}${asked(s)}`;

/** What every page asks first. While it says off, there is only what comes with a film. */
export const useSubs = () => { const on = !!useMe().data?.person; return useQuery({ queryKey: ['subtitles', 'view'], queryFn: () => api<SubtitlesView>('GET', '/subtitles'), enabled: on }); };
export const useSignedIn = () => { const s = useSubs().data?.service; return !!s && s !== 'off'; };
export const useMayAct = () => { const role = useMe().data?.person?.role; return !!role && role !== 'viewer'; };

const useRuns = () => runs(useMe().data?.person);
const MOVES = 2500;
const saving = (key: string) => queries.isMutating({ mutationKey: ['save', key] });
/** While something is being saved, what somebody pressed counts, and not what the server knew a moment before. */
const read = async <T,>(key: string, path: `/${string}`) => { const now = await api<T>('GET', path); return saving(key) ? queries.getQueryData<T>(['subtitles', key]) ?? now : now; };
const useOwn = <T,>(key: string, path: `/${string}`, moves: (now: T | undefined) => boolean = () => false) => { const mine = useRuns(); return useQuery({ queryKey: ['subtitles', key], queryFn: () => read<T>(key, path), enabled: mine, refetchInterval: (q) => (moves(q.state.data as T | undefined) ? MOVES : false) }); };
export const useSettings = () => useOwn<SubtitleSettings>('settings', '/subtitles/settings', (s) => !!s?.sweep);
export const useOpen = () => useOwn<SubtitleNeed[]>('needs', '/subtitles/needs');
export const useMine = () => useQuery({ queryKey: ['subtitles', 'mine'], queryFn: () => read<MySubtitles>('mine', '/subtitles/mine') });

export const useTitleSubs = (id: string) => useQuery({ queryKey: ['subtitles', 'title', id], queryFn: () => api<TitleSubtitles>('GET', `/subtitles/titles/${at(id)}`), refetchInterval: (q) => (q.state.data?.languages.some((l) => l.pieces.some((p) => p.state === 'looking')) ? MOVES : false) });
/** A few lines of one language. now: they are asked for again when others have taken their place. */
export const useDetail = (id: string, lang: string, s: Spot | null, now: SubtitlePiece) => useQuery({ queryKey: ['subtitles', 'one', id, lang, s?.season, s?.episode, now.state, now.at, now.movedBy], queryFn: () => api<SubtitleDetail>('GET', path(id, lang, '', s)) });

/** Looks right now. movo answers at once and goes on by itself, and useFollow says how it ended. */
export function useLook(t: TitleSubtitles) {
  return useMutation({
    mutationFn: ({ lang, season, episodes }: { lang: SubtitleLanguage; season: number | null; episodes: number[] | null }) => api<TitleSubtitles>('POST', path(t.titleId, lang.code, '/look'), { season, episodes } satisfies SubtitleLook),
    onSuccess: async (now, { lang, season, episodes }) => {
      const of = (x: TitleSubtitles) => x.languages.find((l) => l.language.code === lang.code)?.pieces ?? [], pieces = of(now), before = of(t), mine = pieces.filter((p) => (season === null || p.season === season) && (episodes ? episodes.includes(p.episode ?? 0) : p.state === 'looking'));
      if (mine.length) follow({ id: t.titleId, lang, spots: mine.map(at1), spot: season === null ? null : episodes?.length === 1 ? { season, episode: episodes[0]! } : undefined, tried: before.find((p) => at1(p) === at1(mine[0]!))?.tries ?? 0 });
      await keep(['subtitles', 'title', t.titleId], now);
    },
  });
}
/** A button stays busy until its window is gone. The address changes a moment after the answer, and in between it would look as if nothing had happened. */
export const works = (m: { isPending: boolean; isSuccess: boolean }) => m.isPending || m.isSuccess;
export function useTell(id: string, lang: string) {
  const key = ['subtitles', 'title', id];
  return useMutation({
    mutationFn: (on: boolean) => api<TitleSubtitles>('PUT', path(id, lang, '/tell'), { on } satisfies SubtitleTell),
    onMutate: async (on) => { const before = queries.getQueryData<TitleSubtitles>(key); if (before) await keep(key, { ...before, languages: before.languages.map((l) => (l.language.code === lang ? { ...l, told: on } : l)) }); return before; },
    onError: (_, __, before) => { if (before) void keep(key, before); },
    onSuccess: (now) => keep(key, now),
  });
}

const PAGE = 50;
export const useHistory = () => useInfiniteQuery({
  queryKey: ['subtitles', 'history'],
  queryFn: ({ pageParam }) => api<SubtitleHistory>('GET', `/subtitles/history?skip=${pageParam}&take=${PAGE}`),
  initialPageParam: 0,
  getNextPageParam: (last, all) => (all.length * PAGE < last.total ? all.length * PAGE : undefined),
});

/** After a change here, everything about subtitles is asked again. The library's filter and the pages of titles hear about it from the server. */
export const again = () => queries.invalidateQueries({ queryKey: ['subtitles'] });
const settled = async (s: SubtitleSettings) => { await keep(['subtitles', 'settings'], s); void again(); };

/** Saves one thing at a time. The switch moves at once, and goes back when the server says no. */
/** Somebody presses faster than the server answers: one after the other, and only the last answer counts. */
const inTurn = (key: string) => ({ mutationKey: ['save', key], scope: { id: `save-${key}` } }), last = (key: string) => saving(key) < 2;
export const useSaveSettings = () => useMutation({
  ...inTurn('settings'),
  mutationFn: (to: Partial<SaveSubtitleSettings>) => api<SubtitleSettings>('PUT', '/subtitles/settings', { home: null, skip: null, foreign: null, sounds: null, old: null, ...to } satisfies SaveSubtitleSettings),
  onMutate: async (to) => { const before = queries.getQueryData<SubtitleSettings>(['subtitles', 'settings']); if (before) await keep(['subtitles', 'settings'], { ...before, ...to } as SubtitleSettings); return before; },
  onError: (_, __, before) => { if (before) void keep(['subtitles', 'settings'], before); },
  onSuccess: (s) => (last('settings') ? settled(s) : undefined),
});
export const useSettingsCall = <A = void>(method: 'POST' | 'PUT' | 'DELETE', to: `/${string}`, done?: (s: SubtitleSettings) => void) => useMutation({ mutationFn: (body: A) => api<SubtitleSettings>(method, `/subtitles${to}`, body ?? undefined), onSuccess: async (s) => { await settled(s); done?.(s); } });
export const useSaveMine = () => useMutation({
  ...inTurn('mine'),
  mutationFn: (to: SaveMySubtitles) => api<MySubtitles>('PUT', '/subtitles/mine', to),
  onMutate: async (to) => { const before = queries.getQueryData<MySubtitles>(['subtitles', 'mine']); if (before) await keep(['subtitles', 'mine'], { ...before, ...to, same: false }); return before; },
  onError: (_, __, before) => { if (before) void keep(['subtitles', 'mine'], before); },
  onSuccess: async (m) => { if (!last('mine')) return; await keep(['subtitles', 'mine'], m); void again(); },
});

const take = (id: string, way: 'undo' | 'again') => api<SubtitleChange>('POST', `/subtitles/history/${at(id)}/${way}`);
/** turn takes a change back, or does it again. The id is only given to people who run movo, so for everybody else there is nothing to press. */
export function useUndo() {
  const turn = useMutation({ mutationFn: (c: SubtitleChange) => take(c.id, c.undone ? 'again' : 'undo'), onSettled: again });
  return { turn, undo: (id: string | null) => (id ? () => take(id, 'undo').finally(again) : undefined) };
}

// ---------- What other pages say ----------

export const useSettingsSub = () => { const v = useSubs().data, bad = useOpen().data?.length; return !v ? '' : v.service === 'off' ? 'Not set up. movo can find them for everything' : bad ? 'Something needs you' : names(v.home); };
export const useSettingsTone = () => (useOpen().data?.length ? 'need' : undefined);
/** Its name among everything movo works with, and whether it is silent. */
export const useService = () => { const v = useSubs().data; return !v || v.service === 'off' || v.service === 'refused' ? null : { name: SERVICE, silent: v.service === 'away' }; };
export const useMineSub = () => { const m = useMine().data; return m && `${list(m.languages.map((c) => m.all.find((l) => l.code === c)?.name ?? c))}${m.sounds ? ', with sounds described' : ''}`; };
export const waiting = (n: number) => `${many(n, 'title')} ${waits(n)}`;
