import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, queries } from '../../api/client';
import { runs, useMe } from '../../api/me';
import type { AskDone, AsksView, AskView, CheckChange, CheckView, FileAnswer, LeftView, Settled } from '../../api/types';
import { answered as told, at } from '../downloads/api';
import type { Ask } from './model';

const useRuns = () => runs(useMe().data?.person);
/** So many are on the page at once. The rest is a number, however many there are. */
const NEXT = 6, LOADS = 40;

/** Which question it is, and whether it is about a download. */
export interface Which { id: string; load: boolean }
export const which = (q: Ask): Which => ({ id: q.id, load: !!q.c });

const list = (o: Record<string, string | number | string[] | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [String(v)]) p.append(k, x); return String(p); };

/** The next questions. first: the one somebody came for. without: what was skipped or just answered. An address has room for a few hundred of them. */
export function useNext(o: { first?: string; without: string[]; apart: string[]; loads: boolean }) {
  const on = useRuns(), { first, without, apart } = o;
  const files = useQuery({ queryKey: ['library', 'asks', first, without, apart], enabled: on, placeholderData: keepPreviousData, queryFn: async () => ({ of: await api<AsksView>('GET', `/library/asks?${list({ take: NEXT, first, without, apart })}`), without }) });
  const loads = useQuery({ queryKey: ['checks', 'asks', first, without], enabled: on && o.loads, placeholderData: keepPreviousData, queryFn: async () => ({ of: await api<CheckView[]>('GET', `/checks?${list({ take: LOADS, first, without })}`), without }) });
  return { files, loads };
}

/** For the lines that lead here: how many there are, and the first of each. The same answer for everybody who asks. */
export function useAsks(on = true) {
  const may = useRuns() && on;
  return {
    files: useQuery({ queryKey: ['library', 'asks', 'first'], enabled: may, queryFn: () => api<AsksView>('GET', '/library/asks?take=1') }).data,
    loads: useQuery({ queryKey: ['checks', 'asks', 'few'], enabled: may, queryFn: () => api<CheckView[]>('GET', '/checks?take=40') }).data,
  };
}

/** The ones nothing speaks against. movo looks into every one of them, so this isn't asked for again after each answer. */
export const useClear = (on: boolean) => useQuery({ queryKey: ['asks', 'clear'], enabled: useRuns() && on, staleTime: 60_000, queryFn: () => api<AskView[]>('GET', '/library/asks/clear') });
export const useAsksOf = (titleId: string | null) => useQuery({ queryKey: ['library', 'asks', 'of', titleId], enabled: useRuns() && !!titleId, queryFn: () => api<AskView[]>('GET', `/library/asks/of/${at(titleId!)}`) });
export const useLeft = () => useQuery({ queryKey: ['library', 'left'], enabled: useRuns(), queryFn: () => api<LeftView>('GET', '/library/left') });

// ---------- Answers ----------

/** Asks for everything an answer may have changed. A question that is just being loaded for the first time would keep the answer from before, so those start again. */
export async function answered() {
  await Promise.all([['library', 'asks'], ['checks', 'asks']].map((queryKey) => queries.cancelQueries({ queryKey })));
  await told();
}

/** What a press did, and how it goes back. until: only for as long as movo can take it back. */
export interface Done { undo?: () => Promise<unknown>; short?: boolean; say?: string }

const back = (d: AskDone): Done => ({ undo: () => api('POST', `/library/asks/undo/${at(d.undo)}`) });
/** A file in the place of an older copy, or one the app has to let go of first, can't go back. Then there is no Undo. */
const settled = (s: Settled, here?: string): Done => ({ undo: s.undo.length ? () => api('POST', '/downloads/undo', { ids: s.undo }) : undefined, short: true, say: s.stayed ?? (s.coming ? undefined : here) });

const NONE: CheckChange = { titleId: null, tags: null, folderId: null, film: null };
export const files = async (answers: FileAnswer[]) => back(await api<AskDone>('POST', '/library/asks/answers', { answers }));
export const leaveFolder = async (path: string) => back(await api<AskDone>('POST', '/library/asks/leave', { path }));
export const askAgain = async (id: string) => back(await api<AskDone>('DELETE', `/library/left/${at(id)}`));
/** here: what to say once it is in the library. */
export const yes = async (id: string, here: string, o: { always?: boolean; change?: Partial<CheckChange> } = {}) => settled(await api<Settled>('POST', `/checks/${at(id)}/yes`, { always: !!o.always, change: o.change ? { ...NONE, ...o.change } : null }), here);
export const alone = async (id: string) => settled(await api<Settled>('POST', `/checks/${at(id)}/leave`));
/** Something movo filed itself gets the folder and the name of the right title, too. */
export const refile = async (titleId: string, to: string, here: string) => settled(await api<Settled>('POST', `/downloads/${at(titleId)}/fix`, { titleId: to, tags: null, folderId: null }), here);
