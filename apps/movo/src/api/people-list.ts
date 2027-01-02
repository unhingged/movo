import { useQuery } from '@tanstack/react-query';
import { api, runs, useMe } from './client';
import type { PersonView } from './types';

/** Everybody who may ask for something, for a filter. Under the web app's name, so the page of the people shares the answer. */
export const useAskers = () => useQuery({ queryKey: ['people'], queryFn: () => api<PersonView[]>('GET', '/people'), enabled: runs(useMe().data?.person) }).data?.filter((p) => p.role !== 'viewer') ?? [];
