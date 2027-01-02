/* Requests, after web/src/slices/requests/api.ts: the same addresses and the same first words in the keys. */
import { keepPreviousData, useMutation, useMutationState, useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef } from 'react';
import { toast } from '../kit/talk';
import { many } from '../look/text';
import { api, ApiProblem, keep, problem, queries, runs, useMe } from './client';
import type {
  AppTest, AskAnswer, AskEpisode, AskFor, BetterCopies, FollowView, LibraryFolderView, LooseFileView, OverviewView, PersonView, PlayView, RequestChange, RequestCounts, RequestLine, RequestLists, RequestNeeds, RequestPage, RequestProgress, RequestState, TitleAsk, WrongKind, WrongPage,
} from './types';

const at = encodeURIComponent;
const requestPath = (id: string): `/requests/${string}` => `/requests/${at(id)}`;

/** Reports and requests that are stuck. For whoever runs movo. */
export const useStuck = (on: boolean) => useQuery({ queryKey: ['requests', 'needs'], queryFn: () => api<RequestNeeds>('GET', '/overview/needs'), enabled: on });
/** Who empty: everybody whose requests this person may see. */
export const useLists = (who = '', take = 50) => useQuery({ queryKey: ['requests', 'lists', who, take], queryFn: () => api<RequestLists>('GET', `/requests?take=${take}${who ? `&who=${at(who)}` : ''}`), placeholderData: keepPreviousData });
/** The newest four. For whoever runs movo, and for everybody themselves. */
export const useNewest = (personId: string) => useQuery({ queryKey: ['requests', 'person', personId], queryFn: () => api<RequestLine[]>('GET', `/requests/person/${at(personId)}`) });
export const useCounts = () => useQuery({ queryKey: ['requests', 'counts'], queryFn: () => api<RequestCounts>('GET', '/requests/counts'), enabled: runs(useMe().data?.person) });
/** The one that is being cancelled from its own page. It is gone a moment before the page is left, so nobody asks for it again until then. */
let leaving = '';
export const leave = (id: string) => { leaving = id; };
export function useRequest(id: string) {
  useEffect(() => () => leave(''), [id]);
  const page = useQuery({ queryKey: ['requests', 'one', id], queryFn: () => api<RequestPage>('GET', requestPath(id)), enabled: () => leaving !== id }), data = useOnTop(page.data, ['requests', 'change', id], lay);
  return { data, error: page.error, refetch: page.refetch, dataUpdatedAt: page.dataUpdatedAt };
}
/** Look: movo may ask the indexers what there is, because the page of this title is open. */
export const useTitleAsk = (id: string, asks = false) => { const open = useContext(Looks), look = asks && open; return useLast(id, useQuery({ queryKey: ['requests', 'title', id, look], queryFn: () => api<TitleAsk>('GET', `/requests/title/${at(id)}${look ? '?look=true' : ''}`) })); };
/** On the TV a card opens to its page, and that page asks again, now with the indexers. Until the new answer is here the last one stands, or what it says and its button would go away for that moment. A failure is an answer too. */
export function useLast<Q extends { data: unknown; errorUpdateCount: number }>(id: string, q: Q): Q {
  const last = useRef<{ id: string; q: Q }>(undefined);
  if (q.data !== undefined || q.errorUpdateCount > 0) last.current = { id, q };
  return last.current?.id === id ? last.current.q : q;
}
/** Whether the page about a title is really open. For an open one movo may ask the indexers, and they allow only so many questions a day. Somebody who goes through a row as large cards on the TV hasn't opened anything yet (tv/large.tsx), and there nothing asks them, whatever the page is made of. */
export const Looks = createContext(true);
export const useEpisodes = (id: string, season: number) => useQuery({ queryKey: ['requests', 'title', id, 'episodes', season], queryFn: () => api<AskEpisode[]>('GET', `/requests/title/${at(id)}/episodes/${season}`) });
type FollowChange = Partial<Pick<FollowView, 'get' | 'tell'>>;
const follows = (f: FollowView, c: FollowChange) => ({ ...f, ...c });
const followed = (id: string) => ['requests', 'title', id, 'follow'];
export const useFollow = (id: string) => useOnTop(useQuery({ queryKey: followed(id), queryFn: () => api<FollowView>('GET', `/requests/title/${at(id)}/follow`) }).data, ['requests', 'follow', id], follows);
export const useFollowing = (id: string) => useMutation({ ...onTop(['requests', 'follow', id], followed(id), follows), mutationFn: (c: FollowChange) => api('PUT', `/requests/title/${at(id)}/follow`, c) });
export const useWrong = (id: string) => useQuery({ queryKey: ['requests', 'title', id, 'wrong'], queryFn: () => api<WrongPage>('GET', `/wrong/${at(id)}`) });
export const useBetter = (id: string, season: number | null, kind: WrongKind | null) => useQuery({ queryKey: ['requests', 'title', id, 'better', season, kind], queryFn: () => api<BetterCopies>('GET', `/requests/title/${at(id)}/better?${new URLSearchParams({ ...(season == null ? {} : { season: String(season) }), ...(kind ? { kind } : {}) })}`) });
export const useLoose = (id: string) => useQuery({ queryKey: ['downloads', 'loose', id], queryFn: () => api<LooseFileView[]>('GET', `${requestPath(id)}/files`), staleTime: 0 });

/* From other parts, under the names they use themselves, so everybody shares one answer */
export const useAsking = () => useQuery({ queryKey: ['people'], queryFn: () => api<PersonView[]>('GET', '/people'), retry: false });
export const useRoom = () => useQuery({ queryKey: ['library', 'folders'], queryFn: () => api<LibraryFolderView[]>('GET', '/library/folders'), retry: false });
export const usePlayLink = (id: string, on: boolean) => useQuery({ queryKey: ['player', 'play', id], queryFn: () => api<PlayView>('GET', `/titles/${at(id)}/play`), enabled: on, retry: false });

// ---------- What moves every few seconds ----------

/** Its key is a topic of its own, so a percentage doesn't ask for every list again. */
const useProgress = (on: boolean) => useQuery({ queryKey: ['requests/progress'], queryFn: () => api<RequestProgress[]>('GET', '/requests/progress'), enabled: on }).data;
/** The same requests, with the newest percentages. */
export function useMoving<T extends Pick<RequestLine, 'id' | 'state' | 'percent' | 'minutesLeft' | 'copy'>>(lines: T[]): T[] {
  const now = useProgress(lines.some((l) => moves(l.state)));
  return now ? lines.map((l) => { const p = moves(l.state) && now.find((x) => x.id === l.id); return p ? { ...l, ...numbers(l.state, p) } : l; }) : lines;
}
const moves = (s: RequestState) => s === 'downloading' || s === 'importing';
/** While it is copied into the library it has a percentage of its own. */
export const numbers = (s: RequestState, p: RequestProgress) => (s === 'downloading' ? { percent: p.percent, minutesLeft: p.minutesLeft } : { copy: p.copy });
export const useParts = (id: string, state: RequestState) => useProgress(moves(state))?.find((p) => p.id === id);

// ---------- Badges ----------

export const useWaiting = () => useCounts().data?.waiting ?? 0;

// ---------- Changes ----------

/** What went wrong, for a button that has no field of its own to say it next to. */
export const failed = (e: unknown) => (e instanceof ApiProblem ? e.message : problem(e));

export const again = () => queries.invalidateQueries({ queryKey: ['requests'] });

/** done also runs when a live update took the button away before the answer came, which the callbacks of mutate() don't. */
interface Press { act: string; body?: unknown; done?: (answer: unknown) => void }

/** One press on a request, such as 'approve'. Two presses on the same request go one after the other. */
export function useDo(id: string) {
  return useMutation({ scope: { id: `request ${id}` }, mutationFn: ({ act, body }: Press) => api<unknown>('POST', `${requestPath(id)}/${act}`, body), onSuccess: (a, { done }) => done?.(a), onSettled: again });
}

/** Says what happened, and offers to take it back. */
export function useUndoable() {
  return (text: string, id: string) => toast(text, () => api('POST', `${requestPath(id)}/undo`).finally(again));
}

/*
 * A change shows at once and goes out after the one before. What waits for its answer lies on top of what the server said last, and never in it:
 * the answer to the first of three doesn't take the others back, and one that is refused is gone by itself. So send only what changed.
 */
function useOnTop<T, C>(said: T | undefined, waits: string[], put: (now: T, change: C) => T): T | undefined {
  const all = useMutationState({ filters: { mutationKey: waits, status: 'pending' }, select: (m) => m.state.variables as C });
  return said && all.reduce(put, said);
}
const onTop = <T, C>(waits: string[], key: string[], put: (now: T, change: C) => T) => ({
  mutationKey: waits, scope: { id: waits.join(' ') },
  onSuccess: (_: unknown, change: C) => keep<T>(key, (now) => now && put(now, change)),
  // Loading it anew is for the last one: before that the server doesn't know the others yet
  onSettled: () => { if (queries.isMutating({ mutationKey: waits }) === 1) void again(); },
});

export type Change = Partial<Omit<RequestChange, 'seasons' | 'episodes'>>;
export const useChange = (id: string) => useMutation({ ...onTop(['requests', 'change', id], ['requests', 'one', id], lay), scope: { id: `request ${id}` }, mutationFn: (c: Change) => api('PATCH', requestPath(id), c) });

function lay(p: RequestPage, { picks, ...c }: Change): RequestPage {
  const named = picks?.map((x) => x.season) ?? [], w = p.wish;
  return {
    ...p, gets: known(p, c),
    wish: {
      ...w, ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v === '' ? null : v])),
      ...(picks && {
        seasons: [...w.seasons.filter((s) => !named.includes(s)), ...picks.filter((x) => !x.episodes).map((x) => x.season)].sort((a, b) => a - b),
        episodes: [...w.episodes.filter((e) => !named.includes(e.season)), ...picks.flatMap((x) => (x.episodes ?? []).map((number) => ({ season: x.season, number })))],
      }),
    },
  };
}

/** What the new choice gets, when the page knows it already. */
function known(p: RequestPage, c: Change) {
  if (c.qualityId != null) return p.qualities.find((q) => q.qualityId === (c.qualityId || p.choices.default))?.forecast ?? p.gets;
  if (c.languages) return p.languages.find((l) => l.language === (c.languages![0] ?? null))?.forecast ?? p.gets;
  return p.gets;
}

export function useAskFor() {
  return useMutation({ mutationFn: ({ ask }: { ask: AskFor; done: (a: AskAnswer) => void }) => api<AskAnswer>('POST', '/requests', ask), onSuccess: (a, { done }) => done(a), onSettled: () => Promise.all([again(), queries.invalidateQueries({ queryKey: ['titles'] })]) });
}

export const useNote = (id: string) => useMutation({ mutationFn: (text: string) => api('PUT', `${requestPath(id)}/note`, { text }), onSuccess: () => queries.invalidateQueries({ queryKey: ['requests', 'one', id] }) });
