/* Finding titles, and the page of one, after web/src/slices/catalogue/api.ts: the same addresses and the same keys, so the server's messages fit both. */
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, ask, queries, runs, useMe } from './client';
import { useSettled } from './library';
import type { DiscoverFilters, DiscoverView, EpisodeView, Everybody, KnownTitle, MakerTitles, QualitySettings, RequestLists, ScoresView, SearchView, TitleCard, TitleKind, TitlePage, TitleView } from './types';

export * from './makers';

const at = encodeURIComponent;
const query = (all: Record<string, string | number | boolean | null | undefined>) => {
  const p = Object.entries(all).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false).map(([k, v]) => `${k}=${at(String(v))}`);
  return p.length ? `?${p.join('&')}` : '';
};
/** Whether a number on one of these cards moves without a message from the server. */
const moving = (all: TitleCard[]) => all.some((t) => t.standing.state === 'downloading');

// ---------- Home ----------

export const useDiscover = (on = true) => useQuery({
  queryKey: ['titles', 'discover'],
  queryFn: () => api<DiscoverView>('GET', '/discover'),
  enabled: on,
  refetchInterval: (q) => (moving([...(q.state.data?.lead ?? []), ...(q.state.data?.rows.flatMap((r) => r.titles) ?? [])]) ? 5000 : false),
});
/** The next page of a list, until there is none. */
const on = (last: TitlePage) => (last.page < last.pages ? last.page + 1 : undefined);
/** All of a row of Home, page after page. key: that of the row. */
export const useRow = (key: string) => useInfiniteQuery({ queryKey: ['titles', 'row', key], queryFn: ({ pageParam }) => api<TitlePage>('GET', `/discover/rows/${at(key)}?page=${pageParam}`), initialPageParam: 1, getNextPageParam: on });
/** All that is like a title. The first eight are those of useLike. */
export const useAlike = (id: string) => useInfiniteQuery({ queryKey: ['titles', 'alike', id], queryFn: ({ pageParam }) => api<TitlePage>('GET', `/titles/${at(id)}/alike?page=${pageParam}`), initialPageParam: 1, getNextPageParam: on, staleTime: 600_000 });
/** What this person asked for: what waits, what is on its way, and what came. */
export const useMine = () => useQuery({ queryKey: ['requests', 'mine', 'discover'], queryFn: () => api<RequestLists>('GET', '/requests?mine=true&take=50'), retry: false, refetchInterval: (q) => (q.state.data?.moving.lines.some((r) => r.state === 'downloading') ? 5000 : false) });

// ---------- Search ----------

export const useFilters = () => useQuery({ queryKey: ['titles', 'filters'], queryFn: () => api<DiscoverFilters>('GET', '/discover/filters'), staleTime: 3_600_000 });
/** Year is one year, "2020s", or "older" for everything before 1980. */
export interface Narrow { kind: string; genre: string; year: string; rating: string; language: string; service: string }
export const years = (y: string) => (y === 'older' ? { year: '', until: 1979 } : y.endsWith('s') ? { year: y.slice(0, 4), until: Number(y.slice(0, 4)) + 9 } : { year: y });
export const useFind = (by: Narrow, best: boolean, enabled = true) => useInfiniteQuery({
  enabled,
  queryKey: ['titles', 'find', by, best],
  queryFn: ({ pageParam, signal }) => ask<TitlePage>(`/discover/find${query({ ...by, ...years(by.year), sort: best ? 'rating' : '', page: pageParam })}`, signal),
  initialPageParam: 1,
  getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
  // While somebody goes through the filters, what was there before stays until the new titles come
  placeholderData: keepPreviousData,
});
/** Titles for what somebody types. fresh: the answer is for these very words. Until then the one before stays, and the key Search mustn't take the first of it. */
export function useTyped(text: string, kind?: TitleKind) {
  const [words, setWords] = useSettled(text);
  const found = useQuery({ queryKey: ['titles', 'search', words, kind], queryFn: ({ signal }) => ask<SearchView>(`/discover/search${query({ q: words, kind })}`, signal), enabled: !!words, placeholderData: keepPreviousData });
  return { words, setWords, found, fresh: words === text.trim() && !found.isPlaceholderData };
}
/** More results by scrolling. where is a kind, 'people' or 'library'. */
export const useLook = (q: string, where: string, exact: boolean, on = true) => useInfiniteQuery({
  queryKey: ['titles', 'search', q, 'pages', where, exact],
  queryFn: ({ pageParam, signal }) => ask<SearchView>(`/discover/search${query({ q, ...(where === 'movie' || where === 'series' ? { kind: where } : { only: where }), exact, page: pageParam })}`, signal),
  initialPageParam: 1,
  getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
  enabled: !!q && on,
  refetchInterval: (x) => (moving(x.state.data?.pages.flatMap((p) => p.titles) ?? []) ? 5000 : false),
});
/** What movo has heard of, to look through on the device with every letter. */
export const useKnown = () => useQuery({ queryKey: ['known'], queryFn: () => api<KnownTitle[]>('GET', '/discover/known'), staleTime: 60_000 });

// ---------- Who made it, and who is in it ----------

const makerQuery = (id: string) => ({ queryKey: ['titles', 'maker', id], queryFn: () => api<MakerTitles>('GET', `/discover/people/${at(id)}`), staleTime: 60_000 });
export const useMaker = (id: string | null) => useQuery({ ...makerQuery(id!), enabled: !!id });
const everybody = (id: string) => ({ queryKey: ['titles', 'one', id, 'people'], queryFn: () => api<Everybody>('GET', `/titles/${at(id)}/people`), staleTime: 600_000 });
export const useEverybody = (id: string) => useQuery(everybody(id));
/** A finger lies on it, so its page can begin to come. */
export const prepareEverybody = (id: string) => void queries.prefetchQuery(everybody(id));
export const prepareMaker = (id: number) => void queries.prefetchQuery(makerQuery(String(id)));
/** small: 185 dots wide, for a face in a list. A movo up to 0.3 gives the large one for it. */
export const makerPicture = (id: number, small = false): `/${string}` => `/art/person/${id}${small ? '?size=small' : ''}`;

// ---------- One title ----------

const MOVES = ['searching', 'found', 'downloading', 'importing', 'approved'];
export const titleQuery = (id: string) => ({ queryKey: ['titles', 'one', id], queryFn: () => api<TitleView>('GET', `/titles/${at(id)}`) });
export const useTitleView = (id: string) => useQuery({
  ...titleQuery(id),
  // The percentage moves without a message from the server
  refetchInterval: (q) => (q.state.data?.request && MOVES.includes(q.state.data.request.state) ? 5000 : false),
});
/** What a list that is still here says about a title, so its page has a name and pictures before it has everything. */
export function cardOf(id: string, fits: (t: TitleCard) => boolean = () => true): TitleCard | undefined {
  const look = (x: unknown, deep: number): TitleCard | undefined => {
    if (!x || typeof x !== 'object' || deep > 5) return undefined;
    if ('hasLettering' in x && 'hasPoster' in x && 'id' in x) return x.id === id && fits(x as unknown as TitleCard) ? (x as unknown as TitleCard) : undefined;
    for (const v of Object.values(x)) { const found = look(v, deep + 1); if (found) return found; }
    return undefined;
  };
  return look(queries.getQueriesData({ queryKey: ['titles'] }).map(([, data]) => data), 0) ?? look(queries.getQueriesData({ queryKey: ['library'] }).map(([, data]) => data), 0);
}
const seasonQuery = (id: string, season: number) => ({ queryKey: ['titles', 'one', id, 'season', season], queryFn: () => api<EpisodeView[]>('GET', `/titles/${at(id)}/seasons/${season}`) });
/** Somebody is near it, so it gets ready. */
export const prepareSeason = (id: string, season: number) => void queries.prefetchQuery({ ...seasonQuery(id, season), staleTime: 60_000 });
export const useSeason = (id: string, season: number) => useQuery({ ...seasonQuery(id, season), placeholderData: (before, q) => (q?.queryKey[2] === id ? before : undefined) });
export const useLike = (id: string) => useQuery({ queryKey: ['titles', 'one', id, 'like'], queryFn: () => api<TitleCard[]>('GET', `/titles/${at(id)}/like`), staleTime: 600_000 });
export const useScores = () => { const on = runs(useMe().data?.person); return useQuery({ queryKey: ['settings', 'scores'], queryFn: () => api<ScoresView>('GET', '/catalogue/scores'), enabled: on }); };
export const useQualities = () => useQuery({ queryKey: ['quality'], queryFn: () => api<QualitySettings>('GET', '/quality'), retry: false });
/** Deletes what this person saw. movo refuses with "changed" when something came or went since then. */
export const removeTitle = (t: TitleView) => api('DELETE', `/library/titles/${at(t.id)}?files=${t.files?.length ?? 0}&size=${sizeOf(t)}`);
export const sizeOf = (t: TitleView) => t.files?.reduce((n, f) => n + f.size, 0) ?? 0;
