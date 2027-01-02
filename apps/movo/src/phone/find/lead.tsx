import { Image } from 'expo-image';
import { useCallback, useContext, useEffect, useLayoutEffect, memo, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, makeMutable, ReduceMotion, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming, type AnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { art, lettering, runs, usePerson } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import type { AgeRating, TitleCard } from '@/api/types';
import { Button, Lifts, Opens, Press } from '@/kit';
import { useBreath } from '@/kit/Bones';
import { FADES, SOFTLY, steadily } from '@/kit/soft';
import { Stretch } from '@/kit/Stretch';
import { Blend } from '@/kit/Blend';
import { Icon, many, Side, SIZE, T, useCalm, useColours, useEdge, useHeights, usePad, useWide, usePane, useLarge, veil } from '@/look';
import { useActions } from './actions';
import { prepare } from './ahead';
import { page, usePlay } from './cards';
import { litReady } from './lit';
import { Name, nameReady } from './name';
import { inks } from './white';
import { OnPicture, Room, Shade, Soft, type Pictured, useFlat, useWords } from './room';
import { after, begin, comes, covered, decide, done, FAR, FAR_WIDE, fill, further, lands, PATIENCE, places, settle, shines, slid, want, type Row } from './turn';
import { signOf } from './signs';
import { SmallSigns } from './SmallSigns';
import { plays, verb } from './watch';
import { wideHere } from './wide';
import { here, kindOf, length } from './words';

/** What leads Home stands on the picture of its title: in the middle on a phone, at the left on a tablet. */
export const HIGH = { popular: 684, wide: 562 };
/** On a tablet it goes by the window, as in the browser: 544 on one that is 1210 wide. down: what the clock takes there. */
export const padHigh = (width: number, down: number) => Math.round(Math.min(900, Math.max(540, 1200 - 0.82 * width, 0.45 * width))) + down;
export const useDown = () => Math.max(0, useSafeAreaInsets().top - 10);
export function useHigh() { const { height } = usePane(), { width } = useWindowDimensions(), wide = useWide(), flat = useFlat(), pad = usePad(), down = useDown(), by = useHeights(); return flat ? height : pad ? padHigh(width, down) : wide ? HIGH.wide : by(HIGH.popular, 566); }

/** What moves one of them. It lives outside of React, so a finger never waits for it. */
interface Slot {
  /** Where it stays while the next one covers it, counted in places. null: it goes with the row */
  hold: SharedValue<number | null>;
  /** How much of its picture is there */
  fade: SharedValue<number>;
  /** How far the picture is from its place inside the frame */
  drift: SharedValue<number>;
  /** How far its words have come, and how far they have gone */
  words: SharedValue<number>; out: SharedValue<number>;
  /** From which side */
  way: SharedValue<number>;
}
const slot = (): Slot => ({ hold: makeMutable<number | null>(null), fade: makeMutable(1), drift: makeMutable(0), words: makeMutable(1), out: makeMutable(0), way: makeMutable(1) });

/** By itself, by hand, and for somebody who wants less movement. */
const ITSELF = 900, HAND = 450, CALM = 200;
/** The words of the new one: lettering, facts, the story and the buttons, each a moment after the one before it. */
const STEP = 60, EACH = 340, SPAN = STEP * 2 + EACH, LEAVE = 160;
/** How far a picture moves in its frame while it changes, and under a finger that has to wait. */
const DRIFT = 22, PULL = 0.16;
/** Under a finger words and buttons go at once, where they stand, and come back when a title has landed: counted from when the finger lifts, or from when the row begins to run by itself. Apple's are gone after 0.13 s and there again 0.23 to 0.36 s after the finger. */
const GONE = 90, LANDS = 220, RUNS = 330, BACK = 160;
/** So far a finger goes before the row is taken along. */
const BEGINS = 10;

/** What is ready, said by its parts: picture and lettering of a place, buttons of a title. */
type Say = (kind: 'picture' | 'name' | 'can', key: string) => void;
/* Drawing all of this takes an Android phone a while. So each part is only drawn again when something of its own has changed, and what they are given stays the same function. */

/** The picture of one of them in its frame, and the dark behind its words. */
const Scene = memo(function Scene({ of, first, n, k, high, at, pos, base, pull, width, side, wide, boxW, boxH, pad, end, say, miss }: { of: Pictured; first: boolean; n: number; k: string; high: number; at: Slot; pos: SharedValue<number>; /** The place the turn under the finger began at */ base: SharedValue<number>; pull: SharedValue<number>; width: number; side: number; wide: boolean; /** How much room its words take, once that is known */ boxW?: number; boxH: number; pad: boolean; end: number; say: Say; miss: (id: string) => void }) {
  const onReady = useCallback(() => say('picture', k), [say, k]), onGone = useCallback(() => miss(of.id), [miss, of.id]);
  // Under a finger the new one shines through the old one, and only the pictures move, by a part of its way. Their frames and the dark behind the words stand still, so there is no edge anywhere
  const edge = useEdge(), frame = useAnimatedStyle(() => ({ opacity: at.hold.value === null ? at.fade.value * shines(n, base.value, pos.value) : at.fade.value }));
  // Upright the picture is wider than the phone. Anywhere else it grows by as little as it needs, so no end of it comes into sight
  const moves = useAnimatedStyle(() => { const off = Math.max(-1, Math.min(1, at.hold.value ?? n - pos.value)), x = at.drift.value + pull.value + off * width * (wide ? FAR_WIDE : FAR); return { transform: wide ? [{ translateX: x }, { scale: 1 + (2 * Math.abs(x)) / width }] : [{ translateX: x }] }; }), over = pad ? 34 : 0;
  return (
    <Animated.View pointerEvents="none" needsOffscreenAlphaCompositing accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', top: 0, bottom: -over, left: -side, right: -1, overflow: 'hidden' }, frame]}>
      <View style={{ position: 'absolute', top: 0, bottom: over, left: side, right: 1 }}>
        <Room of={of} lead first={first} high={high} moves={moves} onReady={onReady} onGone={onGone} />
        {boxW !== undefined && <View style={[{ position: 'absolute', bottom: end, height: boxH, width: boxW }, wide ? { left: pad ? edge : edge + 4 } : { left: '50%', marginLeft: -boxW / 2 }]}>{pad ? <Soft of={of} lead /> : !wide && <Shade of={of} over={72} under={56} foot={end} most={0.72} />}</View>}
      </View>
    </Animated.View>
  );
});

/** One line of the words. They come one after the other. */
function Piece({ k, at, style, children }: { k: number; at?: Slot; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return at ? <Coming k={k} at={at} style={style}>{children}</Coming> : <View style={style}>{children}</View>;
}
function Coming({ k, at, style, children }: { k: number; at: Slot; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const come = useAnimatedStyle(() => { const t = Math.max(0, Math.min(1, (at.words.value * SPAN - k * STEP) / EACH)), e = 1 - (1 - t) ** 3; return { opacity: e, transform: [{ translateX: (1 - e) * 14 * at.way.value }] }; });
  return <Animated.View style={[style, come]}>{children}</Animated.View>;
}

/** Everything that is said about one. Without `at` it isn't seen and only says how much room it needs. */
const Words = memo(function Words({ of: t, over, at, onReady }: { of: TitleCard; over: string; at?: Slot; onReady?: () => void }) {
  const { width } = usePane(), all = useWindowDimensions().width, pad = usePad(), wide = useWide(), words = useWords(true), flat = useFlat();
  return (
    <>
      <Piece k={0} at={at} style={{ alignItems: wide ? 'flex-start' : 'center' }}>
        <T kind="strong" center={!wide} style={{ marginBottom: wide && !flat ? 12 : 8 }}>{over}</T>
        <Name id={t.id} title={t.name} none={!t.hasLettering} width={wide ? words.name : Math.min(340, width * 0.74)} height={flat ? 72 : pad ? Math.max(84, Math.min(136, all * 0.095)) : 112} left={wide} room={!at} onReady={onReady} />
      </Piece>
      <Piece k={1} at={at}>
        {pad ? <View style={{ marginTop: 18 }}><Two of={[[kindOf(t.kind), t.genres.join(', ')], [t.year && String(t.year), t.seasons ? many(t.seasons, 'season') : t.minutes ? length(t.minutes) : null]]} stars={t.rating} age={t.age} /></View> : <>
          <View style={{ marginTop: 14 }}><Facts wide={wide} age={t.age}>{[kindOf(t.kind), t.genres.join(', ')]}</Facts></View>
          <View style={{ marginTop: 2 }}><Facts wide={wide} stars={t.rating}>{[t.year && String(t.year), t.seasons ? many(t.seasons, 'season') : t.minutes ? length(t.minutes) : null]}</Facts></View>
        </>}
        {/* Only when there is something new. The server says it, in the same words as on the TV */}
        {!!t.news && <T kind={pad ? 'strong' : 'smallStrong'} center={!wide} style={{ marginTop: wide && !flat ? 10 : 8 }}>{t.news}</T>}
      </Piece>
      {wide && !flat && <Piece k={2} at={at}><T numberOfLines={2} style={{ marginTop: 10, lineHeight: pad ? 24 : 22, opacity: 0.88 }}>{t.overview}</T></Piece>}
    </>
  );
});
const said = (t: TitleCard, viewer: boolean) => (viewer && here(t) ? 'New in the library' : 'Popular this week');
/** The words of one in their place, over all pictures. */
const Spoken = memo(function Spoken({ of: t, over, n, k, here, at, whose, side, foot, inner, onBox, say }: { of: TitleCard; over: string; n: number; k: string; here: boolean; at: Slot; /** The place whose words are seen */ whose: SharedValue<number>; /** What is left free at its sides and under it */ side: number; foot: number; inner: ViewStyle; onBox: (k: string, w: number, h: number) => void; say: Say }) {
  const named = useCallback(() => say('name', k), [say, k]), can = useCallback(() => say('can', t.id), [say, t.id]);
  const go = useAnimatedStyle(() => ({ opacity: at.hold.value !== null || whose.value === n ? 1 - at.out.value : 0, transform: [{ translateX: -at.out.value * 8 * at.way.value }] }));
  return <Animated.View pointerEvents="none" accessibilityElementsHidden={!here} importantForAccessibility={here ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', paddingHorizontal: side, paddingBottom: foot }, go]}><View onLayout={(e) => onBox(k, e.nativeEvent.layout.width, e.nativeEvent.layout.height)} style={inner}><Words of={t} over={over} at={at} onReady={named} /><Knows of={t} onReady={can} /></View></Animated.View>;
});
/** All of them, not seen. They only say how much room the longest one needs. */
const Twins = memo(function Twins({ of: all, viewer, side, inner, onHigh }: { of: TitleCard[]; viewer: boolean; side: number; inner: ViewStyle; onHigh: (k: 'words' | 'row', high: number) => void }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, right: 0, top: 0, opacity: 0, paddingHorizontal: side }}>
      {all.map((t) => <View key={t.id} style={{ position: 'absolute', left: side, right: side, top: 0 }}><View onLayout={(e) => onHigh('words', e.nativeEvent.layout.height)} style={inner}><Words of={t} over={said(t, viewer)} /></View></View>)}
    </View>
  );
});

/** So long the first one may take before another one that is there already begins. */
const FIRST = 2500;
/** What the world watches this week, for everybody. It goes on by itself until a finger chooses one. What stands where is in turn.ts. */
const TURN = 8000;
let last = '';
export function Popular({ of: all, resting, onShow, onRest }: { of: TitleCard[]; resting: boolean; /** Which one is seen now: its poster lights the page, in the same time */ onShow: (id: string, ms: number) => void; /** It is there, and nothing moves any more */ onRest?: (id: string) => void }) {
  const me = usePerson(), calm = useCalm(), wide = useWide(), pad = usePad(), large = useLarge(), flat = useFlat(), down = useDown(), edge = useEdge(), words = useWords(true), side = useContext(Side), window = useWindowDimensions(), pane = usePane().width, by = useHeights(), least = useHigh(), more = all.length > 1, width = side ? window.width : pane;
  const foot = pad ? (more ? 134 : 74) : more ? by(104, 84) : 60, end = flat ? /* Android's tabs aren't see-through, and higher */ (Platform.OS === 'android' ? 122 : 88) : foot, top = flat ? 60 : pad ? 118 + down : wide ? 100 : /* Large words take room from the picture, so the buttons stay above the tabs */ large ? 124 : 180;
  const ids = all.map((t) => t.id), list = ids.join(), card = (id: string) => all.find((t) => t.id === id);

  // What stands where. The newest is always in `now`, also before React has drawn it
  const now = useRef<Row>(null as never), [row, draw] = useState(() => (now.current = begin(ids.includes(last) ? last : ids[0]!))), put = (r: Row) => { if (r !== now.current) { now.current = r; draw(r); } };
  const slots = useRef(new Map<number, Slot>()).current, slotOf = (n: number) => { let s = slots.get(n); if (!s) slots.set(n, (s = slot())); return s; };
  const pos = useSharedValue(0), base = useSharedValue(0), aim = useSharedValue(0), pull = useSharedValue(0), came = useSharedValue(0), whole = useSharedValue(1), /* Whether a finger may take the one before and the one after. For the place it was said for */ free = useSharedValue({ at: 0, prev: false, next: false });
  // Late by a moment does no harm: shines() goes on from the last place it knows
  useAnimatedReaction(() => settle(base.value, pos.value), (to) => { if (to !== base.value) base.value = to; });
  // The words and the buttons. there: how much of them is seen. whose: the place they belong to. buttons: the place whose buttons React has drawn. turns: a finger has the row. stands: when a title has landed
  const there = useSharedValue(1), whose = useSharedValue(0), buttons = useSharedValue(0), turns = useSharedValue(false), stands = useSharedValue(0);
  /** They come back, and only as those of the title that stands there then: nobody presses play for another one. */
  const speak = useCallback(() => {
    'worklet';
    const which = comes(turns.value, aim.value, buttons.value, whose.value); if (which === 'none' || (which === 'same' && there.value === 1)) return;
    const back = withDelay(Math.max(0, stands.value - Date.now()), withTiming(1, { duration: BACK, ...FADES }), ReduceMotion.Never);
    there.value = which === 'same' ? back : withSequence(ReduceMotion.Never, withTiming(0, { duration: GONE * there.value, ...FADES }, (end) => { if (end) whose.value = aim.value; }), back);
  }, []);

  // What is ready: picture and lettering of a place, colours and buttons of a title
  const got = useRef({ picture: new Set<string>(), name: new Set<string>(), lit: new Set<string>(), can: new Set<string>() }).current, [out, setOut] = useState<ReadonlySet<string>>(() => new Set()), [poor, setPoor] = useState<ReadonlySet<string>>(() => new Set()), [open, setOpen] = useState(false), /* The quiet shape stays under the first one until that one covers it */ [bare, setBare] = useState(true), [still, setStill] = useState(false);
  const key = (r: Row, n: number) => `${n} ${r.who[n]}`, seen = (r: Row, n: number) => { const id = r.who[n]; return id !== undefined && got.picture.has(key(r, n)) && got.name.has(key(r, n)); }, ready = (r: Row, n: number) => seen(r, n) && got.lit.has(r.who[n]!) && got.can.has(r.who[n]!);
  const busy = useRef({ finger: false, slides: false, covers: false, due: 0, wished: 0, far: 1, step: 0 as -1 | 0 | 1, /* Whether the buttons have their place */ placed: false }).current;

  const latest = useRef({ all, ids, out, poor, calm, resting, open, still, onShow, onRest, width });
  latest.current = { all, ids, out, poor, calm, resting, open, still, onShow, onRest, width };
  /** The ones beside it, once it is there itself, and then those after them. Nothing new is drawn while something moves: that would hold the picture for a moment. */
  const beside = (r: Row, now?: boolean) => { const { ids, out, open } = latest.current; if (!open || (!now && (busy.slides || busy.covers || busy.finger))) return r; if (busy.far === 1 && ready(r, r.at + 1) && (r.who[r.at - 1] === undefined || ready(r, r.at - 1))) busy.far = 2; return fill(r, ids, out, busy.far); };
  const sync = () => { const r = now.current, may = (n: number) => latest.current.open && !r.under.includes(n) && ready(r, n); free.value = { at: r.at, prev: may(r.at - 1), next: may(r.at + 1) }; };
  const show = (r: Row, ms: number) => { const id = r.who[r.at]!; last = id; busy.due = 0; latest.current.onShow(id, ms); };

  /** Everything stands still again: what lies under the one that is seen goes. */
  const rest = () => {
    if (busy.slides || busy.covers) return;
    const r = now.current, under = r.under, to = beside(done(r, r.at)), stay = under.filter((n) => to.who[n] !== undefined).map(slotOf);
    if (stay.length) scheduleOnUI(() => { 'worklet'; for (const s of stay) { s.hold.value = null; s.fade.value = 1; s.out.value = 0; s.words.value = 1; s.drift.value = 0; } });
    // Not as a transition: while React draws one in pieces, reanimated's finished values fall back to their first ones on a slow Android, and the dark on the picture is gone for a second
    put(to); setBare(false); latest.current.onRest?.(to.who[to.at]!);
    for (const n of slots.keys()) if (to.who[n] === undefined) slots.delete(n);
    sync(); go.current();
  };
  const slid_ = () => { busy.slides = false; rest(); }, covered_ = () => { busy.covers = false; rest(); };
  /** The row has gone on by one, under a finger or because of it. */
  const slide = (step: 1 | -1) => { const r = slid(now.current, step); if (r.at === now.current.at) return; busy.slides = true; busy.wished = 0; put(r); setStill(true); show(r, HAND); sync(); };
  const endSlide = useRef(slid_), endCover = useRef(covered_); endSlide.current = slid_; endCover.current = covered_;
  const slideEnd = useCallback(() => endSlide.current(), []), coverEnd = useCallback(() => endCover.current(), []);
  /** The one at `to` lies down on what is seen. */
  const cover = (to: number, hand: boolean) => {
    const r = now.current, { calm, ids, width } = latest.current, ms = calm ? CALM : hand ? HAND : ITSELF, next = covered(r, to, busy.slides ? [r.at - 1, r.at + 1] : []), from = ids.indexOf(r.who[r.at]!), way = !hand || to === r.at + 1 ? 1 : busy.step || (ids.indexOf(r.who[to]!) < from ? -1 : 1), olds = next.under.map((n) => ({ n, s: slotOf(n) })), s = slotOf(to), far = calm ? 0 : Math.min(DRIFT, width * 0.05) * way, wait = calm ? 0 : hand ? 60 : LEAVE + 40;
    busy.slides = false; busy.covers = true; busy.wished = 0; busy.step = 0;
    scheduleOnUI(() => {
      'worklet';
      for (const o of olds) {
        // Its words stay seen while they go, if they were
        if (o.s.hold.value === null) { o.s.fade.value *= shines(o.n, base.value, pos.value); o.s.hold.value = o.n - pos.value; if (o.n !== whose.value) o.s.out.value = 1; }
        o.s.way.value = way;
        o.s.out.value = withTiming(1, { duration: calm ? CALM : LEAVE, ...FADES });
        o.s.drift.value = withTiming(-far, { duration: ms, easing: SOFTLY });
        // It stays whole until the new one covers it. Then it goes from the soft edge at the bottom too
        o.s.fade.value = withDelay(ms * 0.8, withTiming(0, { duration: ms * 0.3, ...FADES }), ReduceMotion.Never);
      }
      s.hold.value = null; s.way.value = way; s.out.value = 0;
      s.fade.value = 0; s.fade.value = withTiming(1, { duration: ms * 0.8, easing: SOFTLY, ...FADES });
      s.drift.value = far; s.drift.value = withTiming(0, { duration: ms * 1.1, easing: Easing.out(Easing.cubic) });
      s.words.value = calm ? 1 : 0; if (!calm) s.words.value = withDelay(wait, withTiming(1, { duration: SPAN, easing: Easing.linear }));
      if (calm) { s.out.value = 1; s.out.value = withTiming(0, { duration: CALM, ...FADES }); }
      pull.value = withTiming(0, { duration: 200 });
      pos.value = to; base.value = to; aim.value = to; whose.value = to;
      if (!hand) time.value = 0;
      // The end of the last thing that moves
      whole.value = 0; whole.value = withTiming(1, { duration: ms * 1.12, ...FADES }, (end) => { if (end) scheduleOnRN(coverEnd); });
    });
    put(next); if (hand) setStill(true); show(next, ms); sync();
  };
  /** Looks whether something may come now: what somebody asked for first, then what comes by itself. */
  const go = useRef(() => {});
  go.current = () => {
    const r = now.current, { open, resting, out, ids, calm } = latest.current, t = Date.now();
    if (!open || busy.finger) return;
    if (r.wish !== null) {
      const what = decide(ready(r, r.wish) || (seen(r, r.wish) && t - busy.wished > FIRST), t - busy.wished), id = r.who[r.wish]!;
      if (what === 'go') { if (busy.step === 1 && r.wish === r.at + 1 && !calm && !busy.covers) { const to = r.wish; busy.step = 0; busy.slides = true; scheduleOnUI(() => { 'worklet'; aim.value = to; stands.value = Date.now() + RUNS; pull.value = withTiming(0, { duration: 200 }); pos.value = withTiming(to, { duration: HAND, easing: SOFTLY }, (end) => { if (end) scheduleOnRN(slideEnd); }); }); slide(1); } else cover(r.wish, true); }
      // A dot says which one: when its wide picture doesn't come, it has its poster. A finger only says further
      else if (what === 'pass' || !card(id)) { if (busy.step && after(ids, id, busy.step, new Set([...out, id]))) { const gone = new Set([...out, id]); setOut(gone); latest.current.out = gone; busy.wished = t; put(further(r, ids, gone, busy.step)); } else if (!latest.current.poor.has(id)) { setPoor((p) => new Set([...p, id])); busy.wished = t; } else if (r.wish !== null) put({ ...r, wish: null }); }
      return;
    }
    if (!busy.due || resting || busy.covers || busy.slides) return;
    const n = r.at + 1, what = r.who[n] === undefined ? 'stay' : decide(ready(r, n) || (seen(r, n) && t - busy.due > FIRST), t - busy.due);
    if (what === 'go') cover(n, false);
    else if (what === 'pass') { setOut((o) => new Set([...o, r.who[n]!])); busy.due = t; }
  };
  /** Somebody asked for one that isn't ready: it comes as soon as it is. The dot goes there at once. */
  const wish = (r: Row, step: 1 | -1 | 0) => { setStill(true); busy.step = step; if (r.wish !== null && r.wish !== now.current.wish) { slotOf(r.wish).fade.value = r.wish === r.at + 1 ? 1 : 0; busy.wished = Date.now(); } put(r); go.current(); };
  const swiped = useRef((_: 1 | -1) => {}); swiped.current = (step) => wish(further(now.current, latest.current.ids, latest.current.out, step), step);

  useEffect(() => { if (open) scheduleOnUI(() => { 'worklet'; steadily(came, calm ? CALM : 480, () => { 'worklet'; scheduleOnRN(coverEnd); }); }); }, [open]);
  // The first one is alone until it is there, and the page keeps its quiet shape so long
  const [late, setLate] = useState(false);
  const begun = () => { const r = now.current; if (latest.current.open || !((ready(r, r.at) && busy.placed) || (late && seen(r, r.at)))) return; latest.current.open = true; setOpen(true); show(r, 420); busy.covers = true; };
  const tell = () => { begun(); put(beside(now.current)); sync(); go.current(); };
  const told = useRef(tell); told.current = tell;
  const onPlaced = useCallback((is: boolean) => { if (busy.placed === is) return; busy.placed = is; if (is) told.current(); }, [busy]);
  const say = useCallback((kind: keyof typeof got, k: string) => { if (got[kind].has(k)) return; got[kind].add(k); told.current(); }, [got]);
  // Its wide picture doesn't come: then its poster. Without one it is passed over
  const miss = useCallback((id: string) => { const add = (o: ReadonlySet<string>) => new Set([...o, id]); if (latest.current.poor.has(id) || !latest.current.all.find((t) => t.id === id)?.hasPoster) setOut(add); else setPoor(add); }, []);
  useEffect(() => {
    if (open) return;
    const a = setTimeout(() => setLate(true), FIRST), b = setTimeout(() => setPoor((p) => new Set([...p, now.current.who[now.current.at]!])), 3000), c = setTimeout(() => { const r = now.current; got.picture.add(key(r, r.at)); got.name.add(key(r, r.at)); told.current(); }, PATIENCE + FIRST);
    return () => { clearTimeout(a); clearTimeout(b); clearTimeout(c); };
  }, [open]);
  useEffect(() => { told.current(); }, [late, poor]);
  // Another list, or one that doesn't come and is replaced
  useEffect(() => { const r = now.current; put(ids.includes(r.who[r.at]!) ? beside(r) : { ...begin(ids[0]!), at: r.at, who: { [r.at]: ids[0]! } }); sync(); }, [list, out, open]);
  useLayoutEffect(() => { const at = row.at; scheduleOnUI(() => { 'worklet'; buttons.value = at; speak(); }); }, [row.at]);
  const drawn = places(row), kept = drawn.map((n) => key(row, n)).join();
  useEffect(() => { for (const n of drawn) { const id = row.who[n]!; void litReady(id, card(id)?.hasPoster, card(id)?.hasBackdrop === false).then(() => say('lit', id)); } told.current(); }, [kept]);
  useEffect(() => { for (const k of got.picture) if (!drawn.some((n) => key(row, n) === k)) { got.picture.delete(k); got.name.delete(k); } }, [kept]);
  // One that didn't come is asked for again later
  useEffect(() => { if (!out.size) return; const n = setTimeout(() => setOut(new Set()), 60_000); return () => clearTimeout(n); }, [out]);
  // While somebody waits, or its time has come, the network may still be the answer
  const [waits, setWaits] = useState(0), waiting = row.wish !== null || waits > 0;
  useEffect(() => { if (!waiting) return; const n = setInterval(() => go.current(), 500); return () => clearInterval(n); }, [waiting]);
  useEffect(() => { if (busy.due === 0) setWaits(0); }, [row.at]);
  // And the rest of them, one after the other, when these are there. Then it is known how high every lettering is
  const [, setKnown] = useState(false);
  useEffect(() => {
    if (!open || drawn.length < 4) return;
    let here = true;
    void (async () => { for (const t of all) { if (!here) return; if (t.hasBackdrop) await wideHere(t.id).catch(() => false); await nameReady(t.id, !t.hasLettering); await litReady(t.id, t.hasPoster); } if (here) setKnown(true); })();
    return () => { here = false; };
  }, [open && drawn.length > 3, list]);

  // Whoever wants less movement chooses by hand, and nothing moves while the page is scrolled or another one is open
  // The bar in the dot is the clock: what stops it stops the change, and it goes on where it was
  const time = useSharedValue(0), moving = open && !still && !calm && more, due = useCallback(() => { busy.due = Date.now(); setWaits((n) => n + 1); go.current(); }, [busy]);
  const tick = () => scheduleOnUI(() => { 'worklet'; if (time.value < 1) time.value = withTiming(1, { duration: TURN * (1 - time.value), easing: Easing.linear }, (end) => { if (end) scheduleOnRN(due); }); }), held = useRef<(on: boolean) => void>(() => {});
  // A finger on it stops the clock. That alone is no reason to draw anything
  held.current = (on) => { if (!moving || resting) return; if (on) cancelAnimation(time); else tick(); };
  useEffect(() => {
    if (!open) return;
    if (!moving) { time.value = withTiming(1, { duration: calm ? 0 : 240 }); return; }
    if (resting) { cancelAnimation(time); return; }
    if (!busy.finger) tick();
    return () => cancelAnimation(time);
  }, [row.at, moving, resting, open]);
  useEffect(() => { if (!resting) go.current(); }, [resting]);

  // A finger that goes sideways takes the row with it. Up and down belongs to the page
  const touch = useCallback((on: boolean) => { busy.finger = on; held.current(on); if (!on) told.current(); else need.current(); }, [busy]), /* Somebody who swipes on before everything is still: now the next one is needed */ need = useRef(() => {}), pulled = useCallback((step: 1 | -1) => swiped.current(step), []), slideNow = useRef(slide); slideNow.current = slide; need.current = () => { if (busy.slides || busy.covers) put(beside(now.current, true)); };
  const onSlide = useCallback((step: 1 | -1) => slideNow.current(step), []), /* Where the finger went down, and from where it counts. Its own way (translationX) begins anew once the row is taken along, and a phone that was busy hands over most of a swipe before that: it would be lost */ began = useSharedValue(0), first = useSharedValue(0), before = useSharedValue(0), ends = useSharedValue({ prev: false, next: false });
  const finger = useMemo(() => Gesture.Pan().enabled(more && open).activeOffsetX([-BEGINS, BEGINS]).failOffsetY([-12, 12]).maxPointers(1)
    .onBegin((e) => { began.value = e.absoluteX; scheduleOnRN(touch, true); })
    .onStart((e) => { /* What it took to begin doesn't count, so nothing jerks. Never more than that */ first.value = began.value + Math.max(-BEGINS, Math.min(BEGINS, e.absoluteX - began.value)); before.value = pos.value; /* It has all but landed: a new turn begins here */ if (Math.abs(pos.value - aim.value) < 0.002) base.value = aim.value; const f = free.value; ends.value = f.at === aim.value ? { prev: f.prev, next: f.next } : { prev: false, next: false }; if (calm) return; cancelAnimation(pos); turns.value = true; there.value = withTiming(0, { duration: GONE * there.value, ...FADES }); })
    .onUpdate((e) => {
      if (calm) return;
      const to = before.value - (e.absoluteX - first.value) / width, least = Math.min(before.value, aim.value - (ends.value.prev ? 1 : 0)), most = Math.max(before.value, aim.value + (ends.value.next ? 1 : 0)), at = Math.max(least, Math.min(most, to));
      pos.value = at;
      // One that isn't there yet: only the picture gives way a little
      pull.value = Math.max(-60, Math.min(60, (at - to) * width * PULL));
    })
    .onEnd((e) => {
      const step = lands(e.absoluteX - first.value, e.velocityX, width), may = step === 1 ? ends.value.next : step === -1 && ends.value.prev;
      if (calm) { if (step) scheduleOnRN(pulled, step); return; }
      pull.value = withTiming(0, { duration: 240 }); turns.value = false; stands.value = Date.now() + LANDS;
      if (step && may) { aim.value += step; free.value = { at: aim.value, prev: false, next: false }; scheduleOnRN(onSlide, step); }
      pos.value = withSpring(aim.value, { duration: 340, dampingRatio: 1, overshootClamping: true, velocity: -e.velocityX / width }, (end) => { if (end) scheduleOnRN(slideEnd); });
      if (step && !may) scheduleOnRN(pulled, step);
      speak();
    })
    .onFinalize((_, went) => {
      // Taken away in the middle, by a call or by the page: it goes back to its place
      if (turns.value) { turns.value = false; stands.value = Date.now() + LANDS; speak(); }
      if (!went && pos.value !== aim.value && !calm) { pull.value = withTiming(0, { duration: 200 }); pos.value = withSpring(aim.value, { duration: 340, dampingRatio: 1 }, (end) => { if (end) scheduleOnRN(slideEnd); }); }
      scheduleOnRN(touch, false);
    }), [more, open, calm, width]);

  // The place of the words. It is as high as the longest of all needs it, so the page under it never moves
  const aside = pad ? edge : edge + 4, inner = useMemo<ViewStyle>(() => (wide ? { alignItems: 'flex-start', alignSelf: 'flex-start', maxWidth: words.most } : { alignItems: 'center', alignSelf: 'center', width: '100%', maxWidth: 460 }), [wide, words.most]);
  const size = `${window.width} ${window.fontScale}`, small = useMemo(() => ({ size, words: 0, row: SIZE.buttonBig + (pad ? 22 : 18) }), [size, pad]), [grown, setGrown] = useState(small), g = grown.size === size ? grown : small, grow = useCallback((k: 'words' | 'row', to: number) => setGrown((o) => { const p = o.size === size ? o : small; return to > p[k] + 0.5 ? { ...p, [k]: to } : p; }), [size, small]);
  const high = Math.max(least, Math.ceil(top + g.words + g.row + end)), [boxes, setBoxes] = useState<Record<string, { w: number; h: number }>>({}), boxed = useCallback((k: string, w: number, h: number) => setBoxes((b) => (b[k]?.w === w && b[k]?.h === h ? b : { ...b, [k]: { w, h } })), []), viewer = me.role === 'viewer', gone = useMemo(() => new Map(all.filter((t) => poor.has(t.id)).map((t) => [t.id, { ...t, hasBackdrop: false }])), [all, poor]);
  const rowHigh = useCallback((h: number) => grow('row', h), [grow]), stage = useAnimatedStyle(() => ({ opacity: Math.min(1, came.value * 1.25) })), bones = useAnimatedStyle(() => ({ opacity: Math.min(1, (1 - came.value) * 5) }));
  // As long as they aren't there nothing of them can be pressed, by a finger or by a screen reader
  const hush = useAnimatedStyle(() => ({ opacity: there.value, pointerEvents: turns.value || whose.value !== aim.value || there.value < 0.5 ? ('none' as const) : ('box-none' as const) })), mute = useAnimatedProps(() => { const off = turns.value || whose.value !== aim.value || there.value < 0.5; return { accessibilityElementsHidden: off, importantForAccessibility: off ? ('no-hide-descendants' as const) : ('auto' as const) }; });
  const active = card(row.who[row.at]!) ?? all[0]!, chosen = card(row.who[row.wish ?? row.at]!) ?? active;
  return (
    <Opens to={page(active.id)} before={() => prepare(active.id)}>{(read) => <View accessibilityLabel="Featured" style={{ height: high, marginHorizontal: -edge }}>
      {!open && <Early of={active} />}
      {bare && <Quiet style={bones} high={high} />}
      <Twins of={all} viewer={viewer} side={aside} inner={inner} onHigh={grow} />
      <GestureDetector gesture={finger}>
        <Animated.View collapsable={false} needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, stage]}><Lifts shape={{ high }}><View collapsable={false} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <Stretch high={high}>{drawn.map((n) => { const id = row.who[n]!, t = gone.get(id) ?? card(id), k = key(row, n), b = boxes[k]; return t && <Scene key={k} k={k} first={n === 0} of={t} n={n} high={high} at={slotOf(n)} pos={pos} base={base} pull={pull} width={width} side={side} wide={wide} pad={pad} end={end} boxW={b?.w} boxH={b ? b.h + g.row : 0} say={say} miss={miss} />; })}</Stretch>
          <OnPicture><Animated.View needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, hush]} animatedProps={mute}>
            {drawn.map((n) => { const t = card(row.who[n]!), k = key(row, n); return t && <Spoken key={k} k={k} of={t} over={said(t, viewer)} n={n} here={n === row.at} at={slotOf(n)} whose={whose} side={aside} foot={end + g.row} inner={inner} onBox={boxed} say={say} />; })}
            <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: end, paddingHorizontal: aside }}><View style={inner}><Can of={active} onRead={read} after={busy.slides ? 'unseen' : still ? 80 : LEAVE + 40 + STEP * 3} hidden={!open} onHigh={rowHigh} onPlaced={onPlaced} /></View></View>
          </Animated.View></OnPicture>
          {more && (
            <View accessibilityRole="tablist" style={{ position: 'absolute', left: 0, right: 0, bottom: flat ? 24 : pad ? 84 : by(48, 30), flexDirection: 'row', justifyContent: 'center' }}>
              {all.map((x) => <Press key={x.id} role="tab" label={`Show ${x.name}`} state={{ selected: x.id === chosen.id }} onPress={() => wish(want(now.current, x.id), 0)}><Dot on={x.id === chosen.id} time={time} /></Press>)}
            </View>
          )}
        </View></Lifts></Animated.View>
      </GestureDetector>
    </View>}</Opens>
  );
}

/** The first one goes before the many covers under it, which would hold the line for seconds. Nothing of this is seen. */
function Early({ of: t }: { of: TitleCard }) {
  const at = encodeURIComponent(t.id);
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', opacity: 0 }}>{t.hasLettering && <Image source={lettering(t.id, inks.of(t.id) === 'white')} priority="high" style={{ width: 8, height: 8 }} />}{t.hasPoster && <Image source={art(`/art/${at}/poster`)} priority="high" style={{ width: 8, height: 8 }} />}</View>;
}

/** Until the first one is there: the same quiet shape as while the page itself waits (kit/Bones.tsx). */
function Quiet({ high, style }: { high: number; style: StyleProp<AnimatedStyle<ViewStyle>> }) {
  const c = useColours(), breath = useBreath();
  return <Animated.View pointerEvents="none" accessible accessibilityRole="progressbar" accessibilityLabel="Loading" style={[StyleSheet.absoluteFill, style]}><Animated.View style={breath}><Blend colors={[c.fill2, c.fill2, veil(c.ground, 0)]} locations={[0, 0.6, 1]} style={{ height: high }} /></Animated.View></Animated.View>;
}

/** The one that is seen is longer and fills up while its time passes. */
function Dot({ on, time }: { on: boolean; time: SharedValue<number> }) {
  const calm = useCalm(), pad = usePad(), full = useSharedValue(on ? 1 : 0), left = useSharedValue(1), long = useAnimatedStyle(() => ({ width: 8 + 26 * full.value })), white = useAnimatedStyle(() => ({ opacity: full.value, transform: [{ translateX: -34 + 34 * left.value }] }));
  useEffect(() => { full.value = withTiming(on ? 1 : 0, { duration: calm ? 0 : 360, easing: SOFTLY }); }, [on, calm, full]);
  // Whoever goes keeps what it had
  useAnimatedReaction(() => time.value, (now) => { if (on) left.value = now; });
  return (
    <View style={{ height: 44, paddingHorizontal: pad ? 8 : 4, justifyContent: 'center' }}>
      <Animated.View style={[{ height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,.56)' }, long]}>
        <Animated.View style={[{ width: 34, height: 8, borderRadius: 4, backgroundColor: '#fff' }, white]} />
      </Animated.View>
    </View>
  );
}

/** What it is, in one line with dots between. stars goes last. */
function Facts({ children, wide, stars, age }: { children: (string | null | undefined | false | 0)[]; wide: boolean; stars?: number | null; /** Its small sign is the last one */ age?: AgeRating | null }) {
  // With large text each piece has a line of its own, and a dot stays with what is before it
  const pad = usePad(), large = useLarge(), kind = pad ? 'body' as const : 'small' as const, all = children.filter(Boolean) as string[], last = all.length - (stars != null ? 0 : 1), dot = <T kind={kind} style={{ marginHorizontal: 8 }}>·</T>, sign = signOf(age);
  return (
    <View accessible accessibilityLabel={[...all, sign?.aloud, stars != null && `${stars.toFixed(1)} out of 10`].filter(Boolean).join(', ')} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: wide ? 'flex-start' : 'center' }}>
      {all.map((x, i) => <View key={x} style={{ flexDirection: 'row', flexShrink: 1 }}>{!large && i > 0 && dot}<T kind={kind} num center={!wide} style={{ fontWeight: '500', flexShrink: 1 }}>{x}</T>{large && i < last && dot}</View>)}
      {stars != null && <View style={{ flexDirection: 'row', alignItems: 'center' }}>{!large && all.length > 0 && dot}<Icon name="star" size={pad ? 16 : 14} color="#fff" solid grows /><T kind={kind} num style={{ fontWeight: '500', marginLeft: 4 }}>{stars.toFixed(1)}</T></View>}
      {sign && <View style={{ marginLeft: 8 }}><SmallSigns of={[sign]} ink="#fff" /></View>}
    </View>
  );
}

/** The same on a tablet, in two pieces: the second goes to a line of its own when both don't fit, and the dot before it is cut off there. */
function Two({ of, stars, age }: { of: (string | null | undefined | false | 0)[][]; stars?: number | null; age?: AgeRating | null }) {
  const pieces = of.map((x) => x.filter(Boolean) as string[]), dot = <T style={{ width: 20, textAlign: 'center' }}>·</T>, words = { fontWeight: '500', flexShrink: 1 } as const, sign = signOf(age);
  return (
    <View accessible accessibilityLabel={[...pieces.flat(), sign?.aloud, stars != null && `${stars.toFixed(1)} out of 10`].filter(Boolean).join(', ')} style={{ overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 2, marginLeft: -20 }}>
        {pieces.map((all, n) => (
          <View key={n} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', flexShrink: 1 }}>
            {all.map((x) => <View key={x} style={{ flexDirection: 'row', flexShrink: 1 }}>{dot}<T num style={words}>{x}</T></View>)}
            {n === 0 && sign && <View style={{ marginLeft: 10 }}><SmallSigns of={[sign]} ink="#fff" /></View>}
            {n === pieces.length - 1 && stars != null && <View style={{ flexDirection: 'row', alignItems: 'center' }}>{dot}<Icon name="star" size={16} color="#fff" solid grows /><T num style={{ fontWeight: '500', marginLeft: 4 }}>{stars.toFixed(1)}</T></View>}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Watching it comes first when it is here. Without anything to do, "Read more" is the main button. */
function useCan(t: TitleCard, onRead?: () => void) {
  const me = usePerson(), at = here(t), can = useActions(t.id, false), p = usePlayTitle(t.id, at), play = usePlay(), read = !at && !!can.ask && (!can.ask.mayAsk || (!!can.ask.request && can.ask.mine && !runs(me)));
  return { read, waits: can.waits || (at && p.isPending), main: at ? { label: verb(p.data), icon: 'play' as const, onPress: () => play(t.id, plays(p.data)) } : read ? { label: 'Read more', icon: undefined, onPress: onRead } : can.all[0] };
}
/** Asks for the words of the buttons before their title is seen. */
function Knows({ of, onReady }: { of: TitleCard; onReady: () => void }) {
  const { waits } = useCan(of);
  useEffect(() => { if (!waits) onReady(); }, [waits]);
  return null;
}

/** The buttons stay where they are while everything around them changes, and before anybody sees them (hidden) they are there at once, and so they are while a finger has turned to another title ('unseen'). Only the word in the main one does, and then its width goes with it. after: when the new word comes. onPlaced: whether all of them have their place and their width. onRead: opens its page. */
function Can({ of: t, onRead, after: wait, hidden, onHigh, onPlaced }: { of: TitleCard; onRead: () => void; after: number | 'unseen'; hidden: boolean; onHigh: (high: number) => void; onPlaced: (is: boolean) => void }) {
  const { main, read, waits } = useCan(t, onRead), calm = useCalm(), wide = useWide(), pad = usePad(), high = pad ? 48 : 52, shown = useRef(main), [tall, setTall] = useState(high), x = useSharedValue(0), w = useSharedValue(0), info = useSharedValue(0), mainOn = useSharedValue(0), infoOn = useSharedValue(0), soft = { duration: calm ? 0 : 280, easing: SOFTLY };
  if (main) shown.current = main;
  const said = main ?? shown.current, has = !!main;
  // Neither of them is seen before it is known how wide it is and where: a slow phone would show a circle with half a word in it
  const on = () => { const m = measured.current; mainOn.value = withTiming(has && m.main ? 1 : 0, { duration: 200, ...FADES }); infoOn.value = withTiming(!read && m.info ? 1 : 0, { duration: 200, ...FADES }); onPlaced(!waits && (!has || m.main) && (read || m.info)); };
  useEffect(on, [has, read, waits]);
  const put = (to: SharedValue<number>, v: number, first: boolean) => { to.value = first || hidden || wait === 'unseen' ? v : withDelay(calm ? 0 : wait, withTiming(v, soft)); };
  const mainAt = useAnimatedStyle(() => ({ width: w.value, opacity: mainOn.value, transform: [{ translateX: x.value }] })), infoAt = useAnimatedStyle(() => ({ opacity: infoOn.value, transform: [{ translateX: info.value }] })), measured = useRef({ main: false, info: false });
  return (
    <View onLayout={(e) => onHigh(e.nativeEvent.layout.height + (pad ? 22 : 18))} style={{ minHeight: SIZE.buttonBig, alignSelf: 'stretch', marginTop: pad ? 22 : 18, justifyContent: 'center' }}>
      {/* This row isn't seen. It says where the two belong */}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: 0, flexDirection: 'row', alignItems: 'center', justifyContent: wide ? 'flex-start' : 'center', gap: 12 }}>
        {main && <View onLayout={(e) => { const l = e.nativeEvent.layout, first = !measured.current.main; measured.current.main = true; put(x, l.x, first); put(w, l.width, first); setTall(Math.max(high, Math.round(l.height))); if (first) on(); }} style={{ minWidth: wide ? 176 : 232, flexShrink: 1 }}><Button main big wide height={high} icon={main.icon}>{main.label}</Button></View>}
        {!read && <View onLayout={(e) => { const first = !measured.current.info; measured.current.info = true; put(info, e.nativeEvent.layout.x, first); if (first) on(); }} style={{ width: high, height: high }} />}
      </View>
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: 'center' }]}>
        {said && <Animated.View pointerEvents={has ? 'auto' : 'none'} style={[{ position: 'absolute', left: 0 }, mainAt]}><Button main big wide turns={wait} height={tall} icon={said.icon} label={`${said.label}. ${t.name}`} onPress={said.onPress}>{said.label}</Button></Animated.View>}
        <Animated.View pointerEvents={read ? 'none' : 'auto'} accessibilityElementsHidden={read} importantForAccessibility={read ? 'no-hide-descendants' : 'auto'} style={[{ position: 'absolute', left: 0 }, infoAt]}><Button round big height={high} icon="info" label={`About ${t.name}`} onPress={onRead} /></Animated.View>
      </View>
    </View>
  );
}
