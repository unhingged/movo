import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { PosterView } from '../api/types';

/**
 * The twelve covers of what the world watches this week. movo keeps them for its sign-in page, so everybody may see them, they say nothing about this household, and
 * looking at them never makes movo ask the movie database. Until they hang there, movo is asked again now and then.
 */
export const useWall = (again: number) => useQuery({ queryKey: ['door'], queryFn: () => api<PosterView[]>('GET', '/art/door'), retry: false, refetchInterval: (q) => (q.state.data?.length ? false : again) }).data;
/** Only a picture that is kept already. Every other address for a cover may fetch one. */
export const kept = (id: string) => `/api/art/door/${encodeURIComponent(id)}`;
