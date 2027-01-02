import { createContext, useEffect, useRef, type RefObject } from 'react';
import { DeviceEventEmitter, Dimensions, Platform, useTVEventHandler } from 'react-native';
import { Couch } from '../../../modules/couch';
import { waits as liftWaits } from '../../../modules/lift';
import { Edge } from './edge';
import { Slide, type Told, type Way } from './slide';

/* requestTVFocus is there on every view of a TV at run time, and missing in the types. */
/** What had the focus last on a page, and where the page would begin. The player gives it back when it closes. */
export const last: { view: unknown; begin: unknown; /** What the play key starts there */ play: (() => void) | null; /** When somebody last pressed a key */ pressed: number; /** When that was an arrow, or a finger that swiped. OK leads nowhere by itself: in the menu it counts as soon as it goes down, and it comes up again when the next page is there already */ went: number; /** When the focus last moved */ moved: number; /** Leans what has the focus, as if something had pushed it */ kick: ((x: number, y: number) => void) | null; /** Moves the page a little, when there is only something to read that way */ further: ((down: number) => boolean) | null } = { view: null, begin: null, play: null, pressed: 0, went: 0, moved: 0, kick: null, further: null };
/** The menu at the side (Side.tsx). open: it has the focus. way: an arrow led nowhere, and the menu answers it: it opens, or closes. slides: the same for a finger, which still goes on, and lets: it has stopped (keep.ts). turns: Left belongs to the page right now, so it doesn't open: at the top of Home there is a title before this one, or one is on its way (lead.tsx). */
export const menu: { open: boolean; way: ((x: number, y: number) => boolean) | null; slides: ((x: number, y: number) => void) | null; lets: (() => void) | null; turns: (() => boolean) | null } = { open: false, way: null, slides: null, lets: null, turns: null };
const WAYS: Record<string, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
/** What the app itself gave the focus to: that isn't a way somebody went. */
let gave: { view: unknown; at: number } | null = null, held: ReturnType<typeof setInterval> | undefined;
const edge = new Edge(Platform.OS === 'android');
const waits = new Map<() => void, number>();
/** Something is chosen, so the page it is on is on the glass. A new page may have been drawn before that, and then what looks for other views on it finds none. Hears the next three, because the first ones can still be on the page before. */
export const soonChosen = (f: () => void) => { waits.set(f, 3); return () => { waits.delete(f); }; };
const tell = () => { for (const [f, n] of [...waits]) { if (n > 1) waits.set(f, n - 1); else waits.delete(f); f(); } };
/** Something has the focus now. first: it had it from the start. */
export function moved(view: unknown, first: boolean) { tell(); last.moved = Date.now(); const given = first || (gave?.view === view && last.moved - gave!.at < 400); edge.moves(last.moved, given); gave = null; if (!given) heard(); }
/** An arrow, however it was pressed: "left", "longUp", "swipeDown" */
export const isArrow = (key: string) => /(left|right|up|down)$/i.test(key);
/** Who wants to know of every press, and at once: the focus moves when a key goes down, OK tells it when it goes down, and any other key when it is let go. */
const keys = new Set<() => void>();
export const onKey = (f: () => void) => { keys.add(f); return () => void keys.delete(f); };
/** When somebody last did anything at all */
let did = Date.now();
export const lastHeard = () => did;
export function heard() { did = Date.now(); keys.forEach((f) => f()); }
/**
 * Nothing further that way: what has the focus leans there and comes back, so a press is never without an answer. Asked with every key that is let go (edge.ts).
 */
export function atEdge(key: string) {
  if (Couch) return;
  const way = WAYS[key], nowhere = edge.key(Date.now());
  if (!way) return;
  // Everything in the menu stands under each other, so nobody has to wait for word of the focus there
  if (menu.open && way[0]) { menu.way?.(...way); return; }
  setTimeout(() => { if (nowhere() && !(way[1] && last.further?.(way[1])) && !menu.way?.(...way)) last.kick?.(...way); }, 90);
}
/** Left or Right counts as held now. An Apple TV said when it went down that nothing lies further that way, and here it does the same as one press too. */
export function heldAtEdge(key: string) { const x = key === 'longLeft' ? -1 : key === 'longRight' ? 1 : 0; if (!Couch && x && edge.holds() && !menu.way?.(x, 0)) last.kick?.(x, 0); }
/** A key went down (Android TV). */
export const goesDown = () => edge.down();
/** An arrow is being held. What it meets on its way isn't something somebody pressed for: held from the first button it stops at the last one, and doesn't turn to the next title too. */
let long = false;
/** An Apple TV says so itself, as soon as the key goes down. */
export function nowhere(x: number, y: number) { last.pressed = last.went = Date.now(); heard(); menu.lets?.(); if (!(y && last.further?.(y)) && !long && !menu.way?.(x, y)) last.kick?.(x, y); }
/**
 * A finger slides on the glass of the remote, on a page that has the menu (Side.tsx, modules/couch/ios/Finger.swift). Arrows.swift says nothing about that, because one slide can end at the edge many times: here it counts once (slide.ts).
 * The TV's own swipes are only quick ones, and it tells of none while this listens. So everybody who waits for them hears of these instead, once for every slide.
 */
const finger = new Slide();
let looks: ReturnType<typeof setTimeout> | undefined, opened = false;
/** The longest a slide that closed the menu can keep the focus from the page. And so long a flick still runs on after the finger was lifted. */
const MOST = 600, RUNS = 350;
/** The menu opens or closes under the finger, and that goes on. The TV would take the focus along with it. After it opened only what lies over the place one is in is shut, as long as it is the same slide. After it closed the page has the focus when the finger goes no further. */
const does = (way: Way) => {
  const since = Date.now(), was = menu.open;
  finger.heads(way, since);
  menu.slides?.(...WAYS[way]!);
  clearTimeout(looks);
  if (!was) { opened = menu.open && finger.same(); if (!opened) looks = setTimeout(() => menu.lets?.(), RUNS); return; }
  const look = () => { if (Date.now() - since > MOST || !finger.goesOn(Date.now())) menu.lets?.(); else looks = setTimeout(look, 40); };
  look();
};
export interface Pan { /** Where it is on its way */ state: 'Began' | 'Changed' | 'Ended' | 'Cancelled'; /** In points of the screen, from where it came down */ x: number; y: number; /** How often the focus has moved so far */ n: number }
export interface Says { /** nowhere: nothing lies further that way. swipe: it was a quick one */ says: 'nowhere' | 'swipe'; way: Way; n: number }
/** Where it is. */
export function slides(e: Pan) {
  const { width, height } = Dimensions.get('window'), p = { x: e.x / width, y: e.y / height }, at = Date.now();
  if (e.state === 'Began') { opened = false; clearTimeout(looks); menu.lets?.(); finger.begins(at, e.n, last.moved); return; }
  const lifted = e.state === 'Ended' || e.state === 'Cancelled', told = lifted ? finger.ends(p, at, e.n) : finger.moves(p, at, e.n);
  if (opened && !finger.same()) { opened = false; if (lifted) looks = setTimeout(() => menu.lets?.(), RUNS); else menu.lets?.(); } else if (lifted) menu.lets?.();
  tells(told);
}
/** What the TV says about it. */
export const fingerSays = (e: Says) => tells(e.says === 'swipe' ? finger.swipes(e.way) : finger.nowhere(e.way, Date.now(), e.n));
function tells(told: Told) {
  const inside = menu.open, /* Asked before the page hears of it: a slide that brings the first title doesn't open the menu as well */ theirs = !!menu.turns?.();
  if (told.swipe) DeviceEventEmitter.emit('onHWKeyEvent', { eventType: `swipe${told.swipe[0]!.toUpperCase()}${told.swipe.slice(1)}` });
  // In the menu there is nothing to the side, so it goes at once
  if (inside) { if (told.on === 'right') does('right'); return; }
  if (told.nowhere && !(theirs && told.nowhere === 'left')) does(told.nowhere);
}
/** Up or Down is held: where there is only something to read, the page goes on until its end, or until the key is let go. */
export function holding(key: string, begins: boolean) {
  const down = key === 'longDown' ? 1 : key === 'longUp' ? -1 : 0;
  if (key.startsWith('long')) long = begins;
  if (!down) return;
  clearInterval(held);
  if (begins) held = setInterval(() => { if (last.moved < Date.now() - 500 && !last.further?.(down)) clearInterval(held); }, 300);
}
/** Up and Down for something that is only read: 1 is down. An Apple TV says it as soon as the key goes down. While the key is held it goes on, and it stops when the key is let go. A finger that swipes counts once. */
export function useReading(does: (way: 1 | -1) => void, on = true) {
  const now = useRef(does), again = useRef<ReturnType<typeof setInterval>>(undefined);
  now.current = does;
  useEffect(() => {
    if (!on) return;
    const s = Couch?.addListener('onNowhere', (e) => { if (e.y) now.current(e.y > 0 ? 1 : -1); });
    return () => { s?.remove(); clearInterval(again.current); };
  }, [on]);
  useTVEventHandler((e) => {
    if (!on) return;
    const [, long, swipe, down] = /^(long)?(swipe)?(down|up)$/i.exec(e.eventType) ?? [], way = down?.toLowerCase() === 'down' ? 1 : -1, ends = e.eventKeyAction === 1;
    if (!down) return;
    if (long) { clearInterval(again.current); if (!ends) again.current = setInterval(() => now.current(way), 300); } else if (swipe || (!Couch && (Platform.OS === 'ios' || ends))) now.current(way);
  });
}
/**
 * Left and Right stay in this line, and at its end what has the focus leans there. An Apple TV looks only straight to the side. An Android TV takes anything that lies further that way, also a cover of another row or a tab.
 */
export const LINE = Platform.OS === 'android' ? { trapFocusLeft: true, trapFocusRight: true, collapsable: false } : {};
/** The same for a line that begins as far left as everything else, or that stands beside another column: only its right end is one */
export const END = Platform.OS === 'android' ? { trapFocusRight: true, collapsable: false } : {};
/** Down stops at the lowest thing in this, for a column that ends before the one beside it */
export const FLOOR = Platform.OS === 'android' ? { trapFocusDown: true, collapsable: false } : {};
/** Views that left the page since, like the card of a film that was watched to the end. They can't get the focus back. */
export const gone = new WeakSet<object>();
/** Inside the player, not on a page behind it. */
export const OverFilm = createContext(false);
/** For a bare Pressable: with TalkBack a press arrives only as this action, because the framework drops the click of a screen reader on a TV. Lift says it itself. */
export const byReader = (does: () => void) => (Platform.OS === 'android' ? { accessibilityActions: [{ name: 'activate' as const }], onAccessibilityAction: does } : {});
/** This one has the focus again, but it doesn't show it before then: first the page is seen, then where one is on it. A press doesn't wait for that. */
let later: { view: unknown; at: number } | null = null;
export const showsLater = (view: unknown, ms: number) => { later = { view, at: Date.now() + ms }; liftWaits?.(ms); };
/** An Apple TV lifts pictures by itself. Whether that can wait too, or is up at once (modules/lift) */
export const LIFT_WAITS = !!liftWaits;
/** So long it still has to wait. 0: it shows it at once, like everything somebody went to. */
export const waitsFor = (view: unknown) => { const l = later; later = null; return l?.view === view ? Math.max(0, l!.at - Date.now()) : 0; };
export const focusOn = (view: unknown) => { gave = { view, at: Date.now() }; (view as { requestTVFocus?: () => void } | null)?.requestTVFocus?.(); };

/** The first place of something that comes over the page. The mark `hasTVPreferredFocus` would do it too, but it takes the focus back whenever the view is laid out again. Twice, because the view may not be on the glass yet. */
export function useFirst(first: boolean | undefined, view: RefObject<unknown>) {
  useEffect(() => {
    if (!first) return;
    const all = [30, 220].map((ms) => setTimeout(() => focusOn(view.current), ms));
    return () => all.forEach(clearTimeout);
  }, [first]);
}
