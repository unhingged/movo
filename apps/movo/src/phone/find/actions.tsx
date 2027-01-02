import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ApiProblem, runs, usePerson } from '@/api/client';
import { failed, useAskFor, useDo, useTitleAsk, useUndoable } from '@/api/requests';
import type { EpisodeRef, TitleAsk } from '@/api/types';
import { toast } from '@/kit';
import { list, type IconName } from '@/look';
import { seasons } from './words';

export interface Act { key: string; label: string; icon?: IconName; busy?: boolean; onPress: () => void }

/** Episodes that are out and not here, in a season that is here otherwise. */
const holes = (t: TitleAsk) => t.seasons.filter((s) => s.number > 0).flatMap((s) => s.missing.map((number) => ({ season: s.number, number })));
/** Seasons of which nothing is here. */
export const absent = (t: TitleAsk) => t.seasons.filter((s) => s.number > 0 && !s.here && !s.asked && s.out > 0).map((s) => s.number);

/** Asks for single episodes that are missing, and says what comes of it. error: what stands beside the button, also that somebody has no requests left. */
export function useGaps(t: TitleAsk | undefined) {
  const ask = useAskFor(), [none, setNone] = useState<ApiProblem>();
  const get = (episodes: EpisodeRef[]) => {
    if (!t) return;
    setNone(t.left.count === 0 ? new ApiProblem('left', `No requests left this ${t.left.limit?.per}`) : undefined);
    if (t.left.count === 0) return;
    ask.mutate({ ask: { titleId: t.titleId, seasons: null, episodes, qualityId: null }, done: (a) => void toast(a.outcome === 'asked' || t.needsYes ? `${t.boss} gets a message` : `movo looks for ${episodes.length === 1 ? `episode ${episodes[0]!.number}` : `${episodes.length} episodes`}`, undefined, a.outcome === 'asked' || t.needsYes ? 'mail' : 'check') });
  };
  return { get, busy: ask.isPending, error: none ?? ask.error };
}

/** Where asking and a request open, for a screen that has no routes for them: the TV. */
export interface Go { ask?: (id: string, seasons?: number[]) => void; request?: (id: string) => void }
/** What somebody can do about a title, after web/src/slices/requests/TitleAction.tsx. The first one is the main one, unless it can be watched already. alone: on its own page. */
export function useActions(titleId: string, alone: boolean, go?: Go) {
  const me = usePerson(), admin = runs(me), router = useRouter(), q = useTitleAsk(titleId, alone), t = q.data, r = t?.request, act = useDo(r?.id ?? ''), gaps = useGaps(t), say = useUndoable(), all: Act[] = [];
  const open = (chosen?: number[]) => go?.ask ? go.ask(titleId, chosen) : router.push({ pathname: '/sheet/ask', params: { id: titleId, ...(chosen?.length ? { seasons: chosen.join(',') } : {}) } });
  if (t?.mayAsk) {
    const here = t.seasons.some((s) => s.here > 0) || (t.kind === 'movie' && t.here), get = admin ? 'Get' : 'Ask for', gone = here ? holes(t) : [], no = here ? absent(t) : [], early = !!r && ['asked', 'approved', 'searching'].includes(r.state), id = r?.id;
    const press = (name: string, done: string) => act.mutate({ act: name, done: () => void say(done, id!) });
    if (alone && id && admin && r.state === 'asked') all.push({ key: 'yes', label: 'Approve', icon: 'check', busy: act.isPending, onPress: () => press('approve', `Approved. ${list(r.by.map((p) => p.name))} will hear about it.`) });
    if (id && (admin || (alone && t.mine))) all.push({ key: 'open', label: admin ? 'Open the request' : "See how it's going", onPress: () => (go?.request ? go.request(id) : router.push({ pathname: '/request/[id]', params: { id } })) });
    if (r && !t.mine && !admin) all.push({ key: 'too', label: 'Ask for it too', icon: 'plus', onPress: () => open() });
    if (!r && !here) all.push({ key: 'ask', label: admin ? 'Get it' : t.wasDeclined ? 'Ask again' : 'Ask for it', icon: admin ? 'download' : 'plus', onPress: () => open() });
    if (alone && !r && gone.length) all.push({ key: 'gaps', label: `${admin ? 'Look for' : 'Ask for'} ${gone.length === 1 ? 'it' : gone.length === 2 ? 'both' : `all ${gone.length}`}`, icon: 'search', busy: gaps.busy, onPress: () => gaps.get(gone) });
    else if (!r && no.length) all.push({ key: 'more', label: !alone || no.length < 3 ? `${get} ${seasons(no)}` : `${get} more seasons`, icon: 'plus', onPress: () => open(no.length === 1 ? no : undefined) });
    if (id && t.mine && early && !(admin && alone)) all.push({ key: 'back', label: 'Withdraw', busy: act.isPending, onPress: () => press('cancel', r.by.length > 1 ? `You left the request for ${t.titleName}` : `${t.titleName} was withdrawn`) });
  }
  // What failed once counts as answered, also while movo is asked again: otherwise what the page shows for it would go away and come back each time
  return { all, ask: t, waits: q.isPending, lost: !t && q.errorUpdateCount > 0, trying: q.isFetching, error: q.error, again: q.refetch, wrong: failed(act.error ?? gaps.error) };
}
