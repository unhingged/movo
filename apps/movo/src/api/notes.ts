/* The inbox and how movo is, after web/src/slices/notify/api.ts. */
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, runs, useMe } from './client';
import type { HealthLine, HealthView, NotesView, ReadNotes } from './types';

export const useNotes = () => useQuery({ queryKey: ['notes'], queryFn: () => api<NotesView>('GET', '/notes'), enabled: !!useMe().data?.person });
/** ids null: all of them. */
export const useRead = () => useMutation({ mutationFn: (ids: string[] | null) => api('POST', '/notes/read', { ids } satisfies ReadNotes) });

export const useHealth = () => useQuery({ queryKey: ['health'], queryFn: () => api<HealthView>('GET', '/health'), enabled: runs(useMe().data?.person) });
export const unwell = (h: HealthView): HealthLine[] => h.groups.flatMap((g) => g.lines).filter((l) => l.level !== 'fine' && !l.off);
