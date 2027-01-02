/* What somebody can do on the page of a title, as data: one large button, a few small ones, and a menu for what is needed once in a while. The same rules as phone/find/todo.ts. Where things open is the TV's own, and what is typed or opens a browser isn't here. */
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, Linking, Platform } from 'react-native';
import { ApiProblem, problem, queries, runs, usePerson, useReach } from '@/api/client';
import { play as player, usePlayTitle, useWatched } from '@/api/play';
import { useTitleAsk, useWrong } from '@/api/requests';
import { useSubs, useTitleSubs } from '@/api/subs';
import { sizeOf, titleQuery } from '@/api/titles';
import type { CarryOn, PlayTitle, TitleView } from '@/api/types';
import { failed } from '@/kit';
import { gb } from '@/look';
import { clipsOf } from '@/phone/find/extras';
import { useGoing } from '@/phone/find/season';
import { useActions } from '@/phone/find/actions';
import { held } from '@/phone/find/answer';
import { useRemove } from '@/phone/find/remove';
import { line } from '@/phone/find/subs/words';
import { backTo } from '@/phone/find/tells';
import { part, plays, starts } from '@/phone/find/watch';
import { answered } from './facts';
import { watch } from './go';
import { last } from './stage/focus';
import type { SignName } from './stage/Sign';
import { question } from './stage/Sheet';
import { undo } from './stage/undo';
import { useUndo } from './stage/Undone';
import { openAsk, openBetter, openRequest, openSubs, openWrong } from './ways';

const BAD = "movo couldn't save that. Try again.";
/** In place of what movo would say about getting it */
export const CANT = "movo couldn't check if you can ask for it.";
/** say: what a screen reader hears, when it is more than the word. on: it is a switch. stays: the menu stays open. */
export interface Deed { key: string; label: string; say?: string; sub?: string; need?: boolean; icon?: SignName; on?: boolean; busy?: boolean; danger?: boolean; stays?: boolean; onPress: () => void }
export interface Todo { main: Deed | null; /** How far somebody is in it, from 0 to 1 */ part: number; small: Deed[]; /** What is behind More. Empty: there is none */ more: Deed[]; why: string; wrong: string | undefined; /** The large button isn't known yet */ waits: boolean }

/** Which subtitles it has, for the languages this person reads. Null until it is here. */
export function useSubsLine(id: string) {
  const me = usePerson(), view = useSubs().data, t = useTitleSubs(id).data;
  return view && t?.here && t.languages.length ? line(t, { view, kind: t.kind, admin: runs(me), viewer: me.role === 'viewer' }) : null;
}
/** Marks it as watched or not, all of it, a season or one episode. What was pressed takes that back, for as long as somebody stays on it (stage/undo.ts). */
export function useMark(id: string, p: PlayTitle | undefined) {
  const mark = useWatched(id), bad = () => failed(BAD), [wrong, setWrong] = useState<string>();
  /** It says how to take it back, for a place that offers that itself. */
  const put = async (on: boolean, season: number | null, episode: number | null) => {
    const one = season === null ? p : p?.episodes.find((e) => e.season === season && e.episode === episode), at = one?.at, length = one?.length, began = queries.getQueryData<CarryOn[]>(['play', 'carry-on'])?.find((x) => x.titleId === id && (x.season ?? null) === season && x.episode === episode)?.watchedAt;
    // The menu it was pressed in is gone by then, so this waits for the promise and not for a word from the mutation
    await mark.mutateAsync({ on, season, episode });
    return async () => {
      for (const x of backTo(p, on, season, episode)) await mark.mutateAsync(x);
      // Where somebody was in it comes back too, and the day that was
      if (on && at && length) await player.late(id, { at, length, when: began ?? new Date().toISOString(), season, episode });
    };
  };
  /** at: what was pressed, and its name for Undo. fails: a place that says itself what went wrong */
  const set = (on: boolean, season: number | null, episode: number | null, said: string, at: { key: string; view: unknown }, fails: () => void = bad) => { setWrong(undefined); void put(on, season, episode).then((back) => { AccessibilityInfo.announceForAccessibility(said); undo.offers({ ...at, back: () => void back().catch(fails) }); }, fails); };
  return { set, put, bad, wrong, /** Said on the page itself */ fails: (text = BAD) => setWrong(text), busy: mark.isPending };
}
/** Takes all of its files away, after a question that says how much that is. */
export function useDrop() {
  const remove = useRemove(), client = useQueryClient();
  const drop = async (now: TitleView, more = ''): Promise<void> => {
    if (!await question({ title: `Remove ${now.name}?`, text: `${more}This deletes ${gb(sizeOf(now))} from the disk. It can't be undone, but anyone can ask for it again.`, ok: 'Remove', danger: true })) return;
    // The question comes back with what is there now, so the person can decide again
    await remove.mutateAsync(now).catch(async (e: unknown) => {
      if (!(e instanceof ApiProblem && e.code === 'changed')) { failed(problem(e) ?? BAD); return; }
      const next = await client.fetchQuery({ ...titleQuery(now.id), staleTime: 0 });
      remove.reset();
      if (next.files?.length) await drop(next, `Its files changed since you looked: ${next.files.length === 1 ? 'there is 1' : `there are ${next.files.length}`} now. `);
    });
  };
  return { drop, busy: remove.isPending };
}
/** The film opens in the TV's own YouTube app. An Android TV would hand a web address to its browser, and it has none. false: there is no such app, and whoever asked says so (NO_APP). */
export const trailer = (key: string): Promise<boolean> => Linking.openURL(`${Platform.OS === 'ios' ? 'youtube' : 'vnd.youtube'}://www.youtube.com/watch?v=${encodeURIComponent(key)}`).then(() => true, () => false);
export const NO_APP = 'This TV has no YouTube app';

/** New episodes of a series that goes on, as lines of the menu. */
function useFollows(t: TitleView | undefined): Deed[] {
  const x = useGoing(t);
  return x?.rows.map(({ key, label, on, turn }) => ({ key, label, on, stays: true, onPress: turn, ...(key === 'tell' ? { say: `${label}, ${x.where}. ${x.foot}`, sub: x.foot } : {}) })) ?? [];
}

export function useTodo(id: string, name: string, t: TitleView | undefined): Todo {
  const me = usePerson(), admin = runs(me), here = !!t && held(t), far = useReach() === 'gone', can = useActions(id, true, { ask: openAsk, request: openRequest }), asks = useTitleAsk(id, true), play = usePlayTitle(id, here), p = play.data, mark = useMark(id, p), w = useWrong(id).data, away = useDrop(), forget = useRemove(), key = `seen ${id}`, was = useUndo(key, `${name} is as it was`), subs = useSubsLine(id), follows = useFollows(t), series = t?.kind === 'series';
  const act = (...keys: string[]): Deed | undefined => keys.map((k) => can.all.find((x) => x.key === k)).find(Boolean) as Deed | undefined, film = t?.trailers[0], small: Deed[] = [], more: Deed[] = [], add = (to: Deed[], ...l: (Deed | false | null | undefined)[]) => { for (const x of l) if (x) to.push(x); };
  const request = act('open'), back = act('back');
  const lost = !!t && !here && me.role !== 'viewer' && !asks.data && answered(asks);
  let main: Deed | null = null;
  if (here) {
    const one = plays(p), { label, left } = starts(p, series), says = left ? `${label}, ${left}` : label, eps = p?.episodes.filter((e) => e.here) ?? [], all = !!p && (series ? eps.length > 0 && eps.every((e) => e.watched) : p.watched);
    if (answered(play)) main = { key: 'watch', label: says, icon: 'play', say: `${says}. ${name}${one.season != null ? `, season ${one.season}, episode ${one.episode}` : ''}`, onPress: () => watch(id, one) };
    if (part(p) > 0) small.push({ key: 'start', label: 'From the start', say: 'Watch it from the start', icon: 'start', onPress: () => watch(id, { ...one, from: 0 }) });
    if (p) small.push({ key: 'seen', label: was.on ? 'Undo' : 'Watched', say: `${all ? 'Watched' : series ? 'Mark all as watched' : 'Mark as watched'}${was.on ? '. Undo' : ''}`, icon: 'check', on: all, busy: mark.busy, onPress: () => { if (was.on) was.takes(); else mark.set(!all, null, null, all ? `${name} isn't marked any more` : `${name} is marked as watched`, { key, view: last.view }, () => mark.fails()); } });
    add(more, request && { ...request, icon: 'requests' }, back && { ...back, icon: 'close' }, act('too'), act('more'), act('gaps'), subs && { key: 'subs', label: 'Subtitles', icon: 'captions', sub: subs.tone === 'need' || subs.tone === 'run' ? subs.sub ?? subs.head : undefined, onPress: () => openSubs(id, subs.tone === 'need' || subs.tone === 'run' ? subs.to : undefined) });
    if (w?.here && !w.busy) add(more, admin && { key: 'better', label: 'Find another copy', icon: 'refresh', onPress: () => openBetter(id) }, (admin || !w.mine) && { key: 'wrong', label: 'Something is wrong with it', icon: 'warn', onPress: () => openWrong(id) });
    if (admin && t.files?.length) more.push({ key: 'drop', label: 'Remove from the library', icon: 'trash', danger: true, onPress: () => void away.drop(t) });
    more.push(...follows);
  } else if (t && answered(asks)) {
    const yes = act('yes'), first = yes ?? request ?? act('too', 'ask') ?? null, named = request && { ...request, icon: 'requests' as const, label: admin ? 'The request' : 'Your request' };
    main = first && { ...first, say: `${first.label}. ${name}` };
    // Nothing is known about asking for it. The button asks once more
    if (lost) main = { key: 'again', label: 'Try again', icon: 'refresh', busy: asks.isFetching, say: `${CANT} Try again`, onPress: () => void asks.refetch() };
    add(small, yes && named, back && { ...back, icon: 'undo' });
    if (t.goneAt && !t.request && admin) small.push({ key: 'forget', label: 'Take it off', say: 'Take it off the list', icon: 'trash', busy: forget.isPending, onPress: () => forget.mutate(t, { onSuccess: () => { if (router.canGoBack()) router.back(); } }) });
  }
  // The trailer stands before the tick and before Withdraw, and after what belongs to the large button. With a row of trailers below (clips.tsx) it isn't here too
  if (film && !(t && clipsOf(t))) small.splice(small.findIndex((x) => x.key === 'start' || x.key === 'open') + 1, 0, { key: 'trailer', label: 'Trailer', say: 'Play the trailer, in the YouTube app', icon: 'film', onPress: () => void trailer(film.key).then((is) => mark.fails(is ? '' : NO_APP)) });
  return { main, part: here ? part(p) : 0, small, more, why: far && t && !here && me.role !== 'viewer' ? 'Asking has to wait until this TV reaches movo.' : '', wrong: can.wrong ?? mark.wrong ?? (forget.isError ? BAD : undefined), waits: !t || !answered(here ? play : asks) };
}
