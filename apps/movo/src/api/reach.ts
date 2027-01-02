import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { anew, ask, begin, causeOf, missed, TIMES, type Cause, type Lost, type Net } from './lost';
import { onNet } from './net';
import type { Sign } from './signs';

/* Whether movo can be reached, and the search for it when it can't. lost.ts says when to ask and what may be said, client.ts asks, and the screens in src/lost show it.
   Only the address that somebody typed is ever asked. */

/** gone: nothing has answered for five seconds. Most breaks are over before that, and then nobody hears about them. */
export type Reach = 'here' | 'gone';
export interface Way { reach: Reach; /** null: movo answered last */ lost: Lost | null; net: Net; /** Where it is said that it answers again. When that was */ back: number | null }

let way: Way = { reach: 'here', lost: null, net: 'unknown', back: null };
let timer: ReturnType<typeof setTimeout> | undefined, turn = 0, asking = 0, failed = false, awake = true;
/** When movo answered last, and since when the device is awake on the network it has now */
let answered = 0, fresh = 0;
/** When plan() is to ring, and so much later than that it only is when the app stood still */
let due = 0;
const STILL = 1500;
/**
 * From when on a question counts that got no answer. What went out before movo answered last, or before the device slept or changed its network, says nothing about now: then the five seconds begin now.
 * One that is older than a try may take, and nobody was looking for movo, stood still together with the app.
 */
const fair = (since: number) => (awake && since > answered && since >= fresh && Date.now() - since < TIMES.EACH + STILL ? since : Date.now());
const ears = new Set<() => void>();
const set = (next: Partial<Way>) => { way = { ...way, ...next }; ears.forEach((f) => f()); };

/** What client.ts brings along, so that this file needs neither the address nor the sign-in. */
export interface Asks {
  /** Asks who is here, by the short way, and tells what came of it. null: it is movo, and it is ready */
  who: () => Promise<{ sign: Sign; says?: string } | null>;
  /** Drops the question that is on its way: the network is another one, and it went out over the old one */
  drop: () => Promise<void>;
  /** movo is back. all: long enough gone that everything may be old. Otherwise only what failed is asked again */
  back: (all: boolean) => void;
  /** The address only works at home or through a VPN */
  near: () => boolean;
  /** An iPhone or an iPad */
  apple: boolean;
  /** The network may be another one. Whoever answers now has to prove again that it is this movo, before it gets a sign-in. ask: at once, because nothing else asks right now */
  doubt?: (ask: boolean) => void;
}
let asks: Asks | null = null;

export const wayNow = () => way;
export const listen = (f: () => void) => { ears.add(f); return () => { ears.delete(f); }; };
export const useWay = () => useSyncExternalStore(listen, wayNow);
export const useReach = () => useSyncExternalStore(listen, () => way.reach);
export const cause = (w: Way = way): Cause => causeOf(w.lost?.sign ?? null, w.net, asks?.near() ?? false, asks?.apple ?? false);

/** An app that slept finds its timers overdue, and the first of them ring before the system says that it is awake. Nobody was told yet, so the time it slept doesn't count. */
function slept() {
  const now = Date.now(), { lost, reach } = way, late = due > 0 && now - due > STILL;
  due = 0;
  if (!late) return;
  fresh = now;
  if (lost && reach === 'here') set({ lost: { ...lost, from: Math.max(lost.from, now - TIMES.SAY) } });
}
/** Waits for the next thing to do: to ask, or to say that movo is gone. */
function plan() {
  clearTimeout(timer); slept();
  const { lost, reach } = way, now = Date.now();
  if (!lost) return;
  // Over another network, or after sleep, movo gets its five seconds anew
  const says = Math.max(lost.from, fresh) + TIMES.WHY;
  if (reach === 'here' && now >= says) set({ reach: 'gone' });
  const at = [lost.next, way.reach === 'here' ? says : null].filter((n) => n !== null);
  if (!at.length) return;
  due = Math.max(now, Math.min(...at));
  timer = setTimeout(() => { if (way.lost?.next != null && Date.now() >= way.lost.next) void go(false); else plan(); }, due - now);
}

/** One question. true: movo answered. */
async function go(pressed: boolean): Promise<boolean> {
  if (!asks) return false;
  const mine = ++turn;
  slept();
  if (way.lost) set({ lost: ask(way.lost, Date.now(), pressed) });
  plan();
  asking = mine;
  const no = await asks.who();
  if (asking === mine) asking = 0;
  // Another question has taken its place, for another home or over another network
  if (mine !== turn) return !no;
  if (!no) { here(); return true; }
  miss(no.sign, no.says);
  return false;
}
function miss(sign: Sign, says?: string, since = Date.now()) {
  slept();
  const now = Date.now(), lost = way.lost ?? begin(since);
  failed = true; asks?.doubt?.(false);
  set({ lost: missed(lost, now, sign, causeOf(sign, way.net, asks?.near() ?? false, asks?.apple ?? false), says) });
  plan();
}

/** movo has answered something. */
export function here() {
  answered = Date.now();
  if (!way.lost && !failed) return;
  const all = way.reach === 'gone', some = failed;
  // The round is over with this answer. Whatever fails from here on begins a new one
  turn++; asking = 0; failed = false; due = 0; clearTimeout(timer);
  if (way.lost) set({ lost: null, reach: 'here', back: all ? Date.now() : null });
  if (all || some) asks?.back(all);
}
/** A question got no answer. since: when it went out. */
export function noAnswer(sign: Sign, since: number) { if (way.lost || asking) failed = true; else miss(sign, undefined, fair(since)); }
/** A question takes long. Is movo still there at all? That one goes on meanwhile and keeps all of its time. */
export function slow(since: number) {
  if (way.lost) return;
  // client.ts says so after two seconds. When it's much later, the device stood still in between
  set({ lost: begin(Math.max(fair(since), Date.now() - TIMES.SOON)) }); void go(false);
}
/** Somebody waits for this home to open. spoken: they have just chosen it. */
export function lookFor(spoken = false) { if (way.lost) return; set({ lost: begin(Date.now(), spoken), back: null }); void go(false); }
/** Asks once more whether movo answers. true: it does, and every screen asks again by itself. */
export const knock = () => go(true);
/** Somebody didn't want to wait and looks at what was here. So they know that movo is away, and the pages may say it at once and not only after five seconds. */
export function knownGone() { if (way.lost && way.reach === 'here') { set({ reach: 'gone' }); plan(); } }
/** Another home, or another person: nothing that was said about the last one is true here. */
export function forgetWay() { turn++; asking = 0; failed = false; answered = fresh = due = 0; clearTimeout(timer); if (way.lost || way.back || way.reach === 'gone') set({ lost: null, reach: 'here', back: null }); }

/** The way may be open again, so it doesn't wait for its next turn. */
async function again() {
  if (!way.lost || !asks) return;
  const mine = ++turn;
  set({ lost: anew(way.lost, Date.now()) });
  await asks.drop();
  if (mine === turn) void go(false);
}

/** Once, from client.ts. In the background it goes on: a film in the small window waits for movo too, and an iPhone stops everything else by itself. */
export function begins(with_: Asks) {
  const before = asks;
  asks = with_;
  const ends = [onNet((net) => {
    const was = way.net;
    if (was !== 'unknown') with_.doubt?.(!way.lost);
    if (net !== was && was !== 'unknown') fresh = Date.now();
    if (net !== was) set({ net });
    if (net === 'none' && was !== 'none') { if (!way.lost) { if (was !== 'unknown') void go(false); } else plan(); return; }
    if (way.lost && was !== 'unknown') void again(); else if (net !== was && was !== 'unknown') void go(false);
  })];
  const app = AppState.addEventListener('change', (s) => {
    if (s === 'active' && !awake) { awake = true; fresh = Date.now(); with_.doubt?.(!way.lost); /* Nobody was told yet, so the time it slept doesn't count */ if (way.lost && way.reach === 'here') set({ lost: begin(fresh) }); if (way.lost) void again(); else void go(false); } else if (s === 'background') awake = false;
  });
  ends.push(() => app.remove());
  return () => { ends.forEach((f) => f()); asks = before; };
}
