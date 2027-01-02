/* The first titles of several lists at once, for a page with a row of each. They come from the same address as one of them alone (useFind in titles.ts), so every movo knows it. */
import { useQueries } from '@tanstack/react-query';
import { api } from './client';
import { years, type Narrow } from './titles';
import type { TitlePage } from './types';

export interface Listed { by: Narrow; best: boolean }
const pathOf = ({ by, best }: Listed): `/${string}` => `/discover/find?${new URLSearchParams(Object.entries({ ...by, ...years(by.year), sort: best ? 'rating' : '' }).filter(([, v]) => v !== '').map(([k, v]) => [k, String(v)]))}`;
export const useFirstOf = (all: Listed[]) => useQueries({ queries: all.map((x) => ({ queryKey: ['titles', 'find', 'first', x.by, x.best], queryFn: () => api<TitlePage>('GET', pathOf(x)), staleTime: 600_000, retry: 1 })) });
