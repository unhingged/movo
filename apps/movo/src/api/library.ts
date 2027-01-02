import { infiniteQueryOptions, keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, ask, runs, useMe } from './client';
import type { CatalogueView, LibraryFolderView, LibraryView, ScanView } from './types';

/* What is at home. The keys are those of the web app, so the server's messages fit both. */

/** kind: "gaps" is every series with something missing. sort: "" is newest first, or the best match while somebody searches. */
export interface Shown { kind: 'all' | 'movie' | 'series'; gaps: boolean; subtitles: boolean; genre: string; sort: '' | 'name' | 'year' | 'size'; q: string }
export const EVERYTHING: Shown = { kind: 'all', gaps: false, subtitles: false, genre: '', sort: '', q: '' };
const PAGE = 60;
const query = (all: Record<string, string | number | boolean>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(all)) if (v !== '' && v !== false) p.set(k, String(v)); return p.toString(); };

export const libraryQuery = (by: Shown) => infiniteQueryOptions({
  queryKey: ['library', 'list', by],
  queryFn: ({ pageParam, signal }) => ask<LibraryView>(`/library?${query({ kind: by.kind === 'all' ? '' : by.kind, gaps: by.gaps, subtitles: by.subtitles, genre: by.genre, sort: by.sort, q: by.q, skip: pageParam, take: PAGE })}`, signal),
  initialPageParam: 0,
  getNextPageParam: (last, all) => (all.length * PAGE < last.total ? all.length * PAGE : undefined),
});
export const useLibrary = (by: Shown) => useInfiniteQuery({ ...libraryQuery(by), placeholderData: keepPreviousData });
/** Series with something missing, for what can be asked for. Its key is "titles": the server names that topic when somebody asks or a request moves on, and "library" only when files change. Then it names both. */
export const useGaps = (on: boolean) => useQuery({ queryKey: ['titles', 'gaps'], queryFn: () => api<LibraryView>('GET', `/library?${query({ gaps: true, take: PAGE })}`), enabled: on, refetchInterval: (q) => (q.state.data?.titles.some((t) => t.title.standing.state === 'downloading') ? 5000 : false) });
/** How many there are, and the first covers. For somebody who has just come in. */
export const useAtHome = (kind: 'movie' | 'series', take: number) => useQuery({ queryKey: ['library', 'list', 'first', kind, take], queryFn: () => api<LibraryView>('GET', `/library?${query({ kind, take })}`) });

const useRuns = () => runs(useMe().data?.person);
export const useFolders = () => useQuery({ queryKey: ['library', 'folders'], queryFn: () => api<LibraryFolderView[]>('GET', '/library/folders'), enabled: useRuns() });
export const useScan = () => useQuery({ queryKey: ['library', 'scan'], queryFn: () => api<ScanView>('GET', '/library/scan'), enabled: useRuns() });
export const useCatalogue = () => useQuery({ queryKey: ['settings', 'tmdb'], queryFn: () => api<CatalogueView>('GET', '/catalogue'), enabled: useRuns() });

/** What somebody types, once they pause. The second one is for the key Search, which doesn't wait for that. */
export function useSettled(text: string) {
  const words = text.trim(), [settled, set] = useState(words);
  useEffect(() => { const t = setTimeout(() => set(words), words ? 260 : 0); return () => clearTimeout(t); }, [words]);
  return [settled, set] as const;
}
