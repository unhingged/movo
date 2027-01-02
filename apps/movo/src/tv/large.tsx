/* Going through a row as large cards. A press on a cover makes the covers of the row grow into cards as wide as the screen almost: first only their pictures, and a moment later the words. Left and right go through the row, a press or Down opens the card to the whole screen, and that is the page of the title (title.tsx). Back goes the same way, a step at a time, to the cover of the title one is at by then.
   It lies over the page it came from, and not on a page of its own: so the row is still there behind it. Sizes and times: stage/large.ts. */
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { NavigationContext, NavigationProvider, NavigationRouteContext } from 'expo-router/react-navigation';
import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, startTransition, type ComponentRef, type ReactNode } from 'react';
import { findNodeHandle, StyleSheet, TVFocusGuideView, useTVEventHandler, View } from 'react-native';
import Animated, { useDerivedValue, Easing, makeMutable, runOnJS, runOnUI, useAnimatedReaction, useAnimatedStyle, useEvent, useSharedValue, withDelay, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { art } from '@/api/client';
import { Front } from '@/api/front';
import { Looks } from '@/api/requests';
import { cardOf } from '@/api/titles';
import { hue, useCalm } from '@/look';
import { useBack } from './back';
import { AtRight } from './stage/Room';
import { Host, InHost, places, type Among, type Opened, type Place } from './stage/among';
import { focusOn, lastHeard } from './stage/focus';
import { PLACE, wideOf } from './stage/Art';
import { frame, InRoom, RoomState, useFrame } from './stage/keep';
import { around, between, CALM, calmly, CARD, nearest, OPENS, opensAt, pictureOf, settles, SLIDE, softly, TIME, windowOf, wordsCalmly, type Rect } from './stage/large';
import { FADES, FILM, MELTS, PAGE } from './stage/move';
import { useReader } from './stage/previews';
import { Dark, Mirror, TailLine } from './stage/Long';
import { C, pt, ROUND } from './stage/pt';
import { COVER } from './stage/sizes';
import { opens, pageKnown, pageReady, shotReadyFor } from './stage/ready';
import { Moving, Piece, useLets, Whole } from './stage/silent';
import { Spot } from './stage/Spot';
import { Behind, type Pictured } from './stage/Star';
import { UpLine } from './stage/UpLine';
import { Begins } from './stage/waits';
import { usePlaying } from './play/now';
import { Way } from './stage/Way';
import { ALL, TitlePage } from './title';

/** One of the measured points on this screen. */
const u = (n: number) => pt(n / 2);
const ON = Object.fromEntries(Object.entries(CARD).map(([k, v]) => [k, k === 'dark' ? v : u(v)])) as unknown as typeof CARD;
/** The corners of a cover, and from one card to the next */
const SMALL = pt(ROUND.cover), STEP = ON.wide - 2 * ON.side + ON.gap, EDGE = u(1);
/** Slow at both ends: from the card to the page and back */
const EVEN = Easing.bezier(0.42, 0, 0.58, 1);

/** Around every page of the Stack: what is opened from one of its rows lies over it, and belongs to it. */
export function Around({ children }: { children: ReactNode }) {
  const host = useMemo(() => new Host(), []), navigation = useContext(NavigationContext), route = useContext(NavigationRouteContext), { under } = host;
  useLayoutEffect(() => places.put({ host, navigation, route }), [host, navigation, route]);
  useEffect(() => () => { if (!host.leaves) places.drop(host); else { const stop = host.hear(() => { if (host.leaves) return; stop(); places.drop(host); }); } }, [host]);
  // A title lies over it, or a film
  const covered = !!useSyncExternalStore(host.hear, () => host.all).length, plays = !!usePlaying();
  return <Front on={!covered && !plays}><InHost value={host}><Animated.View collapsable={false} style={[{ flex: 1 }, useAnimatedStyle(() => ({ opacity: under.value }))]}>{children}</Animated.View></InHost></Front>;
}
/** Beside the Stack, and under the menu, the sheets and the film: what lies over its pages. Why not in them: places in stage/among.ts. */
export function Layers() {
  return useSyncExternalStore(places.hear, () => places.all).map((p, i) => <Layer key={(p.route as { key?: string } | undefined)?.key ?? i} {...p} />);
}
function Layer({ host, navigation, route }: Place) {
  const all = useSyncExternalStore(host.hear, () => host.all), leaves = useSyncExternalStore(host.hear, () => host.leaves), nav = navigation as { isFocused: () => boolean; addListener: (on: string, does: (e: { data?: { closing?: boolean } }) => void) => () => void } | undefined;
  /** Its page is in front, or on its way there. The TV says that when the way begins, and the navigation only when it is over */
  const [front, setFront] = useState(true), here = front && !leaves, plays = !!usePlaying(), seen = useSharedValue(1), empty = host.empty;
  useEffect(() => { const all = [nav?.addListener('transitionStart', (e) => setFront(!e.data?.closing)), nav?.addListener('focus', () => setFront(true)), nav?.addListener('blur', () => setFront(false))]; return () => all.forEach((stop) => stop?.()); }, [nav]);
  useEffect(() => { seen.value = withTiming(here ? 1 : 0, { duration: PAGE, reduceMotion: FADES }, (ok) => { 'worklet'; if (ok && leaves) runOnJS(empty)(); }); }, [here, leaves]);
  // Unseen it also has to be away: what it covers, the focus never finds
  const goes = useAnimatedStyle(() => ({ opacity: seen.value, transform: [{ translateX: seen.value ? 0 : ON.wide * 2 }] }));
  if (!all.length) return null;
  return <NavigationProvider navigation={nav as never} route={route as never}><Front on={here && !plays}><InHost value={host}><Animated.View pointerEvents={here ? 'box-none' : 'none'} accessibilityElementsHidden={!here} importantForAccessibility={here ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, goes]}>{all.map((o, i) => <Large key={o.key} of={o} host={host} top={i === all.length - 1} here={here} />)}</Animated.View></InHost></Front></NavigationProvider>;
}

/** On an open page nothing is made for so long after a press */
const RESTS = 600;

interface Moves { /** 0 the row, TIME.opens the card: evenly, in ms. For what fades */ open: SharedValue<number>; /** 0 a cover, 1 a card: for what grows */ grown: SharedValue<number>; /** Which card is in the middle */ at: SharedValue<number>; /** 0 a card, 1 the whole page */ full: SharedValue<number>; /** Which card it goes to. The words of that one come, and of every other one they go */ mid: SharedValue<number>; /** When its words may come */ due: SharedValue<number>; /** Runs while a card slides */ clock: SharedValue<number>; /** 0 one can go to the side, 1 a page is open, 2 it goes back into the row */ held: SharedValue<number>; /** The focus was heard on the thread of the screen */ heard: SharedValue<number>; /** So long after a press the words come */ waits: number; /** How much of the moving piece one sees */ film: SharedValue<number>; /** Only with less motion: the card that was in the middle, and how far the new one has come (calmly in large.ts) */ was: SharedValue<number>; turn: SharedValue<number>; calm: boolean }

/** The page in a card. said: whether its words stand on the card. That runs on the clock of the screen, so nothing is drawn for it while a card moves. far: how far it is scrolled, as Room says it */
interface Page { state: RoomState; said: SharedValue<number>; far: SharedValue<number>; /** It is drawn */ ready: SharedValue<number> }
/** What the parts of a card call. They stay the same, so no card is drawn again because of them */
interface Calls { go: (to: number) => void; widen: (from?: number) => void; /** Something in a page has the focus */ inside: (k: number) => void; edge: (k: number, way: number) => void; rests: (k: number) => void; spoke: (k: number) => void; quietly: (k: number) => void; home: () => void; hands: (k: number, /** Nobody is on the way */ rests?: boolean) => void; more: () => void }

/** Nothing moves any more after so long, if nobody presses again. */
function stands(k: number, ms: number, m: Moves, rests: (k: number) => void) { 'worklet'; m.clock.value = 0; m.clock.value = withTiming(1, { duration: ms, easing: Easing.linear, reduceMotion: FADES }, (ok) => { if (ok) runOnJS(rests)(k); }); }
/** To this card. It runs on the thread of the screen, as soon as the focus is there: whatever is drawn at that moment, a press never waits for it. */
function slide(k: number, m: Moves, rests: (k: number) => void) {
  'worklet';
  if (k === m.mid.value || m.held.value) return;
  m.due.value = Date.now() + m.waits; m.mid.value = k;
  if (m.film.value) m.film.value = withTiming(0, { duration: FILM.gone, easing: MELTS, reduceMotion: FADES });
  if (m.calm) { m.was.value = m.at.value; m.turn.value = 0; m.at.value = k; m.turn.value = withTiming(2, { duration: 2 * CALM.fades, easing: Easing.linear, reduceMotion: FADES }); } else m.at.value = withSpring(k, SLIDE);
  stands(k, m.calm ? 2 * CALM.fades : TIME.slid, m, rests);
}

/* Nothing is made while a card slides, or it would stand still on its way. So a press only gives the values of the screen a new goal. The pages of both neighbours are there before anybody presses, as small as they can be: words and buttons, and the first row under them. What follows further down is made when somebody opens a page, once it fills the screen. What isn't there yet when somebody presses quickly comes when the card stands, and only for the one they end up on. */
function Large({ of: o, host, top, here }: { of: Opened; host: Host; /** Nothing lies over it */ top: boolean; /** Its page is in front */ here: boolean }) {
  const { among } = o, [ids, setIds] = useState(o.ids), calm = useCalm(), n = ids.length;
  const open = useSharedValue(0), grown = useSharedValue(0), at = useSharedValue(o.at), mid = useSharedValue(o.at), full = useSharedValue(0), before = useSharedValue(o.at), turn = useSharedValue(2), clock = useSharedValue(0), due = useSharedValue(0), held = useSharedValue(0), heard = useSharedValue(0), film = useSharedValue(0), reads = useReader(), moves = useMemo<Moves>(() => ({ open, grown, at, full, mid, due, clock, held, heard, film, was: before, turn, calm, waits: calm || reads ? CALM.words : TIME.words }), [calm, reads]), long = calm ? CALM.fades : TIME.opens;
  const [i, setI] = useState(o.at), [shown, setShown] = useState(() => around(o.at, n)), /** How much of which page is there (title.tsx) */ [parts, setParts] = useState<Readonly<Record<string, number>>>({}), [wide, setWide] = useState(false), /** Whose words stand there */ [spoken, setSpoken] = useState(-1), /** The titles somebody has opened to the page. Only for those the indexers may be asked */ [looks, setLooks] = useState<ReadonlySet<string>>(new Set<string>());
  /** Where the covers are while the cards grow out of them or go back into them. Null: they are cards */
  const [covers, setCovers] = useState<Map<number, Rect> | null>(() => (calm ? null : rects(o, o.at, o.ids))), [shuts, setShuts] = useState(false);
  /** spoken: whose words are there. way: where somebody goes. work: what gets ready in between, and a press ends that. builds: some of it is being drawn. parts, shown: what stands on the screen */
  const now = useRef({ i: o.at, wide: false, shuts: false, big: false, /** Its page fills the screen, and the focus is in it */ full: false, inside: false, /** When the piece of the one in the middle begins */ film: new Begins(Date.now()), spoken: -1, way: 1, work: 0, /** So many steps somebody is down the open page */ deep: 0, /** Somebody has gone to the side since these cards are open */ moved: false, builds: false, parts: {} as Readonly<Record<string, number>>, shown: [] as number[] }).current, stage = useMemo(() => new RoomState(true), []), hold = useRef(new Map<number, ComponentRef<typeof View>>()).current, pages = useRef(new Map<string, Page>()).current;
  const pageOf = useCallback((id: string) => { let p = pages.get(id); if (!p) { p = { state: new RoomState(true), said: makeMutable(0), far: makeMutable(0), ready: makeMutable(0) }; p.state.held = true; pages.set(id, p); } return p; }, []), mine = () => pageOf(ids[now.i]!);
  useEffect(() => { now.shown = shown; }, [shown]);
  const does = useRef({} as Calls).current, calls = useMemo<Calls>(() => ({ go: (k) => does.go(k), widen: (k) => does.widen(k), inside: (k) => does.inside(k), edge: (k, way) => does.edge(k, way), rests: (k) => does.rests(k), spoke: (k) => does.spoke(k), quietly: (k) => does.quietly(k), home: () => does.home(), hands: (k, rests) => does.hands(k, rests), more: () => does.more() }), []);

  // ---------- From the row and back into it ----------
  const [within, setWithin] = useState(false), /** Only once the page stands: while it opens, nothing is drawn for this */ lets = () => { if (now.wide && now.full && now.inside) setWithin(true); };
  const opened = () => { if (!now.shuts) setCovers(null); }, gone = () => { among.seen.value = 1; host.shut(o.key); }, /** Once this one fills the screen: the page under all of them goes, what is still missing of this one is made, and the indexers may be asked. Not while it grows, or it would stand still on its way */ alone = () => { if (!now.wide) return; now.full = true; lets(); host.under.value = 0; void complete(now.i, ++now.work); };
  useLayoutEffect(() => {
    opens(o.id);
    open.value = withTiming(TIME.opens, { duration: long, easing: Easing.linear, reduceMotion: FADES }, (ok) => { 'worklet'; if (ok) runOnJS(opened)(); });
    due.value = Date.now() + (calm || reads ? CALM.words : TIME.first);
    stands(o.at, calm ? CALM.fades : TIME.grown, moves, calls.rests);
    grown.value = withSpring(1, OPENS);
    if (!calm) among.seen.value = withDelay(TIME.covers, withTiming(0.02, { duration: TIME.covers }));
    focusOn(hold.get(o.at));
  }, []);
  const shut = () => {
    now.shuts = true; now.work++; held.value = 2; host.under.value = 1;
    mine().said.value = withTiming(0, { duration: 100 });
    // It may have left the row while the cards were open: then the one that stood nearest
    const near = nearest(ids, now.i, among.ids), there = near < 0 ? -1 : among.ids.indexOf(ids[near]!), room = o.room;
    // The row has to be drawn where it stands now, before the cards go into it
    const into = (v: unknown) => {
      setCovers(!calm && v && near === now.i ? rects(o, now.i, ids) : new Map()); setShuts(true);
      if (room) { room.covered = false; if (v) { room.back = v; focusOn(v); } frame.enter(room); }
    };
    if (there >= 0) requestAnimationFrame(() => among.line.bring(there, room, (v) => requestAnimationFrame(() => into(v)))); else into(null);
  };
  /** There is nothing to grow out of or to go back into, or nothing may move: then all of it fades */
  const fades = calm || (shuts && !covers?.size), veil = useAnimatedStyle(() => ({ opacity: fades ? open.value / TIME.opens : 1 }));
  useLayoutEffect(() => { if (!shuts) return; const even = { easing: Easing.linear, reduceMotion: FADES }, over = () => { 'worklet'; runOnJS(gone)(); };
    // The covers have to be there again while the cards are still large, so the first part goes quicker
    open.value = fades ? withTiming(0, { ...even, duration: CALM.fades }, over) : withSequence(withTiming(TIME.poster[0], { ...even, duration: TIME.shuts / 2 }), withTiming(0, { ...even, duration: TIME.shuts / 2 }, over));
    grown.value = withSpring(0, OPENS);
    // The covers are back under the cards before those go, or the row would be empty for a moment
    among.seen.value = fades ? 1 : withDelay(TIME.shuts - 2 * TIME.covers, withTiming(1, { duration: TIME.covers })); }, [shuts]);

  // ---------- Through the row ----------
  does.go = (to) => {
    now.inside = false;
    // Who presses OK and to the side right after it has opened this one
    if (now.shuts || now.wide || now.big) { if (to !== now.i) { mid.value = now.i; at.value = withSpring(now.i, SLIDE); if (now.big) focusOn(hold.get(now.i)); } return; }
    if (to === now.i || to < 0 || to >= n) return;
    now.way = to > now.i ? 1 : -1; now.i = to; now.moved = true; now.film.comes(Date.now()); now.spoken = -1; now.work++;
    // Where the thread of the screen doesn't hear of the focus, it is told
    const { rests } = calls; runOnUI(() => { 'worklet'; if (!moves.heard.value) slide(to, moves, rests); })();
    // What was being drawn for the time in between isn't needed any more
    if (now.builds) { now.builds = false; setParts(() => now.parts); }
    // Only who presses very quickly comes to where no picture is yet. What they left stays a little longer: taking it away costs as much as making it
    if (around(to, n).some((k) => !now.shown.includes(k))) requestAnimationFrame(() => { if (now.i === to && !now.shuts) setShown((was) => around(to, n, was, 7)); });
    does.hands(to);
  };
  type Parts = Readonly<Record<string, number>>;
  const part = (k: number, much: number) => { const id = ids[k]; if (id) setParts((was) => ((was[id] ?? 0) >= much ? was : { ...was, [id]: much })); }, /** Piece by piece, so that a press comes in between */ slowly = (to: (was: Parts) => Parts) => { now.builds = true; startTransition(() => setParts(to)); };
  useEffect(() => { now.parts = parts; now.builds = false; }, [parts]);
  does.rests = (k) => { if (now.i !== k || now.shuts) return; pageReady(ids[k]!); if (now.parts[ids[k]!]) startTransition(() => setShown((was) => around(k, n, was, 7, 3))); else if (now.moved) part(k, 1); /* After quick presses nothing of it is there yet: then its words and buttons alone, at once, and everything else after them (quietly) */ else { part(k, 2); setShown((was) => around(k, n, was, 7, 3)); } };
  does.spoke = (k) => { if (now.i !== k || now.shuts) return; now.spoken = k; setSpoken(k); setI(k); setAnew((x) => x + 1); void does.quietly(k); };
  /** Whether the next piece can be made: nobody has pressed anything else, the one before is there, and nothing scrolls */
  const free = (work: number) => new Promise<boolean>((yes) => { let far = NaN; const look = () => { const at = mine().state.far; if (work !== now.work) yes(false); else if (now.builds || at !== far || Date.now() - lastHeard() < (now.wide ? RESTS : 350)) { far = at; setTimeout(look, 50); } else yes(true); }; setTimeout(look, 40); });
  const more = (k: number, much: number) => { const id = ids[k]!; if ((now.parts[id] ?? 0) < much) slowly((was) => ({ ...was, [id]: Math.max(was[id] ?? 0, much) })); };
  /** The rest of a page, row by row */
  const wholly = async (k: number, work: number) => { for (let much = 3; much <= ALL; much++) { if ((now.parts[ids[k]!] ?? 0) >= much) continue; if (!(await free(work))) return false; more(k, much); } return true; };
  /** The page is open. Whoever goes down it at once isn't held up: all of this waits until they stay somewhere */
  const complete = async (k: number, work: number) => { if (!(await free(work))) return; startTransition(() => setLooks((was) => new Set(was).add(ids[k]!))); await wholly(k, work); };
  /** Somebody goes down before all of it is there. The row after the next step is made in time for that, at the beginning of this one: a little later the TV itself draws what comes into view, and both together would be seen. And if it isn't in time, the press waits for it (does.more) */
  const ahead = (way: number) => {
    now.deep = Math.max(0, now.deep + way);
    const k = now.i, much = Math.min(ALL, cardOf(ids[k]!)?.kind === 'series' ? Math.max(3, now.deep + 2) : now.deep + 2);
    if (way > 0 && (now.parts[ids[k]!] ?? 0) < much) setTimeout(() => { if (now.wide && now.i === k) more(k, much); }, 90);
  };
  does.more = () => { if (now.wide) more(now.i, Math.min(ALL, (now.parts[ids[now.i]!] ?? 0) + 1)); };
  // While somebody reads the words of this one, the next ones get ready: one thing at a time, and the next press ends it. Never with look, that is for an open page
  does.quietly = async (k) => {
    if (now.shuts || now.wide || now.i !== k) return;
    const work = ++now.work, near = [k + now.way, k - now.way].filter((x) => ids[x]), keep = new Set([k, ...near].map((x) => ids[x]!));
    const all = around(k, n, [], 0, 3);
    startTransition(() => setShown(all)); does.hands(k, true); for (const x of all) shotReadyFor(ids[x]!);
    // A long list goes on: more of it is asked for before its end, and what came since then is taken over. What was there stays as it was
    if (k > n - 7) among.more?.();
    if (among.ids.length > n && ids.every((id, x) => id === among.ids[x])) setIds(among.ids);
    // First what comes under the first row of this one: who goes down it at once needs that
    for (const much of [2, 3]) { if ((now.parts[ids[k]!] ?? 0) >= much) continue; if (!(await free(work))) return; more(k, much); }
    for (const x of near) { await pageKnown(ids[x]!); if (!(await free(work))) return; more(x, 1); }
    for (const x of near) { if (!(await free(work))) return; more(x, 2); }
    // The rest of this one, so that nothing has to be made any more when somebody goes down it
    if (!(await wholly(k, work))) return;
    if ((await free(work)) && Object.keys(now.parts).some((id) => !keep.has(id))) slowly((was) => Object.fromEntries(Object.entries(was).filter(([id]) => keep.has(id))));
  };
  does.edge = (k, way) => { if (!calm && ((way < 0 && k === 0) || (way > 0 && k === n - 1))) at.value = withSequence(withTiming(k + way * 0.014, { duration: 90 }), withSpring(k, { ...SLIDE, stiffness: 180, damping: 27 })); };

  // ---------- A moving piece of it ----------
  const clear = useLets(), away = useFrame((f) => f.away), /** On an open page as on one that was opened directly: at its top */ may = here && top && !shuts && !(wide && away) && clear;
  /** in: which card has the player. of: the piece it holds, none while it fades away. on: it is to play. runs: one can see it */
  const [reel, setReel] = useState<{ in: string; of: string | null; on: boolean; runs: boolean } | null>(null), [anew, setAnew] = useState(0), /** The piece fills the screen, without words */ [big, setBig] = useState(false);
  const ends = (ms: number) => { film.value = withTiming(0, { duration: ms, easing: MELTS, reduceMotion: FADES }); setReel((r) => (r?.of ? { ...r, of: null, on: false, runs: false } : r)); };
  // It is asked for while somebody looks at the picture, and never holds anything up: with the next press it goes, and the picture is still under it. The player itself is put away only when the next card stands
  useEffect(() => {
    const id = ids[i]!;
    if (!may || spoken !== i || now.i !== i || !cardOf(id, (t) => !!(t as { glimpse?: boolean }).glimpse)) return;
    const wait = now.film.next(Date.now()), still = () => now.i === i;
    if (!wait) return;
    const all = [
      setTimeout(() => { if (still()) setReel({ in: id, of: id, on: false, runs: false }); }, wait.loads),
      setTimeout(() => { if (still()) setReel((r) => (r?.of === id ? { ...r, on: true } : r)); }, wait.plays),
      setTimeout(() => setReel((r) => (r?.of === id && !r.runs ? { ...r, of: null, on: false } : r)), wait.gives),
    ];
    return () => { all.forEach(clearTimeout); if (now.big) lower(); ends(FILM.gone); };
  }, [may, spoken, i, anew]);
  // Whoever goes down the page has the picture behind it
  useEffect(() => { if (wide && away) ends(100); }, [wide, away]);
  const comes = () => { if (now.i !== i || !reel?.of) return; film.value = withTiming(1, { duration: FILM.comes, easing: MELTS, reduceMotion: FADES }); setReel((r) => r && { ...r, runs: true }); }, over = () => { now.film.ended(); if (now.big) lower(); ends(FILM.ends); }, /** From the card to the page and back: one that runs goes on, and one that doesn't yet waits from here */ turns = () => { if (reel?.runs) return; now.film.turns(Date.now()); setAnew((x) => x + 1); };
  /** On an open page only what stands on it goes, and comes back */
  const bigger = () => { now.big = true; setBig(true); if (!now.wide) { held.value = 1; full.value = withTiming(1, { duration: TIME.page, easing: EVEN, reduceMotion: FADES }); } mine().said.value = withTiming(0, { duration: TIME.goes, reduceMotion: FADES }); };
  const lower = () => { now.big = false; setBig(false); if (!now.wide) { held.value = 0; full.value = withTiming(0, { duration: TIME.back, easing: EVEN, reduceMotion: FADES }); } mine().said.value = withTiming(1, { duration: TIME.comes, reduceMotion: FADES }); };

  // ---------- To the page and back to the card ----------
  /** from: the card something in it was chosen on. One that is on its way out isn't meant */
  const widen = (from = now.i) => {
    if (now.wide || now.shuts) return;
    if (from !== now.i) { focusOn(hold.get(now.i)); return; }
    const k = now.i, id = ids[k]!, p = mine(), ready = !!now.parts[id];
    now.wide = true; now.full = false; now.deep = 0; now.big = false; setBig(false); now.work++; now.spoken = k; held.value = 1; due.value = 0; p.state.held = false;
    if (ready && p.state.first) focusOn(p.state.first);
    full.value = withTiming(1, { duration: calm ? CALM.page : TIME.page, easing: EVEN, reduceMotion: FADES }, (ok) => { 'worklet'; if (ok) runOnJS(alone)(); });
    if (ready) p.said.value = withTiming(1, { duration: 120, reduceMotion: FADES });
    opens(id);
    setI(k); setSpoken(k); setWide(true); part(k, 2); turns();
  };
  const mineIs = !!parts[ids[i]!];
  useEffect(() => { if (wide && mineIs) frame.enter(pageOf(ids[i]!).state); }, [wide, i, mineIs]);
  const narrow = () => { const { quietly } = calls, k = now.i; now.wide = false; now.full = false; setWithin(false); now.work++; held.value = 0; turns(); if (host.all.length < 2) host.under.value = 1; mine().state.held = true; full.value = withTiming(0, { duration: calm ? CALM.page : TIME.back, easing: EVEN, reduceMotion: FADES }, (ok) => { 'worklet'; if (ok) runOnJS(quietly)(k); }); setWide(false); };
  const was = useRef(wide);
  useEffect(() => { if (was.current && !wide && !now.shuts) { frame.enter(stage); focusOn(hold.get(now.i)); } was.current = wide; }, [wide]);
  // Whoever comes back from a page over this one is where they were
  useFocusEffect(useCallback(() => { if (host.top() === o && !now.shuts) frame.enter(now.wide ? mine().state : stage); }, [ids]));
  useBack(!shuts && top && !host.leaves, () => { if (now.shuts) return; if (now.big) { lower(); return; } if (now.wide && mine().state.away) { focusOn(mine().state.first); return; } if (now.wide) narrow(); else shut(); });
  // Down before there are words to go down to
  useTVEventHandler((e) => {
    if (e.eventKeyAction === 1 && now.wide && here && host.top() === o && (e.eventType === 'down' || e.eventType === 'up')) ahead(e.eventType === 'down' ? 1 : -1);
    if (host.top() !== o || !here || now.shuts) return;
    if ((e.eventType === 'up' || e.eventType === 'swipeUp') && reel?.runs && now.i === i && !now.big && !(now.wide && (mine().state.away || frame.taken()))) bigger();
    if (now.wide) return;
    if (e.eventType === 'down' && e.eventKeyAction === 1) { if (now.big) lower(); else if (!(now.spoken === now.i && mine().state.first)) widen(); }
  });
  useEffect(() => { o.shows = () => ({ id: ids[now.i]!, wide: now.wide, widen: () => calls.widen() }); }, [o, ids]);
  does.widen = widen; does.inside = (k) => { now.inside = k === now.i; widen(k); lets(); }; does.home = () => { host.clear(); router.dismissTo('/'); };

  const ground = useAnimatedStyle(() => ({ opacity: settles(grown.value) }));
  const runs = useMemo(() => ({ film, runs: !!reel?.runs }), [reel?.runs]);
  const live = !wide && !shuts, frames = useAnimatedStyle(() => ({ opacity: 1 - full.value })), all = covers ? [...new Set([...covers.keys(), ...shown])].sort((a, b) => a - b) : shown;
  return (
    <TVFocusGuideView trapFocusUp={!shuts} trapFocusDown={!shuts} trapFocusLeft={!shuts} trapFocusRight={!shuts} pointerEvents={shuts ? 'none' : 'auto'} accessibilityViewIsModal style={StyleSheet.absoluteFill}><Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, veil]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: C.ground }, !fades && ground]} />
      {all.map((k) => <Window key={ids[k]} id={ids[k]!} n={k} moves={moves} page={pageOf(ids[k]!)} from={covers?.get(k)} cut={o.among.cut} near={shown.includes(k)} part={parts[ids[k]!] ?? 0} looks={looks.has(ids[k]!)} calls={calls} runs={reel?.in === ids[k] ? runs : null} film={reel?.in === ids[k] ? <Piece of={reel!.of} on={reel!.on} whole={big} film={film} far={pageOf(ids[k]!).far} onComes={comes} onEnds={over} /> : null} />)}
      {/* With less motion the strips around the card fade, and the window doesn't open */}
      {calm && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderColor: C.ground, borderLeftWidth: ON.side, borderRightWidth: ON.side, borderTopWidth: ON.top, zIndex: 1 }, frames]} />}
      <UpLine on={!!reel?.runs && !big && !shuts} film={film} page={full} />
      <InRoom value={stage}><Hands ids={ids} total={Math.max(n, among.total ?? 0)} begins={o.at} moves={moves} hold={hold} live={live} within={within} only={big ? i : null} pageOf={pageOf} parts={parts} spoken={spoken} does={does} calls={calls} /></InRoom>
      <Whole on={big && wide} room={mine().state} back={false} onLeave={lower} />
    </Animated.View></TVFocusGuideView>
  );
}

/** What has the focus on a card, and right under it the way to its large button, whatever stands over that. With the button the page opens. All of it goes with the cards, so it is drawn again only when somebody comes near the end of it. */
const Hands = memo(function Hands({ ids, total, begins, moves, hold, live, within, only, pageOf, parts, does, calls }: { ids: string[]; total: number; begins: number; moves: Moves; hold: Map<number, ComponentRef<typeof View>>; live: boolean; /** The focus is in an open page. Up from its buttons would find the card behind it: on an Apple TV only what can't be seen isn't found, pointerEvents don't count */ within: boolean; /** It fills the screen, and nothing beside it can be chosen */ only: number | null; pageOf: (id: string) => Page; parts: Readonly<Record<string, number>>; spoken: number; does: Calls; calls: Calls }) {
  const [at, setAt] = useState(begins), [reach, setReach] = useState(2), [, again] = useState(0), begun = useRef(false), drawn = useRef(at), { mid } = moves, goes = useAnimatedStyle(() => ({ transform: [{ translateX: -mid.value * STEP }] }));
  drawn.current = at;
  // Few at first, so the card opens at once. Then six at each side: whoever presses quickly finds the next one, and nothing is made for it on the way
  does.hands = (k, rests) => { if (rests) startTransition(() => { setReach(6); setAt(k); }); else if (Math.abs(k - drawn.current) > 4) requestAnimationFrame(() => setAt(k)); };
  // The first button of a page is known only after the page was drawn
  useEffect(() => { begun.current = true; again((x) => x + 1); }, [parts]);
  return (
    <Animated.View pointerEvents={live ? 'box-none' : 'none'} style={[{ position: 'absolute', left: 0, top: 0, width: ON.wide + ids.length * STEP, height: ON.top + ON.hold + pt(6), zIndex: 3 }, goes]}>
      {/* The player of a moving piece would take the focus: a TV finds it like a button. So nothing leads out of here but down to the large button */}
      <TVFocusGuideView trapFocusLeft trapFocusRight trapFocusUp trapFocusDown={only !== null} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {around(at, ids.length, [], 0, reach).map((k) => (
        <Hand key={ids[k]} k={k} name={`${cardOf(ids[k]!)?.name ?? ''}, ${k + 1} of ${total}`} first={!begun.current && k === begins} live={live} away={within || (only !== null && only !== k)} moves={moves} hold={hold} calls={calls} />
      ))}
      {around(at, ids.length, [], 0, reach).map((k) => (parts[ids[k]!] ? <Way key={`way ${ids[k]}`} to={live && only === null ? pageOf(ids[k]!).state.first : null} style={{ position: 'absolute', left: ON.side + k * STEP, width: ON.wide - 2 * ON.side, top: ON.top + ON.hold + pt(1), height: pt(5) }} /> : null))}
      </TVFocusGuideView>
    </Animated.View>
  );
});

const Hand = memo(function Hand({ k, name, first, live, away, moves, hold, calls }: { k: number; name: string; first: boolean; live: boolean; /** A piece fills the screen and this isn't it, or its page is open: what can't be seen, the focus doesn't find */ away: boolean; moves: Moves; hold: Map<number, ComponentRef<typeof View>>; calls: Calls }) {
  const { rests } = calls, own = useRef<ComponentRef<typeof View>>(null), hears = useEvent(() => { 'worklet'; moves.heard.value = 1; slide(k, moves, rests); }, ['onFocus'], true) as unknown as { workletEventHandler: { registerForEvents: (tag: number) => void; unregisterFromEvents: (tag: number) => void } };
  useEffect(() => { const v = own.current, tag = findNodeHandle(v), { workletEventHandler: all } = hears; if (!v || !tag) return; hold.set(k, v); all.registerForEvents(tag); return () => { hold.delete(k); all.unregisterFromEvents(tag); }; }, []);
  return (
    <Spot ref={(v) => { own.current = v; if (v) hold.set(k, v); }} look="own" round={0} first={first} hidden={!live || away} label={name} hint="Opens its page" onFocus={() => calls.go(k)} onPress={() => calls.widen()} onEdge={(way) => calls.edge(k, way)}
      style={{ position: 'absolute', left: ON.side + k * STEP, top: ON.top, width: ON.wide - 2 * ON.side, height: ON.hold, opacity: away ? 0 : 1 }}>{null}</Spot>
  );
});

/** The page in a card. On its own, or the window would draw all of it again with every small thing that changes around it, and the way back into the row would wait for that. */
const Inside = memo(function Inside({ id, n, state, far, part, looks, calls }: { id: string; n: number; state: RoomState; far: SharedValue<number>; part: number; looks: boolean; calls: Calls }) {
  return <Looks value={looks}><View collapsable={false} onFocus={() => calls.inside(n)} style={{ flex: 1 }}><TitlePage id={id} card={{ state, far, part, more: calls.more }} onHome={calls.home} /></View></Looks>;
});

/** The covers that can be seen, each where it is, and the neighbours also when they can't. */
function rects({ among }: Opened, at: number, ids: string[]): Map<number, Rect> {
  const all = new Map<number, Rect>(), place = new Map(among.ids.map((id, i) => [id, i])), mid = place.get(ids[at]!), here = mid === undefined ? null : among.line.rect(mid);
  if (mid === undefined || !here) return all;
  for (let k = Math.max(0, at - 7); k <= Math.min(ids.length - 1, at + 7); k++) {
    const i = place.get(ids[k]!), one = i === undefined || (k !== at && among.line.beside?.(mid, i) === false) ? null : among.line.rect(i), next = Math.abs(k - at) === 1;
    if (one ? !next && (one.x + one.w < 0 || one.x > ON.wide) : !next) continue;
    // A neighbour from another line comes from outside the screen
    const r = one ?? { ...here, x: k < at ? -here.w * 1.2 : ON.wide + here.w * 0.2 };
    // The chosen one is larger and maybe longer, around the same middle (stage/Cover.tsx)
    const own = k === at ? among.own.get(ids[k]!) : undefined;
    if (own) { const w = r.w * own.grow, h = (w * (COVER.high + own.more)) / COVER.wide; all.set(k, { x: r.x - (w - r.w) / 2, y: r.y - (h - r.h) / 2, w, h, tail: own.line?.() }); continue; }
    // Or larger by 40 on its longer side (stage/Lift.tsx)
    const more = k === at ? (among.cut?.more ?? u(40)) / Math.max(r.w, r.h) : 0;
    all.set(k, { x: r.x - (r.w * more) / 2, y: r.y - (r.h * more) / 2, w: r.w * (1 + more), h: r.h * (1 + more) });
  }
  return all;
}

const NONE: Rect = { x: 0, y: 0, w: 0, h: 0 };
/** How far this one is from the middle. With less motion nothing is ever on its way. */
const offOf = (calm: boolean, n: number, at: number, was: number, turn: number) => { 'worklet'; return calm ? calmly(n, at, was, turn).off : n - at; };
/** How far its window is open. With less motion the window of the page is there at once, and what lies around the card goes. */
const fullOf = (calm: boolean, full: number, off: number) => { 'worklet'; return calm ? (full > 0 && off === 0 ? 1 : 0) : full; };
/** One card: a window over the picture of its title. Only the window moves and changes its size. */
const Window = memo(function Window({ id, n, moves: { open, grown, at, full, was, turn, calm, mid, due, held }, page: { state, said, far, ready }, from, cut, near, part, looks, calls, runs, film }: { id: string; n: number; moves: Moves; /** The cover it grows out of */ from?: Rect; /** That isn't a cover but a part of the wide picture */ cut?: Among['cut']; /** It is in the middle or beside it, so it has its picture */ near: boolean; page: Page; /** How much of its page is there */ part: number; /** Somebody has opened it */ looks: boolean; calls: Calls; /** A moving piece of it, over its picture */ film?: ReactNode; runs: { film: SharedValue<number>; runs: boolean } | null }) {
  const known = useMemo<Pictured>(() => cardOf(id) ?? { id, name: '', hasPoster: true, hasBackdrop: true }, [id]), out = !!from, a = from ?? NONE, small = cut?.round ?? SMALL;
  const drawn = part > 0, { spoke } = calls;
  useEffect(() => { ready.value = drawn ? 1 : 0; }, [drawn]);
  // Its words come when it is in the middle, when they are there, and when it is time
  useAnimatedReaction(() => (mid.value === n ? (ready.value ? 2 : 1) : 0), (is, had) => {
    if (is === had) return;
    if (is === 2 && held.value < 2) said.value = withDelay(Math.max(0, due.value - Date.now()), withTiming(1, { duration: TIME.comes, reduceMotion: FADES }, (ok) => { 'worklet'; if (ok) runOnJS(spoke)(n); }), FADES);
    else if (!is && had) said.value = withTiming(0, { duration: TIME.goes, reduceMotion: FADES });
  });
  // Every style names the values it follows itself. Read in a function that it calls, Reanimated doesn't see them, and the window stays where it was made
  const place = useAnimatedStyle(() => { const o = offOf(calm, n, at.value, was.value, turn.value), w = windowOf(o, fullOf(calm, full.value, o), ON), x = out ? between(a, w, settles(grown.value)) : w; return { transform: [{ translateX: x.x }, { translateY: x.y }] }; });
  const size = useAnimatedStyle(() => { const f = fullOf(calm, full.value, offOf(calm, n, at.value, was.value, turn.value)), w = windowOf(0, f, ON), g = settles(grown.value), x = out ? between(a, w, g) : w; return { width: x.w, height: x.h, borderRadius: out ? small + (ON.round - small) * g : ON.round * (1 - f) }; });
  const still = useAnimatedStyle(() => { const o = offOf(calm, n, at.value, was.value, turn.value), f = fullOf(calm, full.value, o), w = windowOf(o, f, ON), x = out ? between(a, w, settles(grown.value)) : w; return { transform: [{ translateX: pictureOf(o, f, ON) - x.x }, { translateY: -x.y }] }; });
  const dark = useAnimatedStyle(() => ({ opacity: ON.dark * Math.min(1, Math.abs(offOf(calm, n, at.value, was.value, turn.value))) * (calm ? 1 : opensAt(open.value - TIME.dims)) }));
  const edge = useAnimatedStyle(() => { const f = fullOf(calm, full.value, offOf(calm, n, at.value, was.value, turn.value)); return { opacity: settles(grown.value) * (1 - f), borderRadius: ON.round * (1 - f) }; });
  // The words lie in the window as they do on the page, only further in
  const words = useAnimatedStyle(() => { const c = wordsCalmly(full.value, ON); if (calm) return { opacity: said.value * c.seen, transform: [{ translateX: c.x }, { translateY: c.y }] }; const f = fullOf(calm, full.value, offOf(calm, n, at.value, was.value, turn.value)); return { opacity: said.value, transform: [{ translateX: (ON.words - ON.side) * (1 - f) }, { translateY: -ON.top * (1 - f) }] }; });
  // What stands at the right of a page goes the other way: on a card it is as far from the edge as the words at the left
  const right = useDerivedValue(() => -2 * ON.words * (calm ? (full.value < 0.5 ? 1 : 0) : 1 - fullOf(calm, full.value, offOf(calm, n, at.value, was.value, turn.value))));
  const comes = useAnimatedStyle(() => { const c = calmly(n, at.value, was.value, turn.value), rest = 1 - full.value, o = open.value; if (!calm) return { opacity: out ? Math.min(1, o / TIME.covers) : 1, zIndex: 0 }; return { opacity: c.seen * (c.off === 0 ? 1 : rest), zIndex: c.off === 0 ? 0 : 2 }; });
  return (
    <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, top: 0 }, place, comes]}>
      <Animated.View pointerEvents="box-none" style={[{ overflow: 'hidden', backgroundColor: `hsl(${hue(id, 31, 7)},14%,12%)` }, size]}>
        {near && <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: ON.wide, height: ON.high }, still]}><Behind of={known} far={far} words={said} bare={!part} film={film} runs={runs?.film} right={right} /></Animated.View>}
        {part > 0 && <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: ON.wide, height: ON.high }, words]}><Moving value={runs}><AtRight value={right}><Inside id={id} n={n} state={state} far={far} part={part} looks={looks} calls={calls} /></AtRight></Moving></Animated.View>}
        {from && <Cover of={known} cut={cut} from={from} open={open} grown={grown} keeps={!near} />}
        {/* The thin light edge of a card. A page has none, and a cover brings its own */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderWidth: EDGE, borderColor: 'rgba(255,255,255,.1)' }, edge]} />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, dark]} />
      </Animated.View>
    </Animated.View>
  );
});
/** What stood on a picture goes so soon after the press, and is the last to come back. */
const WORDS_GO = [0, 180] as const;
/** The poster it was in the row. It fills the window, cut and never stretched, and the wide picture comes out of it. */
function Cover({ of: t, cut, from: a, open, grown, keeps }: { of: Pictured; cut?: Among['cut']; from: Rect; open: SharedValue<number>; grown: SharedValue<number>; keeps: boolean }) {
  const wide = !!cut && t.hasBackdrop, said = useAnimatedStyle(() => ({ opacity: 1 - softly(open.value, WORDS_GO) })), fits = useAnimatedStyle(() => { const x = between(a, windowOf(0, 0, ON), settles(grown.value)); return { opacity: keeps ? 1 : 1 - softly(open.value, TIME.poster), transform: [{ translateX: (x.w - a.w) / 2 }, { translateY: (x.h - a.h) / 2 }, { scale: Math.max(x.w / a.w, x.h / a.h) }] }; });
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: a.w, height: a.h, backgroundColor: wide || t.hasPoster ? PLACE : `hsl(${hue(t.id, 31, 7)},36%,24%)` }, fits]}>{(wide || t.hasPoster) && <Image accessible={false} source={art(wide ? wideOf(t.id) : `/art/${encodeURIComponent(t.id)}/poster`)} contentFit="cover" allowDownscaling={false} transition={0} style={a.tail === undefined ? StyleSheet.absoluteFill : { width: a.w, height: a.w * 1.5 }} />}{a.tail !== undefined && <View style={{ position: 'absolute', left: 0, top: 0, width: pt(COVER.wide), height: pt(COVER.high + COVER.more), transformOrigin: 'left top', transform: [{ scale: a.w / pt(COVER.wide) }] }}><Mirror id={t.id} bare={!t.hasPoster} /><Animated.View style={[StyleSheet.absoluteFill, said]}><Dark bare={!t.hasPoster} /><TailLine>{a.tail}</TailLine></Animated.View></View>}{cut && <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: cut.wide, height: (cut.wide * a.h) / a.w, transformOrigin: 'left top', transform: [{ scale: a.w / cut.wide }] }, said]}>{cut.words(t.id)}</Animated.View>}</Animated.View>;
}
