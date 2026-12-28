import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { runs, useMe } from '../../api/me';
import { moving } from './pieces';
import type {
  CatalogueView, DiscoverFilters, DiscoverView, EpisodeView, FolderList, KnownTitle, LibraryFolderView, LibraryView, MakerTitles, PlayView, QualitySettings, RequestLists, ScanView, SearchView, TitleAsk, TitleCard, TitleKind, TitlePage, TitleView,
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
export const useFilters = () => useQuery({ queryKey: ['titles', 'filters'], queryFn: () => api<DiscoverFilters>('GET', '/discover/filters'), staleTime: 3_600_000 });

export interface Narrow { kind: string; genre: string; year: string; rating: string; language: string; service: string }
export const useFind = (by: Narrow, best: boolean) => useInfiniteQuery({
  queryKey: ['titles', 'find', by, best],
  queryFn: ({ pageParam }) => api<TitlePage>('GET', `/discover/find${query({ ...by, sort: best ? 'rating' : '', page: pageParam })}`),
  initialPageParam: 1,
  getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
});

export const useSearch = (q: string, kind?: TitleKind) => useQuery({ queryKey: ['titles', 'search', q, kind], queryFn: () => api<SearchView>('GET', `/discover/search${query({ q, kind })}`), enabled: !!q, placeholderData: keepPreviousData });
/** The page Search: more results by scrolling. Where is a kind, 'people' or 'library'. */
export const useLook = (q: string, where: string, exact: boolean, on = true) => useInfiniteQuery({
  queryKey: ['titles', 'search', q, 'pages', where, exact],
  queryFn: ({ pageParam }) => api<SearchView>('GET', `/discover/search${query({ q, ...(where === 'movie' || where === 'series' ? { kind: where } : { only: where }), exact, page: pageParam })}`),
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

/** What somebody types, once they pause. */
export function useSettled(text: string, ms = 260) {
  const [settled, set] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => set(text), text.trim() ? ms : 0);
    return () => clearTimeout(t);
  }, [text, ms]);
  return settled.trim();
}

// ---------- One title ----------

const MOVES = ['searching', 'found', 'downloading', 'importing', 'approved'];

export const titleQuery = (id: string) => ({ queryKey: ['titles', 'one', id], queryFn: () => api<TitleView>('GET', `/titles/${at(id)}`) });
export const useTitleView = (id: string) => useQuery({
  ...titleQuery(id),
  // The percentage moves without a message from the server
  refetchInterval: (q) => (q.state.data?.request && MOVES.includes(q.state.data.request.state) ? 5000 : false),
});
/** What asking for it would bring. The Requests part answers, under the name it uses itself, so the page asks once. */
export const useAsked = (id: string, look: boolean, enabled = true) => useQuery({ enabled, queryKey: ['requests', 'title', id, look], queryFn: () => api<TitleAsk>('GET', `/requests/title/${at(id)}${look ? '?look=true' : ''}`), retry: false });
export const useSeason = (id: string, season: number) => useQuery({ queryKey: ['titles', 'one', id, 'season', season], queryFn: () => api<EpisodeView[]>('GET', `/titles/${at(id)}/seasons/${season}`), placeholderData: (before, q) => (q?.queryKey[2] === id ? before : undefined) });
export const useLike = (id: string) => useQuery({ queryKey: ['titles', 'one', id, 'like'], queryFn: () => api<TitleCard[]>('GET', `/titles/${at(id)}/like`), staleTime: 600_000 });
export const usePlay = (id: string, on: boolean) => useQuery({ queryKey: ['player', 'play', id], queryFn: () => api<PlayView>('GET', `/titles/${at(id)}/play`), enabled: on });

// ---------- The library ----------

export interface Shown { kind: 'all' | TitleKind | 'gaps'; genre: string; sort: string; q?: string }
const PAGE = 60;
export const useLibrary = (by: Shown) => useInfiniteQuery({
  queryKey: ['library', 'list', by],
  queryFn: ({ pageParam }) => api<LibraryView>('GET', `/library${query({ kind: by.kind === 'movie' || by.kind === 'series' ? by.kind : '', gaps: by.kind === 'gaps', genre: by.genre, sort: by.sort, q: by.q, skip: pageParam, take: PAGE })}`),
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
