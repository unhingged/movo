import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, ask, queries } from '../../api/client';
import { runs, useMe } from '../../api/me';
import { moving } from './pieces';
import type {
  CatalogueView, DiscoverFilters, DiscoverView, EpisodeRef, EpisodeView, FolderList, KnownTitle, LibraryFolderView, LibraryView, MakerTitles, PlayTitle, PlayView, QualitySettings, RequestLists, ScanView, ScoresView, SearchView, TitleAsk, TitleCard, TitleKind, TitlePage, TitleView, WatchView,
} from '../../api/types';

const query = (all: Record<string, string | number | boolean | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(all)) if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, String(v));
  return p.size ? `?${p}` : '';
};

const at = encodeURIComponent;

// ---------- Discover ----------

export const useDiscover = (on: boolean) => useQuery({
  queryKey: ['titles', 'discover'],
  queryFn: () => api<DiscoverView>('GET', '/discover'),
  enabled: on,
  refetchInterval: (q) => (moving([...(q.state.data?.lead ?? []), ...(q.state.data?.rows.flatMap((r) => r.titles) ?? [])]) ? 5000 : false),
});
/** What is here and this person has watched nothing of. Without an answer the row stays away. */
export const useUnseen = () => useQuery({ queryKey: ['play', 'unseen'], queryFn: () => api<TitleCard[]>('GET', '/play/unseen?take=20'), retry: false });
export const useFilters = () => useQuery({ queryKey: ['titles', 'filters'], queryFn: () => api<DiscoverFilters>('GET', '/discover/filters'), staleTime: 3_600_000 });

/** Year is one year, "2020s", or "older" for everything before 1980. */
export interface Narrow { kind: string; genre: string; year: string; rating: string; language: string; service: string }
const years = (y: string) => (y === 'older' ? { year: '', until: 1979 } : y.endsWith('s') ? { year: y.slice(0, 4), until: Number(y.slice(0, 4)) + 9 } : { year: y });
export const useFind = (by: Narrow, best: boolean, enabled = true) => useInfiniteQuery({
  enabled,
  queryKey: ['titles', 'find', by, best],
  queryFn: ({ pageParam, signal }) => ask<TitlePage>(`/discover/find${query({ ...by, ...years(by.year), sort: best ? 'rating' : '', page: pageParam })}`, signal),
  initialPageParam: 1,
  getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
  // While somebody goes through the filters, what was there before stays until the new titles come
  placeholderData: keepPreviousData,
});

export const useSearch = (q: string, kind?: TitleKind) => useQuery({ queryKey: ['titles', 'search', q, kind], queryFn: ({ signal }) => ask<SearchView>(`/discover/search${query({ q, kind })}`, signal), enabled: !!q, placeholderData: keepPreviousData });
/** The page Search: more results by scrolling. Where is a kind, 'people' or 'library'. */
export const useLook = (q: string, where: string, exact: boolean, on = true) => useInfiniteQuery({
  queryKey: ['titles', 'search', q, 'pages', where, exact],
  queryFn: ({ pageParam, signal }) => ask<SearchView>(`/discover/search${query({ q, ...(where === 'movie' || where === 'series' ? { kind: where } : { only: where }), exact, page: pageParam })}`, signal),
  initialPageParam: 1,
  getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
  enabled: !!q && on,
  refetchInterval: (x) => (moving(x.state.data?.pages.flatMap((p) => p.titles) ?? []) ? 5000 : false),
});
/** What movo has heard of, for the browser to look through with every letter. One question for the whole page. */
export const useKnown = () => useQuery({ queryKey: ['known'], queryFn: () => api<KnownTitle[]>('GET', '/discover/known'), staleTime: 60_000 });
export const useMaker = (id: string | null) => useQuery({ queryKey: ['titles', 'maker', id], queryFn: () => api<MakerTitles>('GET', `/discover/people/${at(id!)}`), enabled: !!id });

/** What the household has on its way for this person. The Requests part answers. */
export const useMine = () => useQuery({ queryKey: ['requests', 'mine', 'discover'], queryFn: () => api<RequestLists>('GET', '/requests?mine=true&take=50'), retry: false, refetchInterval: (q) => (q.state.data?.moving.lines.some((r) => r.state === 'downloading') ? 5000 : false) });

/** What somebody types, once they pause. The second one is for Enter, which doesn't wait for that. */
export function useSettled(text: string) {
  const words = text.trim(), [settled, set] = useState(words);
  useEffect(() => {
    const t = setTimeout(() => set(words), words ? 260 : 0);
    return () => clearTimeout(t);
  }, [words]);
  return [settled, set] as const;
}
/** Titles for what somebody types. fresh: the answer is for these very words. Until then the one before stays, and Enter mustn't take the first of it. */
export function useTyped(text: string, kind?: TitleKind) {
  const [words, setWords] = useSettled(text), found = useSearch(words, kind);
  return { words, setWords, found, fresh: words === text.trim() && !found.isPlaceholderData };
}

// ---------- One title ----------

const MOVES = ['searching', 'found', 'downloading', 'importing', 'approved'];

export const titleQuery = (id: string) => ({ queryKey: ['titles', 'one', id], queryFn: () => api<TitleView>('GET', `/titles/${at(id)}`) });
export const useTitleView = (id: string) => useQuery({
  ...titleQuery(id),
  // The percentage moves without a message from the server
  refetchInterval: (q) => (q.state.data?.request && MOVES.includes(q.state.data.request.state) ? 5000 : false),
});
/** What a list that is still here says about a title, so its page has a name and pictures before it has everything. */
export function cardOf(id: string): TitleCard | undefined {
  const look = (x: unknown, deep: number): TitleCard | undefined => {
    if (!x || typeof x !== 'object' || deep > 5) return undefined;
    if ('hasLettering' in x && 'hasPoster' in x && 'id' in x) return x.id === id ? (x as unknown as TitleCard) : undefined;
    for (const v of Object.values(x)) { const found = look(v, deep + 1); if (found) return found; }
    return undefined;
  };
  return look(queries.getQueriesData({ queryKey: ['titles'] }).map(([, data]) => data), 0) ?? look(queries.getQueriesData({ queryKey: ['library'] }).map(([, data]) => data), 0);
}
/** What asking for it would bring. The Requests part answers, under the name it uses itself, so the page asks once. */
export const useAsked = (id: string, look: boolean, enabled = true) => useQuery({ enabled, queryKey: ['requests', 'title', id, look], queryFn: () => api<TitleAsk>('GET', `/requests/title/${at(id)}${look ? '?look=true' : ''}`), retry: false });
export const useSeason = (id: string, season: number) => useQuery({ queryKey: ['titles', 'one', id, 'season', season], queryFn: () => api<EpisodeView[]>('GET', `/titles/${at(id)}/seasons/${season}`), placeholderData: (before, q) => (q?.queryKey[2] === id ? before : undefined) });
/** Where Jellyfin shows it, for homes that have it too. */
export const useElsewhere = (id: string, on: boolean) => useQuery({ queryKey: ['player', 'play', id], queryFn: () => api<PlayView>('GET', `/titles/${at(id)}/play`), enabled: on, retry: false }).data?.link ?? null;
export const useLike = (id: string) => useQuery({ queryKey: ['titles', 'one', id, 'like'], queryFn: () => api<TitleCard[]>('GET', `/titles/${at(id)}/like`), staleTime: 600_000 });

/** Next is null when everything here was watched, or when the next one isn't here yet. */
export type Place = Omit<WatchView, 'next'> & { next: EpisodeRef | null };

/**
 * Where this person is in a series, and the page never waits for the answer. What they watched in movo comes first, and then it counts for the whole series: the two are never mixed.
 * Jellyfin is only asked for people who joined with it and have watched nothing of this series in movo.
 */
export function usePlace(t: TitleView): Place | null | undefined {
  const joined = useMe().data?.person?.via === 'jellyfin', on = t.kind === 'series' && !!t.addedAt && !t.goneAt;
  const own = useQuery({ queryKey: ['play', 'titles', t.id], queryFn: () => api<PlayTitle>('GET', `/play/titles/${at(t.id)}`), enabled: on, retry: false }), p = own.data, began = !!p?.episodes.some((e) => e.watched || e.at != null);
  const there = useQuery({ queryKey: ['player', 'place', t.id], queryFn: () => api<WatchView | null>('GET', `/titles/${at(t.id)}/place`), enabled: on && joined && own.isFetched && !began, retry: false }).data;
  if (!p || !began) return there;
  return { next: p.next && { season: p.next.season, number: p.next.episode }, percent: p.at && p.length ? Math.round((p.at / p.length) * 100) : 0, seen: p.episodes.filter((e) => e.watched).map((e) => ({ season: e.season, number: e.episode })), link: null };
}

// ---------- Scores ----------

export function useScores() {
  const on = useRuns();
  return useQuery({ queryKey: ['settings', 'scores'], queryFn: () => api<ScoresView>('GET', '/catalogue/scores'), enabled: on });
}
/** "IMDb, Rotten Tomatoes, Metacritic" */
export function useScoresSub() {
  const s = useScores().data;
  return s ? [s.imdb.on && 'IMDb', s.omdb.on && s.omdb.key && 'Rotten Tomatoes, Metacritic'].filter(Boolean).join(', ') || 'TMDB only' : '';
}
/** Whether there is a key for Rotten Tomatoes and Metacritic. */
export const useHasScores = () => { const o = useScores().data?.omdb; return !!o?.key && o.state !== 'refused'; };
export const useScoresTone = () => (useScores().data?.omdb.state === 'refused' ? 'need' : undefined);

// ---------- The library ----------
export interface Shown { kind: 'all' | TitleKind | 'gaps'; genre: string; sort: string; q?: string; mute?: boolean }
const PAGE = 60;
export const useLibrary = (by: Shown) => useInfiniteQuery({
  queryKey: ['library', 'list', by],
  queryFn: ({ pageParam, signal }) => ask<LibraryView>(`/library${query({ kind: by.kind === 'movie' || by.kind === 'series' ? by.kind : '', gaps: by.kind === 'gaps', subtitles: by.mute, genre: by.genre, sort: by.sort, q: by.q, skip: pageParam, take: PAGE })}`, signal),
  initialPageParam: 0,
  getNextPageParam: (last, all) => (all.length * PAGE < last.total ? all.length * PAGE : undefined),
  placeholderData: keepPreviousData,
});

const useRuns = () => runs(useMe().data?.person);

export function useFolders() {
  const on = useRuns();
  return useQuery({ queryKey: ['library', 'folders'], queryFn: () => api<LibraryFolderView[]>('GET', '/library/folders'), enabled: on });
}
export function useScan() {
  const on = useRuns();
  return useQuery({ queryKey: ['library', 'scan'], queryFn: () => api<ScanView>('GET', '/library/scan'), enabled: on });
}

/** A folder on the server and what is in it. Always asked anew: somebody may just have put it right over there. */
export const useFolder = (path: string) => useQuery({ queryKey: ['folders', path], queryFn: () => api<FolderList>('GET', `/folders${query({ path })}`), staleTime: 0, placeholderData: keepPreviousData });

/** The qualities to choose from. The Indexers part answers. */
export const useQualities = () => useQuery({ queryKey: ['quality'], queryFn: () => api<QualitySettings>('GET', '/quality'), retry: false });

// ---------- The movie database ----------

export function useCatalogue() {
  const on = useRuns();
  return useQuery({ queryKey: ['settings', 'tmdb'], queryFn: () => api<CatalogueView>('GET', '/catalogue'), enabled: on });
}

export const useHasKey = () => { const s = useCatalogue().data?.state; return !!s && s !== 'missing' && s !== 'refused'; };
/** The guide asks for a key unless movo was started with one. It stays there after somebody typed one. */
export const useKeyAsked = () => { const c = useCatalogue().data; return c && !c.fixed; };
/** The row in the settings is there only while it has something to say. */
export const useKeyMissing = () => { const s = useCatalogue().data?.state; return s === 'missing' || s === 'refused'; };
export const useHasFolder = () => !!useFolders().data?.length;
/** Reading goes on while the setup does, so it only has to have begun. */
export function useHasRead() {
  const running = useScan().data?.running;
  return !!useFolders().data?.some((f) => f.readAt || running);
}
export const useKeySub = () => ({ missing: 'Needs a key', fine: 'Works', refused: "The key doesn't work any more", away: "Doesn't answer right now" })[useCatalogue().data?.state ?? 'fine'];
export function useFoldersSub() {
  const all = useFolders().data;
  return !all ? '' : all.length ? all.map((f) => f.path).join(', ') : 'None yet';
}
