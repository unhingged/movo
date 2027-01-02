import { useFocusEffect } from 'expo-router';
import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Animated as Moving, Dimensions, Easing, Platform, StyleSheet, useTVEventHandler, View } from 'react-native';
import Animated, { makeMutable, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { runs, usePerson } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import type { TitleCard } from '@/api/types';
import { many, useCalm } from '@/look';
import { useActions } from '@/phone/find/actions';
import { signOf } from '@/phone/find/signs';
import { SmallSigns } from '@/phone/find/SmallSigns';
import { plays, verb } from '@/phone/find/watch';
import { here, kindOf, length } from '@/phone/find/words';
import { openPage, watch } from './go';
import { useBack } from './back';
import { usePlaying } from './play/now';
import { B } from './stage/B';
import { inkOn, lightUnder, onMeasured, PALEST } from './stage/bright';
import type { Featured } from './featured';
import { ClearHere, useGlass } from './stage/Clear';
import { last, lastHeard, LINE, menu, onKey } from './stage/focus';
import { Glimpse } from './stage/Glimpse';
import { FAINT, hush } from './stage/hush';
import { frame, InRoom, useFrame } from './stage/keep';
import { before, Leads } from './stage/leads';
import { soundGoes } from './stage/sound';
import { FADES, FILM, MELTS, SETTLE, SOFT, STEPS, STEPS_BACK, TURNS, WORDS } from './stage/move';
import { Name } from './stage/Name';
import { DIM, HIGH, pt } from './stage/pt';
import { SMALL } from './stage/signs';
import { Quiet, Said, Slab } from './stage/Quiet';
import { useAwake, usePreviews } from './stage/previews';
import { doable, pageReady, readiness, titleReady } from './stage/ready';
import { Clock } from './stage/rest';
import { Block, Far } from './stage/Room';
import { Sign, type SignName } from './stage/Sign';
import { KNOB, TITLE, TOP } from './stage/sizes';
import { GLIDE, Spot } from './stage/Spot';
import { around, nextOf, PATIENCE } from './stage/turn';
import { useStrong, W } from './stage/W';
import { Deeper, Dusk, DUSK, Night, Wall } from './stage/Wall';
import { Why } from './stage/Why';
import { openAsk, openRequest } from './ways';

/** So long somebody looks at a title before its film is loaded: whoever only goes by loads nothing */
const LOADS = 700;
/** The one that was seen last, so a page comes back with it */
export interface Seat { last: string }
const HOME: Seat = { last: '' };
let count = 0;

/** One title with everything it brings. They lie on each other: the one that comes is the last one, and what is under it stays whole until it is covered. */
interface Layer { key: number; id: string; of: Featured; /** From which side it comes. 0: it was there first */ way: number; /** How far its picture is there, how far its words are, and how far they are gone again */ on: SharedValue<number>; says: SharedValue<number>; gone: SharedValue<number> }
const layer = (of: Featured, way: number, on = 0): Layer => ({ key: ++count, id: of.id, of, way, on: makeMutable(on), says: makeMutable(on), gone: makeMutable(0) });
/** More than these don't lie on each other. Who presses faster gets the one they pressed for, and not each one between */
const DEEP = 6;
/** So long the first one is waited for before its words come without it */
const FIRST = 1200;
/** So long its picture takes to come */
export const FIRST_COMES = 600;

const BUTTON = TOP.buttons.high, OVER_THEM = TOP.buttons.over;

/** One title over the whole screen at the top of Home: from the library, and from what the world watches this week (featured.ts). It goes on by itself, also while the focus is in it, until somebody turns it by hand: with the arrow, or with Right on it, by key or by finger. Left from the first button brings the one before. Only on the first title it opens the menu, as from everything else at the left (leads.ts). */
export const Lead = memo(function Lead({ of: all, onShow, as = TOP, seat = HOME }: { /** How high it is, and how far everything goes on the way to the first row. The page of a genre has covers under it, and they are higher */ as?: Pick<typeof TOP, 'high' | 'goes'>; seat?: Seat; of: Featured[]; /** Which one is seen now, and how long it takes to come: its poster lights the page */ onShow: (id: string, over: number) => void }) {
  const calm = useCalm(), room = useContext(InRoom), /* Not under a large card that was opened from a row: nobody sees it then, but its piece would be heard */ away = useFrame((n) => n.away || (!!room && frame.room !== room)), busy = useFrame((n) => n.over.length > 0), watches = usePlaying() !== null, awake = useAwake(), previews = usePreviews(), [seen, setSeen] = useState(true), rests = away || busy || watches || !awake || !seen, [still, setStill] = useState(false), [, tick] = useState(0), again = useCallback(() => tick((n) => n + 1), []);
  const [layers, set] = useState<Layer[]>(() => { const t = all.find((x) => x.id === seat.last) ?? all[0]!; return [layer(t, 0, readiness(t) === 'yes' ? 1 : 0)]; }), top = layers.at(-1)!, i = Math.max(0, all.findIndex((x) => x.id === top.id)), t = all.find((x) => x.id === top.id) ?? top.of;
  // Where somebody wants to go. The dots say so at once, and the picture follows as soon as it is ready
  const wish = useRef<{ id: string; way: 1 | -1; hand: boolean } | null>(null), [ahead, setAhead] = useState<string | null>(null), turned = useRef(0), way = useRef<1 | -1>(1), dot = ahead ? all.findIndex((x) => x.id === ahead) : i, [early, setEarly] = useState(() => readiness(t) !== 'yes');
  useFocusEffect(useCallback(() => { setSeen(true); return () => setSeen(false); }, []));

  /** Where it is, or is going to be: two presses can come before the next drawing */
  const at = () => Math.max(0, all.findIndex((x) => x.id === (wish.current?.id ?? (used.current === layers ? seat.last : t.id))));
  /** The next one, or the one before. Going back it ends at the first one: false */
  const want = (step: 1 | -1, hand: boolean) => {
    const n = step > 0 ? nextOf(at(), 1, all.map(readiness)) : before(at(), all.map(readiness)), to = all[n];
    if (!to) { leads.ends(Date.now()); return; }
    if (hand) { setStill(true); setAhead(to.id); }
    wish.current = { id: to.id, way: step, hand }; way.current = step;
    // In the same step as the press, so nothing is drawn in between. A second press before the next drawing waits for that
    if (used.current === layers) again(); else turns();
  };
  // Is the wished one ready, and is there room for it?
  const used = useRef<Layer[]>(null), turns = () => {
    const w = wish.current, to = w && all.find((x) => x.id === w.id);
    if (!w) return;
    if (!to || to.id === t.id) { wish.current = null; setAhead(null); return; }
    if (!w.hand && rests) return;
    const is = readiness(to);
    if (is === 'never') { const n = all[w.way > 0 ? nextOf(all.indexOf(to), 1, all.map(readiness)) : before(all.indexOf(to), all.map(readiness))]; if (!n) { wish.current = null; setAhead(null); return; } wish.current = { ...w, id: n.id }; if (w.hand) setAhead(n.id); again(); return; }
    if (is === 'waits') { let here = true; const look = () => { if (here) again(); }, late = setTimeout(look, PATIENCE + 50); void titleReady(to).then(look, look); return () => { here = false; clearTimeout(late); }; }
    if (layers.length >= DEEP) return;
    wish.current = null; setAhead(null); seat.last = to.id; used.current = layers;
    turned.current = Date.now(); leads.turns(turned.current, calm ? TURNS.calm : WORDS.after + WORDS.comes);
    // The old words go in the moment of the press. The new picture takes a little longer until it can move
    layers.forEach((x) => { x.gone.value = withTiming(1, { duration: calm ? TURNS.calm : WORDS.goes, reduceMotion: FADES }); });
    if (!calm) acts.value = withTiming(FAINT, { duration: WORDS.goes, reduceMotion: FADES });
    set([...layers, layer(to, calm ? 0 : w.way)]);
    onShow(to.id, calm ? TURNS.calm : GLOWS);
  };
  useEffect(() => turns());
  // It begins with the picture that is drawn, not before
  const covered = (key: number) => set((l) => { const n = l.findIndex((x) => x.key === key); return n > 0 ? l.slice(n) : l; });
  useLayoutEffect(() => {
    if (layers.length < 2) return;
    const { key, on, says } = top;
    const there = (done?: boolean) => { 'worklet'; if (done) runOnJS(covered)(key); };
    on.value = calm ? withTiming(1, { duration: TURNS.calm, easing: SOFT, reduceMotion: FADES }, there) : withSpring(1, TURNS.slides, there);
    says.value = withDelay(calm ? 0 : WORDS.after, withTiming(1, { duration: calm ? TURNS.calm : WORDS.comes, easing: MELTS, reduceMotion: FADES }), FADES);
    // The buttons are the same ones for every title: they go with the old words and come with the new ones
    if (!calm) acts.value = withSequence(withTiming(FAINT, { duration: WORDS.goes, reduceMotion: FADES }), withDelay(WORDS.after - WORDS.goes, withTiming(1, { duration: WORDS.comes, easing: MELTS, reduceMotion: FADES }), FADES));
  }, [top.key]);
  // The very first one: its picture as soon as it is there, and its words with it, or after a moment without it
  useEffect(() => {
    const l = top;
    onShow(l.id, FIRST_COMES);
    if (l.on.value === 1) return;
    let here = true;
    const words = () => { if (!here || l.says.value !== 0) return; setEarly(false); l.says.value = withTiming(1, { duration: calm ? TURNS.calm : WORDS.comes, easing: MELTS, reduceMotion: FADES }); }, late = setTimeout(words, FIRST);
    void titleReady(t).then(() => { if (here) { seat.last = l.id; l.on.value = withTiming(1, { duration: calm ? TURNS.calm : FIRST_COMES, easing: SOFT, reduceMotion: FADES }); words(); } }, () => { if (here) { words(); want(1, false); } });
    return () => { here = false; clearTimeout(late); };
  }, []);
  // The next one, the one before and the one after next, but only when the one that is seen has everything
  useEffect(() => {
    let here = true;
    const near = around(i, all.length, way.current).map((n) => all[n]!), get = (x: Featured) => Promise.all([titleReady(x).catch(() => { /* It is passed over */ }), doable(x.id, here_(x))]);
    void titleReady(t).catch(() => { /* It has its own answer to that */ }).then(async () => { if (here) void pageReady(top.id); for (const x of near) { if (!here) return; await get(x); } });
    return () => { here = false; };
  }, [top.id, all.length]);

  // Left and Right go from button to button, with a key and with a finger, and where that leads nowhere the first and the last button turn. The focus stays on that button, so the next one turns too
  const begin = useRef<Held>(null), onward = useRef<Held>(null), leads = useRef(new Leads()).current, can = useRef({ want, at, on: false, all }); can.current = { want, at, on: !rests && all.length > 1, all };
  useEffect(() => {
    if (!seen) return;
    // Left from the first button is this page's while there is one before it, and until the first one is at rest
    const mine = () => { const c = can.current; return c.on && last.view === begin.current && (!!wish.current || leads.same(Date.now()) || before(c.at(), c.all.map(readiness)) >= 0); };
    menu.turns = mine;
    return () => { if (menu.turns === mine) menu.turns = null; };
  }, [seen]);
  useTVEventHandler((e) => {
    const now = Date.now(), c = can.current;
    if (e.eventType === 'pan') { const b = e.body as { state: string; x: number; y: number }, g = Dimensions.get('window'); if (b.state === 'Began') leads.down(now, last.view); else if (b.state === 'Changed') leads.goes(now, last.view, b.x / g.width, b.y / g.height); else leads.up(now); return; }
    const step = e.eventType === 'swipeRight' ? 1 : e.eventType === 'swipeLeft' ? -1 : 0;
    if (step && c.on && leads.swipes(now, (step > 0 ? onward : begin).current)) c.want(step, true);
  });

  // How long a title stays and when its film comes is said by the clock (rest.ts), and every press starts it anew. The bar in the dot is that clock
  const next = useRef(want); next.current = want;
  const time = useRef(new Moving.Value(0)).current, had = useRef(new Set<string>()).current, now = useRef({ film: false, hand: false, stays: false }), [asks, setAsks] = useState(false), [plays_, setPlays] = useState(false), [wants, setWants] = useState<string | null>(null), id = useRef(t.id); id.current = t.id;
  const acts = useSharedValue(1), film = useSharedValue(0), quiet = useSharedValue(0), sinks = useSharedValue(0);
  /** The film comes, or it goes: because it is over, or because somebody does something else */
  const melt = useCallback((how: keyof typeof FILM) => {
    const n = how === 'comes' ? 0 : 1, go = (v: SharedValue<number>, long: number, easing = MELTS) => { v.value = withTiming(1 - n, { duration: long, easing, reduceMotion: FADES }); };
    go(film, FILM[how]);
    if (STEPS_BACK) { go(quiet, STEPS.words[n]); go(sinks, STEPS.name[n], n ? SETTLE : MELTS); go(hush, STEPS.rest[n]); }
  }, [film, quiet, sinks]);
  const clock = useRef<Clock | null>(null);
  clock.current ??= new Clock({
    dot: (to, ms) => { if (ms) Moving.timing(time, { toValue: to, duration: ms, easing: Easing.linear, useNativeDriver: true, isInteraction: false }).start(); else { time.stopAnimation(); time.setValue(to); } },
    film: (on, over) => { if (!on) { melt(over ? 'ends' : 'gone'); if (!over) soundGoes(); } setAsks(on); if (!on) setPlays(false); },
    // While the menu at the side is open the film behind it goes on, but no other title comes. Then this one begins anew
    next: () => { if (frame.now.menu) starts(); else next.current(1, false); },
    had: () => { had.add(id.current); setWants(null); },
  }, lastHeard);
  const starts = useCallback(() => clock.current!.begin({ ...now.current, film: now.current.film && !had.has(id.current) }), [had]);
  const may = !calm && previews, films = may && all.some((x) => x.glimpse), filmed = may && !!t.glimpse;
  now.current = { film: filmed, hand: still, stays: calm || all.length < 2 };
  useEffect(() => { if (rests) clock.current!.halt(); else starts(); return () => clock.current!.halt(); }, [t.id, rests, still, calm, filmed, all.length]);
  // Every press begins the waiting anew. Who goes from one button to the next goes on seeing the film. Where everything steps back for it, a press takes it away before anything else happens
  useEffect(() => onKey(() => { const c = clock.current!; if ((c.at === 'stands' && rests) || (c.at === 'film' && !STEPS_BACK)) return; if (c.at === 'film') { had.add(id.current); setWants(null); } starts(); }), [rests, starts]);
  // It is loaded while somebody looks at the picture. Not for one that is only passed over
  useEffect(() => { setWants(null); if (rests || !filmed || had.has(t.id)) return; const wait = setTimeout(() => setWants(t.id), LOADS); return () => clearTimeout(wait); }, [t.id, rests, filmed]);
  useEffect(() => () => { hush.value = 0; }, []);
  // Then Back during the film only ends it
  useBack(plays_ && STEPS_BACK, () => { had.add(id.current); setWants(null); starts(); });
  const clear = useGlass();
  // On the way down to the rows the picture is the quickest, then the words with their buttons, then the dots, and all of it goes back the same way
  const far = useContext(Far), ON = useMemo(() => partsOf(as.goes), [as]), acting = useAnimatedStyle(() => ({ opacity: acts.value }));
  const lifts = useAnimatedStyle(() => ({ transform: [{ translateY: calm ? 0 : -Math.max(0, far?.value ?? 0) * ON.picture }] })), rises = useAnimatedStyle(() => ({ transform: [{ translateY: calm ? 0 : -Math.max(0, far?.value ?? 0) * ON.words }] })), climbs = useAnimatedStyle(() => ({ transform: [{ translateY: calm ? 0 : -Math.max(0, far?.value ?? 0) * ON.dots }] }));
  // What the buttons say changes while nobody sees them
  const [says, setSays] = useState(t.id), said = says === t.id ? t : all.find((x) => x.id === says) ?? t;
  useEffect(() => { if (says === t.id) return; const wait = setTimeout(() => setSays(t.id), calm ? 0 : WORDS.goes + 20); return () => clearTimeout(wait); }, [t.id, says]);
  // A press that was meant for the title before doesn't count
  const mine = (does: () => void) => () => { if (Date.now() - turned.current > 450) does(); };
  return (
    <Block top style={{ height: pt(as.high), marginHorizontal: pt(-40), paddingHorizontal: pt(40), paddingBottom: pt(TOP.below), justifyContent: 'flex-end', alignItems: 'flex-start' }}>
      {/* As high as the screen, and it ends with a hard edge: that comes up when the page is scrolled */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: pt(HIGH), overflow: 'hidden' }, lifts]}>
        {layers.map((l, n) => <Picture key={l.key} of={l} over={layers[n + 1]} moves={!l.of.glimpse} />)}
        {/* It stays there between two films, or the one that is stopped couldn't fade */}
        {films && <Glimpse of={wants} on={asks} seen={film} onComes={(long) => { clock.current!.comes(long); if (clock.current!.at === 'film') { setPlays(true); melt('comes'); } }} onEnds={() => clock.current!.ends()} />}
        <Night />
      </Animated.View>
      <Animated.View style={[{ alignSelf: 'stretch' }, rises]}>
        {early && <Quiet now style={{ position: 'absolute', left: 0, bottom: pt(BUTTON + OVER_THEM) }}><QuietWords /></Quiet>}
        {layers.map((l, n) => <Words key={l.key} of={l} t={l === top ? t : l.of} over={layers[n + 1]?.on} film={film} quiet={quiet} sinks={sinks} />)}
        <Animated.View style={acting}><Acts of={said} views={{ begin, next: onward }} turn={all.length > 1 ? (n) => want(n, true) : undefined} mine={mine} /></Animated.View>
      </Animated.View>
      {all.length > 1 && <Animated.View accessible accessibilityRole="text" accessibilityLabel={`${dot + 1} of ${all.length}`} pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: pt(TOP.dots.up), alignItems: 'center' }, climbs]}>
        {clear && <ClearHere bare round={TOP.dots.high / 2} seen ms={400} />}
        <View style={{ flexDirection: 'row', alignItems: 'center', height: pt(TOP.dots.high), gap: pt(TOP.dots.between), paddingHorizontal: pt(TOP.dots.side), borderRadius: pt(TOP.dots.high / 2), backgroundColor: clear ? undefined : STRIP }}>{all.map((x, n) => <Dot key={x.id} on={n === dot} time={time} />)}</View>
      </Animated.View>}
    </Block>
  );
});
/** The places of the words, until the first title has them. */
export const QuietWords = () => <View><Slab wide={104} high={TOP.why.high} round={TOP.why.round} style={{ marginBottom: pt(TOP.why.after) }} /><Slab wide={200} high={50} round={8} /><Said wide={240} high={TOP.facts.line} style={{ marginTop: pt(TOP.facts.over) }} /><Said wide={300} high={TOP.text.line} style={{ marginTop: pt(TOP.text.over) }} /><Said wide={250} high={TOP.text.line} /></View>;
/** It is in the library, so it can be played */
const here_ = (t: TitleCard) => !!here(t);

/** The new picture comes from the side over the old one, a whole screen far. Both of them move only half as far themselves, so its edge goes over them like a curtain. The first one, and with less motion every one, fades in. */
function Picture({ of: { on, of: t, way }, over, moves }: { of: Layer; over?: Layer; moves: boolean }) {
  const after = over?.on, side = over?.way ?? 0;
  const edge = useAnimatedStyle(() => (way ? { opacity: 1, transform: [{ translateX: (1 - on.value) * way * SCREEN }] } : { opacity: on.value, transform: [{ translateX: 0 }] }));
  const inside = useAnimatedStyle(() => ({ transform: [{ translateX: -(1 - on.value) * way * SCREEN / 2 - (after ? after.value * side * SCREEN / 2 : 0) }] }));
  return <Animated.View needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, edge]}><Animated.View style={[StyleSheet.absoluteFill, inside]}><Wall of={t} moves={moves} /></Animated.View></Animated.View>;
}

/** The words of one title. They hang from the buttons, so nothing below changes its place when a lettering is higher. The dark behind them comes and goes with the picture. */
function Words({ of: l, t, over, film, quiet, sinks }: { of: Layer; t: Featured; over?: SharedValue<number>; /** How far the film is there */ film: SharedValue<number>; /** How far the words and the name have stepped back for it, with STEPS_BACK */ quiet: SharedValue<number>; sinks: SharedValue<number> }) {
  const { on, says, gone } = l, dark = useAnimatedStyle(() => ({ opacity: on.value * (over ? 1 - over.value : 1) * (1 - quiet.value) })), seen = useAnimatedStyle(() => ({ opacity: says.value * (1 - gone.value) })), { deeper, ground } = useSyncExternalStore(onMeasured, () => lightUnder(t.id)), ink = useStrong()(Math.max(TOP.text.ink, inkOn(ground))), signs = [signOf(t.age)].filter((x) => x !== null);
  // Nobody knows how bright the film gets, so it has the dark of a white picture under the words, and the text the white that goes with it
  const more = useAnimatedStyle(() => ({ opacity: deeper + (1 - deeper) * film.value })), text = useAnimatedStyle(() => ({ opacity: ink + Math.max(0, PALEST - ink) * film.value }));
  // So high what stands between the name and the buttons is: the name goes down by that
  const under = useSharedValue(0), back = useAnimatedStyle(() => ({ opacity: 1 - quiet.value, transform: [{ translateY: quiet.value * STEP }] })), down = useAnimatedStyle(() => ({ transform: [{ translateY: sinks.value * (under.value + CLOSER) }, { scale: 1 - LESS * sinks.value }] }));
  return (
    <View pointerEvents="none" accessibilityElementsHidden={!!over} importantForAccessibility={over ? 'no-hide-descendants' : 'auto'} style={{ position: 'absolute', left: 0, bottom: pt(BUTTON + OVER_THEM), width: pt(TOP.wide), alignItems: 'flex-start' }}>
      {/* As large as the dark itself: an Android TV cuts off what reaches past something that is half seen */}
      <Animated.View needsOffscreenAlphaCompositing style={[{ position: 'absolute', left: pt(DUSK.left), right: pt(DUSK.right), top: pt(DUSK.top), bottom: pt(DUSK.bottom - BUTTON - OVER_THEM) }, dark]}><Dusk />{(deeper > 0 || t.glimpse) && <Animated.View style={[StyleSheet.absoluteFill, more]}><Deeper home /></Animated.View>}</Animated.View>
      <Animated.View style={[{ alignSelf: 'stretch', alignItems: 'flex-start' }, seen]}>
        <Animated.View style={[{ alignSelf: 'flex-start', marginLeft: pt(-1), marginBottom: pt(TOP.why.after) }, back]}><Why>{t.why}</Why></Animated.View>
        <Animated.View style={[{ transformOrigin: 'left bottom' }, down]}><Name id={t.id} title={t.name} none={!t.hasLettering} width={TOP.name.wide} height={TOP.name.high} sizes={TOP.name.fonts} place={TOP.name.place} wide={TOP.wide} /></Animated.View>
      <Animated.View onLayout={(e) => { under.value = e.nativeEvent.layout.height; }} style={back}>
      <View style={{ marginTop: pt(TOP.facts.over) }}><Facts stars={t.rating} after={signs.length > 0 && <View style={{ marginLeft: pt(10) }}><SmallSigns of={signs} size={SMALL} ink={`rgba(255,255,255,${Math.max(TITLE.signs.ink, ink)})`} /></View>}>{[kindOf(t.kind), t.genres.slice(0, 2).join(', '), t.year && String(t.year), t.seasons ? many(t.seasons, 'season') : t.minutes ? length(t.minutes) : null]}</Facts></View>
      <View style={{ marginTop: pt(TOP.text.over), maxWidth: pt(TOP.text.wide) }}>
        <Animated.View style={text}><W size={TOP.text.size} high={TOP.text.line} weight="500" numberOfLines={TOP.text.lines} style={{ color: '#fff' }}>{t.overview}</W></Animated.View>
        {!!t.news && <W size={TOP.text.size} high={TOP.text.line} weight="500" numberOfLines={2} style={{ marginTop: pt(TOP.text.news), color: '#fff' }}>{t.news}</W>}
      </View>
      </Animated.View>
      </Animated.View>
    </View>
  );
}
const SCREEN = pt(960), STEP = pt(5), /** With STEPS_BACK, while the film plays: so much nearer to the buttons, and so much smaller */ CLOSER = pt(TOP.buttons.over - TOP.film.over), LESS = 1 - TOP.film.name;
/** How much further than the page these go when it is scrolled */
const partsOf = (g: typeof TOP.goes) => ({ picture: g.picture / g.rows, words: g.words / g.rows, dots: g.dots / g.rows });
/** The light on the page changes with the picture, so long */
const GLOWS = 600;

const STRIP = Platform.OS === 'android' ? DIM : 'rgba(0,0,0,.5)';
/** Only the one that is on has the clock in it: a part of it is white from the start, and that gets longer. When it is over, its white goes while it gets small. */
function Dot({ on, time }: { on: boolean; time: Moving.Value }) {
  const calm = useCalm(), move = (what: 'width' | 'opacity', long: number) => (calm ? undefined : { transitionProperty: what, transitionDuration: long });
  return <Animated.View style={[{ width: pt(on ? TOP.dots.on : TOP.dots.dot), height: pt(on ? TOP.dots.thick : TOP.dots.dot), borderRadius: pt(TOP.dots.thick / 2), overflow: 'hidden', backgroundColor: 'rgba(255,255,255,.25)' }, move('width', 340), !calm && { transitionTimingFunction: GLIDE }]}><Animated.View style={[{ opacity: on ? 1 : 0 }, move('opacity', on ? 120 : 260)]}><Moving.View style={{ width: pt(TOP.dots.on), height: pt(TOP.dots.thick), borderRadius: pt(TOP.dots.thick / 2), backgroundColor: '#fff', transform: [{ translateX: on ? time.interpolate({ inputRange: [0, 1], outputRange: [pt(TOP.dots.began - TOP.dots.on), 0] }) : 0 }] }} /></Animated.View></Animated.View>;
}

/** Facts in one line with dots between. stars goes last. */
export function Facts({ children, stars, after }: { children: (string | null | undefined | false | 0)[]; stars?: number | null; after?: ReactNode }) {
  const all = children.filter(Boolean) as string[], ink = { color: '#fff' }, dot = <W size={TOP.facts.size} high={TOP.facts.line} weight="500" center style={[ink, { width: pt(TOP.facts.dot) }]}>·</W>;
  return (
    <View accessible accessibilityLabel={[...all, stars != null && `${stars.toFixed(1)} out of 10`].filter(Boolean).join(', ')} style={{ flexDirection: 'row', alignItems: 'center' }}>
      {all.map((x, i) => <View key={x} style={{ flexDirection: 'row' }}>{i > 0 && dot}<W size={TOP.facts.size} high={TOP.facts.line} weight="500" num numberOfLines={1} style={ink}>{x}</W></View>)}
      {stars != null && <View style={{ flexDirection: 'row', alignItems: 'center' }}>{all.length > 0 && dot}<Sign name="star" size={TOP.facts.star} color="#fff" solid /><W size={TOP.facts.size} high={TOP.facts.line} weight="500" num style={[ink, { marginLeft: pt(2) }]}>{stars.toFixed(1)}</W></View>}
      {after}
    </View>
  );
}

const READ: { label: string; icon?: SignName } = { label: 'Read more' };
type Held = ComponentRef<typeof View>;
/** The buttons are always the same ones, so the focus stays where it is. Only what they say and do changes. The arrow has no circle until it is chosen, and stands a little nearer until then, so that the gap looks the same. */
function Acts({ of: t, views, turn, mine }: { of: Featured; views: Record<'begin' | 'next', Ref<Held>>; turn?: (n: 1 | -1) => void; mine: (does: () => void) => () => void }) {
  const me = usePerson(), at = here(t), can = useActions(t.id, false, { ask: openAsk, request: openRequest }), p = usePlayTitle(t.id, at).data, first = can.all[0], asked = can.ask?.request, own = !!asked?.id && (can.ask!.mine || runs(me)), read = !at && !!can.ask && !can.ask.mayAsk;
  const play = () => watch(t.id, plays(p)), main: { label: string; icon?: SignName; onPress: () => void } | undefined = at ? { label: verb(p), icon: 'play', onPress: play } : read ? { label: 'Read more', onPress: () => openPage(t.id) } : own ? { label: "See how it's going", icon: 'download', onPress: () => openRequest(asked!.id!) } : first && { label: first.label, icon: first.icon as SignName, onPress: first.onPress };
  // Until movo has said what can be done about this one the button keeps its word, and leads to the page. When that takes longer, or never comes, it says so
  const said = useRef(main), [late, setLate] = useState(false), waits = !main, now = main ?? (late ? READ : said.current);
  if (main) said.current = main;
  useEffect(() => { if (!waits) { setLate(false); return; } const w = setTimeout(() => setLate(true), 400); return () => clearTimeout(w); }, [waits]);
  return (
    <View {...LINE} style={{ flexDirection: 'row', alignSelf: 'flex-start', gap: pt(TOP.buttons.between), marginTop: pt(OVER_THEM), minHeight: pt(BUTTON) }}>
      {/* The page begins here before movo has said what somebody can do about it, and stays here when the words change */}
      <B ref={views.begin} first main over icon={now?.icon} label={now ? `${now.label}. ${t.name}` : t.name} onPress={mine(main?.onPress ?? (() => openPage(t.id)))} onPlay={at ? play : undefined} onEdge={(x) => turn?.(x > 0 ? 1 : -1)}>{now?.label ?? ' '}</B>
      {!read && <B round over icon="info" label={`Read more about ${t.name}`} onPress={mine(() => openPage(t.id))} onPlay={at ? play : undefined} />}
      {turn && <Spot ref={views.next} look="round" round={pt(BUTTON / 2)} label="The next title" soon onPress={() => turn(1)} onPlay={at ? play : undefined} onEdge={(x) => { if (x > 0) turn(1); }} inner={{ width: pt(BUTTON), height: pt(BUTTON), alignItems: 'center', justifyContent: 'center' }}>{(on) => <Next on={on} />}</Spot>}
    </View>
  );
}
function Next({ on }: { on: boolean }) {
  const calm = useCalm();
  return <Animated.View style={[{ transform: [{ translateX: on ? 0 : pt(TOP.buttons.arrow) }] }, !calm && { transitionProperty: 'transform', transitionDuration: 180, transitionTimingFunction: GLIDE }]}><Sign name="next" size={KNOB.next.size} bold={KNOB.next.bold} /></Animated.View>;
}
