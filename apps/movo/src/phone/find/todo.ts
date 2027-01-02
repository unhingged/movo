/* What somebody can do on the page of a title: one main button that says what starts, a few small ones, and a menu for what is needed once in a while. After prototype/title/page.js. As data, for the phone and the tablet. A phone has only signs beside the main button, so more of it stands in the menu there, and its trailers have a row of their own. */
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { ComponentRef, RefObject } from 'react';
import { Linking, type View } from 'react-native';
import { ApiProblem, problem, runs, usePerson, useReach } from '@/api/client';
import { play as player, useCarryOn, useElsewhere, usePlayTitle, useWatched } from '@/api/play';
import { useTitleAsk, useWrong } from '@/api/requests';
import { useSubs, useTitleSubs } from '@/api/subs';
import { sizeOf, titleQuery } from '@/api/titles';
import type { PlayTitle, TitleView } from '@/api/types';
import { aloud, ask, reason, toast, tries, wentWrong } from '@/kit';
import { gb, usePad, type IconName } from '@/look';
import { useActions } from './actions';
import { held } from './answer';
import { usePlay } from './cards';
import { useSpecs } from './facts';
import { out } from './out';
import { useRemove } from './remove';
import { useTrailerPressed } from './searches';
import { useTube } from './tube/useTube';
import { line } from './subs/words';
import { asked, CANT, backTo, copyOf, lineOf } from './tells';
import { part, plays, starts } from './watch';

export type Window = 'about' | 'wrong' | 'better' | 'copy' | 'episodes';
/** Everything that stands over the page of a title comes from routes/sheet/ask.tsx. */
export function useWindow(id: string) { const router = useRouter(); return (what: Window, more: Record<string, string> = {}) => router.push(what === 'copy' ? { pathname: '/sheet/copy', params: { id, ...more } } : what === 'episodes' ? { pathname: '/sheet/episodes', params: { id, ...more } } : { pathname: '/sheet/ask', params: { id, what, ...more } }); }

/** Which subtitles it has, for the languages this person reads. */
export function useSeen(id: string) {
  const me = usePerson(), view = useSubs().data, t = useTitleSubs(id).data;
  return view && t?.here && t.languages.length ? { t, seen: { view, kind: t.kind, admin: runs(me), viewer: me.role === 'viewer' } } : null;
}
/** One sentence about them: head, sub, tone, icon, and where it leads. open goes there. Null: movo has nothing to say about them. */
export function useSubsSay(id: string) {
  const x = useSeen(id), router = useRouter();
  if (!x) return null;
  const l = line(x.t, x.seen), go = (to: { on: string; lang?: string }) => router.push({ pathname: '/sheet/subtitles', params: { id, ...to } });
  return { ...l, open: () => go(l.to), all: () => go({ on: 'all' }) };
}

/** How it stands: tells.ts says it. */
export function useLine(t: TitleView) {
  const me = usePerson(), far = useReach() === 'gone', here = held(t), q = useTitleAsk(t.id, true), p = usePlayTitle(t.id, here).data, going = useCarryOn().data?.find((c) => c.titleId === t.id), l = lineOf(t, me, { ask: asked(q, far), play: p, going });
  return !here && !t.request && !t.goneAt && !q.data && q.errorUpdateCount > 0 && me.role !== 'viewer' ? { ...l, rest: CANT } : l;
}
/** "4K, English and Hungarian, 24 GB". Null: movo knows of no copy. */
export function useCopy(t: TitleView) { const specs = useSpecs(t), subs = useSubsSay(t.id); return copyOf(t, specs, subs); }

/** Takes all of its files away, after a question that says how much that is. */
export function useDrop() {
  const remove = useRemove(), client = useQueryClient();
  const drop = async (now: TitleView, more = ''): Promise<void> => {
    if (!await ask({ title: `Remove ${now.name}?`, text: `${more}This deletes ${gb(sizeOf(now))} from the disk. It can't be undone, but anyone can ask for it again.`, ok: 'Remove', danger: true })) return;
    // The question comes back with what is there now, so the person can decide again
    await remove.mutateAsync(now).catch(async (e: unknown) => {
      if (!(e instanceof ApiProblem && e.code === 'changed')) return;
      const next = await client.fetchQuery({ ...titleQuery(now.id), staleTime: 0 });
      remove.reset();
      if (next.files?.length) await drop(next, `Its files changed since you looked: ${next.files.length === 1 ? 'there is 1' : `there are ${next.files.length}`} now. `);
    });
  };
  return { drop, busy: remove.isPending, error: remove.error };
}

/** The last message about that, and how it goes: whoever presses the button again has taken it back already, and then "Undo" would be wrong. */
let marked = { id: '', over: () => {} };
/** Marks it as watched or not, all of it, a season or one episode. The button and the tick say so. Only what they can't bring back has a message with Undo: several episodes at once, and a place in the middle. menu: it is pressed in a menu, which is gone by then, so a message says what went wrong. Everywhere else that is wrong. */
export function useMark(t: Pick<TitleView, 'id'>, p: PlayTitle | undefined, menu = false) {
  const mark = useWatched(t.id), cant = "movo couldn't save that";
  const set = (on: boolean, season: number | null, episode: number | null, said: string) => {
    const before = p, one = season === null ? before : before?.episodes.find((e) => e.season === season && e.episode === episode), at = one?.at, length = one?.length;
    const several = episode === null && !!before?.episodes.length, back = async () => {
        for (const x of backTo(before, on, season, episode)) await mark.mutateAsync(x);
        // Where somebody was in it comes back too
        if (on && at && length) await player.late(t.id, { at, length, when: new Date().toISOString(), season, episode });
    };
    if (marked.id === t.id) marked.over();
    void mark.mutateAsync({ on, season, episode }).then(
      () => { if (several || (on && at && length)) marked = { id: t.id, over: toast(said, back) }; else aloud(said); },
      (e) => { if (menu) wentWrong(e, cant, () => set(on, season, episode, said)); });
  };
  return { set, busy: mark.isPending, wrong: mark.error && !menu ? reason(mark.error, `${cant}. Try again.`) : undefined };
}

/** say: what a screen reader hears, when it is more than the word. on: it is a switch. off: it can't be pressed now. */
export interface Deed { key: string; label: string; /** The same in fewer letters, for where it has no room */ short?: string; say?: string; icon?: IconName; on?: boolean; busy?: boolean; off?: boolean; danger?: boolean; /** Where a screen reader comes back to */ ref?: RefObject<ComponentRef<typeof View> | null>; onPress: () => void }
export interface Todo { main: Deed | null; /** How far somebody is in it, from 0 to 1, and "25 min left" */ part: number; left: string; small: Deed[]; /** The menu behind More, in groups. Empty: there is none */ menu: Deed[][]; /** Why asking isn't possible right now */ why: string; wrong: string | undefined; /** What can be asked is not known yet */ waits: boolean; again: (() => void) | null; /** It is asked again right now */ trying: boolean }
export function useTodo(t: TitleView): Todo {
  const me = usePerson(), admin = runs(me), here = held(t), far = useReach() === 'gone', can = useActions(t.id, true), p = usePlayTitle(t.id, here).data, play = usePlay(), mark = useMark(t, p), w = useWrong(t.id).data, open = useWindow(t.id), away = useDrop(), forget = useRemove(), router = useRouter(), pressed = useTrailerPressed(), tube = useTube(), subs = useSubsSay(t.id), pad = usePad(), /* Only where there is room for it, as today */ link = useElsewhere(t.id, pad && here);
  const act = (...keys: string[]): Deed | undefined => { const b = keys.map((k) => can.all.find((x) => x.key === k)).find(Boolean); return b && { ...b, off: far }; }, film = t.trailers[0], series = t.kind === 'series', small: Deed[] = [], start: Deed[] = [], often: (Deed | false | null | undefined)[] = [], rare: (Deed | false | null | undefined)[] = [];
  const request = act('open'), named = request && { ...request, off: false, icon: 'requests' as const, label: admin ? 'The request' : 'Your request' }, back = act('back'), withdraw = back && { ...back, icon: 'undo' as const };
  const is = (x: Deed | false | undefined | null): x is Deed => !!x;
  let main: Deed | null = null;
  if (here) {
    const one = plays(p), { label, short, left } = starts(p, series), eps = p?.episodes.filter((e) => e.here) ?? [], all = !!p && (series ? eps.length > 0 && eps.every((e) => e.watched) : p.watched);
    main = { key: 'watch', label: pad && left ? `${label}, ${left}` : label, short, icon: 'play', say: `${label}. ${t.name}${one.season != null ? `, season ${one.season}, episode ${one.episode}` : ''}${left ? `, ${left}` : ''}`, onPress: () => play(t.id, one) };
    if (part(p) > 0) start.push({ key: 'start', label: 'From the start', say: 'Watch it from the start', icon: 'start', onPress: () => play(t.id, { ...one, from: 0 }) });
    if (pad) small.push(...start); else often.push(...start);
    if (p) small.push({ key: 'seen', label: 'Watched', say: series ? 'Mark all as watched' : 'Mark as watched', icon: 'check', on: all, busy: mark.busy, onPress: () => mark.set(!all, null, null, all ? `${t.name} isn't marked any more` : `${t.name} is marked as watched`) });
    often.push(subs && { key: 'subs', label: 'Subtitles', icon: 'captions', onPress: subs.all }, named, withdraw);
    if (w?.here && !w.busy && !w.mine) often.push({ key: 'wrong', label: 'Something is wrong with it', icon: 'warn', off: far, onPress: () => open('wrong') });
    if (admin) {
      if (w?.here && !w.busy) often.push({ key: 'better', label: 'Find another copy', icon: 'refresh', off: far, onPress: () => open('better') });
      if (t.files?.length) { often.push({ key: 'filed', label: 'Folder and tags', icon: 'folder', onPress: () => router.push({ pathname: '/sheet/connection', params: { what: 'filed', id: t.id } }) }); rare.push({ key: 'drop', label: 'Remove from the library', icon: 'trash', danger: true, off: far, onPress: () => void away.drop(t) }); }
    }
    if (link && /^https?:/.test(link)) often.push({ key: 'elsewhere', label: 'Open in Jellyfin', icon: 'open', onPress: () => tries(() => Linking.openURL(link), "Jellyfin couldn't be opened") });
  } else {
    const yes = act('yes');
    main = yes ?? request ?? act('too', 'ask') ?? null;
    (pad ? small : often).push(...[yes && named, withdraw].filter(is));
    if (t.goneAt && !t.request && admin) (pad ? small : rare).push({ key: 'forget', label: pad ? 'Take it off' : 'Take it off the list', say: 'Take it off the list', icon: 'trash', danger: !pad, busy: forget.isPending, off: far, onPress: () => forget.mutate(t, { onSuccess: () => { if (router.canGoBack()) router.back(); else router.replace('/library'); } }) });
  }
  // On a tablet the trailer always stands before the tick and before Withdraw, and after what belongs to the large button
  if (film && pad) small.splice(small.findIndex((x) => x.key === 'start' || x.key === 'open') + 1, 0, { key: 'trailer', label: 'Trailer', say: 'Play the trailer, from YouTube', icon: 'film', ref: tube?.from, onPress: () => { pressed.press(); if (tube) tube.open(); else out(`https://www.youtube.com/watch?v=${encodeURIComponent(film.key)}`); } });
  const /* When its files changed meanwhile, the question comes again and says so */ stays = away.error instanceof ApiProblem && away.error.code === 'changed' ? undefined : problem(away.error);
  return { main, part: part(p), left: starts(p, series).left, small, menu: [often.filter(is), rare.filter(is)].filter((l) => l.length), why: far && !here && me.role !== 'viewer' ? `Asking has to wait until this ${pad ? 'tablet' : 'phone'} reaches movo.` : '', wrong: stays ? `Not everything was removed. ${stays}` : mark.wrong ?? (forget.error ? reason(forget.error, "movo couldn't take it off the list. Try again.") : can.wrong), waits: can.waits && !can.lost && !here, again: can.lost ? () => void can.again() : null, trying: can.trying };
}
