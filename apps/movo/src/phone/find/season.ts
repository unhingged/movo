/* What a large screen says about a season and its episodes, after prototype/title/pad.js. The tablet and the TV draw it, each in its own way, so nothing is decided twice. */
import { runs, usePerson } from '@/api/client';
import { useMyNews } from '@/api/mine';
import { failed, useFollow, useFollowing, useTitleAsk } from '@/api/requests';
import type { EpisodeView, PlayTitle, SeasonView, TitleView } from '@/api/types';
import { gb, many, say, type IconName } from '@/look';
import { mins, on } from '@/phone/requests/words';
import { absent } from './actions';
import { count, held, real } from './answer';
import { seasonHas, seasonTitle, type cardOf } from './tells';
import { date } from './words';

type Card = ReturnType<typeof cardOf>;
const span = (eps: EpisodeView[] | undefined) => { const y = [...new Set(eps?.map((e) => e.airs?.slice(0, 4)).filter(Boolean))]; return y.length > 1 ? `${y[0]} to ${y.at(-1)}` : y[0]; };

/** "All here", "2 missing", "Asked for". lack: "2 without Hungarian", from useMute. */
export const seasonIs = (t: TitleView, s: SeasonView, lack: string) => { const says = seasonHas(s, lack); return says === 'On its way' && t.request?.state === 'asked' ? 'Asked for' : says; };
/** "All here, 9 episodes, 2022". Where something is missing it says that first. */
export function seasonSays(t: TitleView, s: SeasonView, lack: string, eps: EpisodeView[]) { const is = seasonIs(t, s, lack); return [is, / of /.test(is) ? '' : many(eps.length, 'episode'), span(eps)].filter(Boolean).join(', '); }

/** A whole season as watched, or not. done: it is. said: what stands there afterwards. Null: nothing of it is here. */
export function markOf(p: PlayTitle | undefined, season: number) {
  const mine = p?.episodes.filter((e) => e.here && e.season === season) ?? [], done = mine.length > 0 && mine.every((e) => e.watched), called = season ? `Season ${season}` : 'The specials', is = season ? 'is' : 'are';
  return mine.length ? { done, label: done ? `${called} ${is} watched` : `Mark ${called.toLowerCase()} as watched`, said: done ? `${called} ${is}n't marked any more` : `${called} ${is} marked as watched` } : null;
}

/** Nothing of it is here, and it could be. */
export const isAway = (t: TitleView, s: SeasonView) => !(count(s, 'here') || t.seasons.length < 2 || count(s, 'soon') === s.marks.length || !s.number);
/** A season that isn't here says so where its episodes would be, and that is where it can be asked for. steps: the five frames of its request belong to it. to: its request, or the seasons to ask for. */
export interface Away { head: string; text: string; steps: boolean; act: { label: string; icon?: 'plus'; to: { request: string } | { ask: number[] } } | null }
export function useAway(t: TitleView, s: SeasonView, eps: EpisodeView[] | undefined): Away | null {
  const me = usePerson(), admin = runs(me), ask = useTitleAsk(t.id, true).data, r = t.request, n = seasonTitle(s.number), all = eps?.length ?? s.marks.length;
  if (!isAway(t, s)) return null;
  if (count(s, 'onTheWay')) return { head: r ? say(r).text : 'On its way', text: `${n}, ${many(all, 'episode')}.`, steps: !!r, act: r && (admin || r.by.some((p) => p.id === me.id)) ? { label: admin ? 'Open the request' : "See how it's going", to: { request: r.id } } : null };
  // What movo looked up is for all that isn't here. It is only true for this one when nothing else is missing
  const no = ask ? absent(ask) : [], f = !r && no.length === 1 && no[0] === s.number && ask?.forecast?.offer ? ask.forecast : null;
  return { head: `${n} isn't here`, text: `${[many(all, 'episode'), span(eps)].filter(Boolean).join(', ')}.${f ? ` It would take ${gb(f.size)}${f.minutes != null ? ` and be ready in ${mins(f.minutes)}` : ''}.` : ''}`, steps: false, act: !r && ask?.mayAsk && no.includes(s.number) ? { label: `${admin ? 'Get' : 'Ask for'} season ${s.number}`, icon: 'plus', to: { ask: [s.number] } } : null };
}

/** The word on the picture of an episode: that it is on its way, missing, or new. */
export function tagOf(e: EpisodeView, t: TitleView, x: Card): { tone: 'need' | 'run' | 'fail' | 'ready'; icon?: IconName; text: string } | null {
  const r = t.request;
  if (e.mark === 'onTheWay') return { tone: (x.tone ?? 'run') as 'run', icon: (r ? say(r).icon : 'download') as IconName, text: r?.state === 'downloading' && !r.stuck ? `${Math.round(r.percent)}%` : r?.state === 'asked' ? 'Asked' : r?.stuck ? 'Delayed' : 'On its way' };
  return x.gap ? { tone: 'need', icon: 'warn', text: 'Missing' } : x.fresh ? { tone: 'ready', text: 'New' } : null;
}
/** The line under its name. One that isn't here says how long it is: that it isn't here is said once, over the row, or by the word on its picture. dated: with the day it came out. */
export function underOf(e: EpisodeView, x: Card, dated?: boolean) {
  const long = e.minutes ? `${e.minutes} min` : '', day = [e.airs && date(e.airs), long].filter(Boolean).join(', ');
  return e.mark === 'onTheWay' || (dated && e.mark !== 'soon' && !x.left) ? day : e.mark === 'missing' || e.mark === 'none' ? long : x.how;
}

/** New episodes of a series that goes on: what can be switched, and one sentence about what comes next. */
export interface Going { rows: { key: 'get' | 'tell'; label: string; on: boolean; turn: () => void }[]; foot: string; /** Where somebody hears of it */ where: string }
export function useGoing(t: TitleView | undefined): Going | null {
  const id = t?.id ?? '', f = useFollow(id), m = useMyNews().data, change = useFollowing(id), phone = m?.phoneOn && (m.own ? m.ntfy : m.phones) && m.choices.some((c) => c.topic === 'ready' && c.phone);
  if (!t || !f?.running || t.kind !== 'series' || !t.running || !held(t) || !real(t).some((s) => s.marks.includes('here'))) return null;
  const foot = failed(change.error) ?? (f.next ? `Next: episode ${f.next.number}${f.nextName ? `, "${f.nextName}"` : ''}${f.nextAirs ? `, ${on(f.nextAirs)}` : ''}.${!f.mayGet && f.get ? ' movo gets it automatically.' : ''}` : 'More is announced, but there is no date yet.');
  return { foot, where: phone ? 'on your phone' : 'in movo', rows: [...(f.mayGet ? [{ key: 'get' as const, label: 'Get new episodes automatically', on: f.get, turn: () => change.mutate({ get: !f.get }) }] : []), { key: 'tell', label: 'Tell me when a new one is here', on: f.tell, turn: () => change.mutate({ tell: !f.tell }) }] };
}
