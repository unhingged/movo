import { useMutation, useQuery } from '@tanstack/react-query';
import { api, keep, queries } from './client';
import type { CarryOn, PairAsk, PlayAsk, PlayChange, PlayLate, PlayStart, PlayTitle, PosterLight, TitleCard, TitleSeen, WatchedForm } from './types';

/** What may be null may be left out as well: the server reads both the same way. */
export type Loose<T> = { [K in keyof T as null extends T[K] ? never : K]: T[K] } & { [K in keyof T as null extends T[K] ? K : never]?: T[K] };

/* Everything about watching. The server names the topic "play" when something of it changed, for this person only. */

export const play = {
  start: (ask: Loose<PlayAsk>) => api<PlayStart>('POST', '/play', ask),
  change: (id: string, to: Loose<PlayChange>) => api<PlayStart>('PUT', `/play/${id}`, to),
  /** The same film once more, with what has come since: subtitles, small pictures. Nothing begins anew. 404 when it has ended */
  now: (id: string) => api<PlayStart>('GET', `/play/${id}`, undefined, { quick: true }),
  /** About every ten seconds, and when somebody pauses, jumps or stops */
  place: (id: string, at: number, playing: boolean) => api('PUT', `/play/${id}/place`, { at, playing }, { quick: true }),
  stop: (id: string, at: number) => api('DELETE', `/play/${id}?at=${at.toFixed(1)}`, undefined, { quick: true }),
  /** A place that couldn't be said at that time */
  late: (titleId: string, place: Loose<PlayLate>) => api('PUT', `/play/titles/${encodeURIComponent(titleId)}/place`, place),
};

/** The two colours of a poster, worked out by movo from its real points. Null: a movo that doesn't know this yet, or no poster. */
export const posterLight = (titleId: string) => api<PosterLight>('GET', `/play/light/${encodeURIComponent(titleId)}`, undefined, { quick: true }).catch(() => null);

/** The row "Carry on". Empty: it isn't shown. */
export const useCarryOn = () => useQuery({ queryKey: ['play', 'carry-on'], queryFn: () => api<CarryOn[]>('GET', '/play/carry-on') });
/** What is here and this person has watched nothing of, the newest first. Without an answer the row stays away. */
export const useUnseen = () => useQuery({ queryKey: ['play', 'unseen'], queryFn: () => api<TitleCard[]>('GET', '/play/unseen?take=20'), retry: false });
/** The same, best rated first, for the row with the large pictures. An older movo doesn't know the order and gives the newest: phone/find/today.ts looks at the ratings itself. */
export const useBest = () => useQuery({ queryKey: ['play', 'unseen', 'best'], queryFn: () => api<TitleCard[]>('GET', '/play/unseen?take=60&order=best'), retry: false });
/** Where Jellyfin shows this title, in homes that have it too. Null: nobody connected it, or it doesn't answer. */
export const useElsewhere = (titleId: string, on: boolean) => useQuery({ queryKey: ['player', 'play', titleId], queryFn: () => api<{ link: string | null }>('GET', `/titles/${encodeURIComponent(titleId)}/play`), enabled: on, retry: false }).data?.link ?? null;
/** For the covers of the library: what this person has seen, and how far they are in the rest (0 to 1). Without an answer, as from an older movo, the covers stay plain. */
export const useSeenTitles = () => useQuery({ queryKey: ['play', 'seen'], queryFn: () => api<TitleSeen[]>('GET', '/play/seen'), retry: false });
/** Takes a title out of the row and forgets its place. Offer Undo with putBack. */
export const useTakeOut = () => useMutation({
  mutationFn: (titleId: string) => api('DELETE', `/play/carry-on/${encodeURIComponent(titleId)}`),
  onMutate: (titleId) => keep<CarryOn[]>(['play', 'carry-on'], (before) => before?.filter((c) => c.titleId !== titleId)),
  onSettled: () => void queries.invalidateQueries({ queryKey: ['play'] }),
});
export const putBack = (titleId: string) => api('POST', `/play/carry-on/${encodeURIComponent(titleId)}/undo`).then(() => queries.invalidateQueries({ queryKey: ['play'] }));

/** Where this person is in a title, and what its file has. */
export const playTitle = (titleId: string) => ({ queryKey: ['play', 'titles', titleId], queryFn: () => api<PlayTitle>('GET', `/play/titles/${encodeURIComponent(titleId)}`) });
export const usePlayTitle = (titleId: string, on = true) => useQuery({ ...playTitle(titleId), enabled: on });
/** Without an episode it is the whole season, without a season everything. */
export const useWatched = (titleId: string) => useMutation({
  mutationFn: (form: Loose<WatchedForm>) => api<PlayTitle>('PUT', `/play/titles/${encodeURIComponent(titleId)}/watched`, form),
  onSuccess: (now) => { void keep(['play', 'titles', titleId], now); void queries.invalidateQueries({ queryKey: ['play', 'carry-on'] }); },
});

/** Somebody at a TV shows this code. Who is it, and: let them in. */
export const usePairAsk = (code: string) => useQuery({ queryKey: ['pair', code], queryFn: () => api<PairAsk>('GET', `/pair/code/${encodeURIComponent(code)}`), enabled: code.length === 6, retry: false, staleTime: 0 });
export const letIn = (code: string) => api('POST', `/pair/code/${encodeURIComponent(code)}`);
