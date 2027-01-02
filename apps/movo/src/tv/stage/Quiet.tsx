import { Children, createContext, isValidElement, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeOut, Keyframe, runOnJS, scrollTo, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming, type AnimatedRef, type SharedValue } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { last } from './focus';
import { InRoom } from './keep';
import { follow, without, type Kept } from './lines';
import { FADES, FOLDS, LEAVES, PAGE, PATIENCE, PICTURES, SOFT } from './move';
import { C, pt, ROUND, SIDE } from './pt';

/** What was waited for fades in. Not from nothing: the focus of an Apple TV passes over what nobody can see. */
export const COMES = new Keyframe({ 0: { opacity: 0.02 }, 100: { opacity: 1 } }).duration(240).reduceMotion(FADES);
export const GOES = FadeOut.duration(LEAVES).reduceMotion(FADES);
/** What comes to a place that was kept free for it, or that opens for it. */
export function Comes({ now, style, children }: { /** It was known from the start, so it is simply there */ now?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return <Animated.View entering={now ? undefined : COMES} style={style}>{children}</Animated.View>;
}

/** Pictures one sees first on a page that has just come. It waits a moment for them. */
export class Firsts { private open = new Set<object>(); full: (() => void) | null = null; waits(it: object) { this.open.add(it); } has(it: object) { if (this.open.delete(it) && !this.open.size) this.full?.(); } get none() { return !this.open.size; } }
export const First = createContext<Firsts | null>(null);
/** For a picture: call it when it is on the screen, or when there is none. */
export function useFirst(waits: boolean) {
  const all = useContext(First), [it] = useState(() => { const me = {}; if (waits) all?.waits(me); return me; });
  useEffect(() => () => all?.has(it), []);
  return () => all?.has(it);
}
/** A page whose words are there. It fades in as a whole, with the pictures one sees first if they come soon. */
export function Page({ children }: { children: ReactNode }) {
  const [firsts] = useState(() => new Firsts()), seen = useSharedValue(0.02), style = useAnimatedStyle(() => ({ opacity: seen.value }));
  useEffect(() => {
    let come = false;
    const go = () => { if (come) return; come = true; seen.value = withTiming(1, { duration: PAGE, easing: SOFT, reduceMotion: FADES }); };
    if (firsts.none) go(); else { firsts.full = go; const wait = setTimeout(go, PICTURES); return () => clearTimeout(wait); }
  }, []);
  return <First value={firsts}><Animated.View style={style}>{children}</Animated.View></First>;
}

/** All of a page that waited for its words, or one that had them from the start. late: which of the two, and it stays that */
export const Whole = ({ late, children }: { late: boolean; children: ReactNode }) => (late ? <Page>{children}</Page> : <Comes now>{children}</Comes>);

/** The place of something that is still on its way, in its shape and its size. It shows after a moment, so a quick answer isn't preceded by a flash. When it takes long it breathes, and it goes while the thing itself comes. */
export function Quiet({ now, page, style, children }: { /** It takes over from another one, so it doesn't wait */ now?: boolean; /** The whole page is still on its way */ page?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const calm = useCalm(), on = useSharedValue(now ? 1 : 0), at = useSharedValue(1), seen = useAnimatedStyle(() => ({ opacity: on.value * at.value }));
  useEffect(() => { if (!now) on.value = withDelay(page ? PATIENCE : 140, withTiming(1, { duration: 220, reduceMotion: FADES }), FADES); if (!calm) at.value = withDelay(2000, withRepeat(withTiming(0.5, { duration: 1500 }), -1, true)); }, []);
  return <Animated.View pointerEvents="none" exiting={GOES} accessible accessibilityRole="progressbar" accessibilityLabel="Loading" style={style}><Animated.View style={seen}>{children}</Animated.View></Animated.View>;
}
/** Something closes above what is chosen. The page is scrolled back by as much in the same moment, so what somebody looks at stays where it is. */
function Along({ of, from, tall, high }: { of: AnimatedRef<Animated.ScrollView>; from: number; tall: number; high: SharedValue<number> }) {
  useAnimatedReaction(() => high.value, (h) => { scrollTo(of, 0, Math.max(0, from - (tall - h)), false); });
  return null;
}
type Seen = { measureInWindow?: (f: (x: number, y: number, w: number, h: number) => void) => void };
/**
 * A part of a page that comes later or goes away: it opens and closes, and what is under it moves with it instead of jumping. Closing, it still shows what was in it.
 * As long as nothing moves it is only a view of its natural height. While it closes, what is in it stays in the line of things: a picture drawn before the first height is there shows it as it was, and nothing jumps.
 */
export function Fold({ open, fresh, onShut, children }: { open: boolean; /** It wasn't there before, so it opens */ fresh?: boolean; /** It has closed */ onShut?: () => void; children: ReactNode }) {
  const calm = useCalm(), [is, set] = useState<'open' | 'opens' | 'closes' | 'shut'>(open && !fresh ? 'open' : 'shut'), was = useRef(children), room = useContext(InRoom), box = useRef<ComponentRef<typeof View>>(null), [from, setFrom] = useState<number>(), tall = useRef(0), high = useSharedValue(0), seen = useSharedValue(open && !fresh ? 1 : 0), moves = is === 'opens' || is === 'closes';
  if (open) was.current = children;
  const done = (now: 'open' | 'shut') => { set(now); setFrom(undefined); if (now === 'shut') onShut?.(); }, size = (h: number) => {
    if (h > 0) tall.current = h;
    if (is === 'opens' && h > 0 && high.value === 0) { high.value = withTiming(h, { duration: calm ? 0 : FOLDS, easing: SOFT }, (ok) => { 'worklet'; if (ok) runOnJS(done)('open'); }); seen.value = withDelay(calm ? 0 : FOLDS / 3, withTiming(1, { duration: calm ? LEAVES : FOLDS, reduceMotion: FADES }), FADES); }
  };
  useEffect(() => {
    if (open && (is === 'shut' || is === 'closes')) { if (is === 'shut') high.value = 0; set('opens'); if (is === 'closes') { high.value = withTiming(tall.current, { duration: FOLDS, easing: SOFT }, (ok) => { 'worklet'; if (ok) runOnJS(done)('open'); }); seen.value = withTiming(1, { duration: FOLDS, reduceMotion: FADES }); } }
    if (open || (is !== 'open' && is !== 'opens')) return;
    const shuts = () => { high.value = withTiming(0, { duration: calm ? 0 : FOLDS, easing: SOFT }, (ok) => { 'worklet'; if (ok) runOnJS(done)('shut'); }); };
    if (is === 'open') high.value = tall.current;
    set('closes'); seen.value = withTiming(0, { duration: calm ? 0 : LEAVES });
    if (!room?.rolls || !room.far) { shuts(); return; }
    // It may stand above what is chosen by now. Then the page goes along, as soon as it has come to rest itself
    let on = true; let n: ReturnType<typeof setTimeout>;
    const looks = (tries: number) => {
      if (!on) return;
      if (!room.rests && tries) { n = setTimeout(() => looks(tries - 1), 60); return; }
      // What isn't on the page any more never says where it is
      n = setTimeout(() => { if (on) { on = false; shuts(); } }, 200);
      (last.view as Seen | null)?.measureInWindow?.((_x, at) => (box.current as Seen | null)?.measureInWindow?.((_y, y, _w, h) => { if (!on) return; on = false; clearTimeout(n); if (y + h <= at + 1) setFrom(room.far); requestAnimationFrame(shuts); }));
    };
    looks(15);
    return () => { on = false; clearTimeout(n); };
  }, [open]);
  const style = useAnimatedStyle(() => (moves ? { height: high.value, opacity: Math.max(0.02, seen.value) } : { height: 'auto', opacity: 1 }));
  if (is === 'shut') return null;
  return <Animated.View style={style}>{from !== undefined && <Along of={room!.rolls as never} from={from} tall={tall.current} high={high} />}<View ref={box} collapsable={false} onLayout={(e) => size(e.nativeEvent.layout.height)} style={is === 'opens' ? { position: 'absolute', left: 0, right: 0, top: 0 } : undefined}><Going value={is === 'closes'}>{was.current}</Going></View></Animated.View>;
}
/** It is closing: a press doesn't count any more. */
export const Going = createContext(false);
export const useGoing = () => useContext(Going);

/** Things under each other. One that comes opens its place, one that goes closes it, and the others move with that. Every one needs a key. round: what goes around each, with how many stand before it. */
export function Stack({ round = (x) => x, children }: { round?: (x: ReactNode, i: number, n: number) => ReactNode; children: ReactNode }) {
  const now = Children.toArray(children).filter(Boolean).map((it, i) => ({ key: isValidElement(it) && it.key != null ? String(it.key) : `.${i}`, it })), [, draw] = useState(0), kept = useRef<Kept<ReactNode>[] | null>(null);
  kept.current = kept.current ? follow(kept.current, now) : now.map((x) => ({ ...x, open: true, comes: '' }));
  const n = now.length;
  let i = -1;
  return kept.current.map((x) => { if (x.open) i++; return <Fold key={x.key} open={x.open} fresh={x.comes === 'opens'} onShut={() => { kept.current = without(kept.current!, x.key); draw((k) => k + 1); }}>{x.comes === 'fades' ? <Comes>{round(x.it, Math.max(0, i), n)}</Comes> : round(x.it, Math.max(0, i), n)}</Fold>; });
}
/** Something becomes something else at the same place: the old goes, and the new comes. of: what it is now. */
export function Turns({ of, style, children }: { of: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const [first] = useState(of), still = useRef(true);
  if (of !== first) still.current = false;
  return <Animated.View key={of} entering={still.current ? undefined : COMES} exiting={GOES} style={style}>{children}</Animated.View>;
}

/**
 * The place of something that is still on its way, about as high as it will be. high: in points of the drawing. When the thing comes it fades in here, and if it is higher or lower than that, what stands around it moves over softly.
 * It has to be as wide as its place, because it hangs in it while that happens.
 */
export function Late({ ready, high, quiet, style, children }: { ready: boolean; high: number; quiet: ReactNode; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const calm = useCalm(), [known] = useState(ready), [free, setFree] = useState(known), tall = useSharedValue(pt(high)), box = useAnimatedStyle(() => (free ? { height: 'auto' } : { height: tall.value }));
  const loose = () => setFree(true), size = (h: number) => {
    if (Math.abs(h - pt(high)) < 1) { loose(); return; }
    tall.value = withTiming(h, { duration: calm ? 0 : FOLDS, easing: SOFT }, (ok) => { 'worklet'; if (ok) runOnJS(loose)(); });
  };
  if (known) return <View style={style}>{children}</View>;
  return (
    <Animated.View style={[{ alignSelf: 'stretch' }, style, box]}>
      {ready ? <View key="is" onLayout={free ? undefined : (e) => size(e.nativeEvent.layout.height)} style={free ? undefined : { position: 'absolute', left: 0, right: 0, top: 0 }}><Comes>{children}</Comes></View> : <Quiet key="quiet">{quiet}</Quiet>}
    </Animated.View>
  );
}

/** It lies on a picture or on the page */
export const OnDark = createContext(C.fill);
/** A line of words: as wide as they are about, and as high as their line is, so what is under it has its place already. All in points of the drawing. */
export function Said({ wide, high = 22, ink = 0.62, style }: { wide: number; high?: number; /** How much of the line the letters fill */ ink?: number; style?: StyleProp<ViewStyle> }) {
  const colour = useContext(OnDark);
  return <View style={[{ height: pt(high), width: pt(wide), justifyContent: 'center' }, style]}><View style={{ height: pt(high * ink), borderRadius: pt(5), backgroundColor: colour }} /></View>;
}
export function Slab({ wide, high, round = 14, style }: { wide: number; high: number; round?: number; style?: StyleProp<ViewStyle> }) {
  const colour = useContext(OnDark);
  return <View style={[{ width: pt(wide), height: pt(high), borderRadius: pt(round), backgroundColor: colour }, style]} />;
}
const times = (n: number, draw: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => draw(i));

/** The place of a row (Shelf.tsx): its name, and covers with their two lines. */
export function QuietShelf({ width, high, head = 110, gap = 7, foot = 31, under = true, after = 38 }: { width: number; high: number; head?: number; /** Between the words over it and the row */ gap?: number; foot?: number; under?: boolean; after?: number }) {
  return (
    <View style={{ marginHorizontal: -SIDE, paddingHorizontal: SIDE, marginBottom: pt(after) }}>
      <Said wide={head} high={19} style={{ marginBottom: pt(gap) }} />
      <View style={{ flexDirection: 'row', gap: pt(20), height: pt(high + (under ? 8 + foot : 0)) }}>{times(Math.ceil(960 / (width + 20)), (i) => <View key={i}><Slab wide={width} high={high} round={high > width ? ROUND.cover : ROUND.wide} />{under && <View style={{ marginTop: pt(8) }}><Said wide={width * 0.8} high={16} /><Said wide={width * 0.45} high={15} /></View>}</View>)}</View>
    </View>
  );
}
/** The place of a card with lines on it (lists.tsx). */
export function QuietGroup({ lines, head, high = 50, img = [30, 30, 8], after = 30, wide = 880 }: { lines: number; head?: boolean; high?: number; /** The small square or the cover at the left: wide, high, round */ img?: [number, number, number] | null; after?: number; wide?: number }) {
  return (
    <View style={{ marginBottom: pt(after) }}>
      {head && <Said wide={110} high={19} style={{ marginHorizontal: pt(4), marginBottom: pt(7) }} />}
      <View style={{ borderRadius: pt(ROUND.card), backgroundColor: 'rgba(150,156,170,.07)' }}>{times(lines, (i) => (
        <View key={i} style={{ height: pt(high), flexDirection: 'row', alignItems: 'center', gap: pt(12), paddingHorizontal: pt(14) }}>
          {img && <Slab wide={img[0]} high={img[1]} round={img[2]} />}<View><Said wide={Math.min(wide - 120, [220, 180, 250, 200][i % 4]!)} high={19} /><Said wide={Math.min(wide - 160, [150, 190, 120, 170][i % 4]!)} high={15} /></View>
        </View>
      ))}</View>
    </View>
  );
}
/** The place of a wall of covers (Grid.tsx). */
export function QuietCovers({ columns, width, gap, down = 22, rows = 2, foot = true }: { columns: number; width: number; gap: number; down?: number; rows?: number; /** With its name under it */ foot?: boolean }) {
  return <View style={{ gap: pt(down) }}>{times(rows, (r) => <View key={r} style={{ flexDirection: 'row', gap: pt(gap) }}>{times(columns, (i) => <View key={i}><Slab wide={width} high={width * 1.5} round={ROUND.cover} />{foot && <View style={{ marginTop: pt(8) }}><Said wide={width * 0.8} high={16} /><Said wide={width * 0.45} high={15} /></View>}</View>)}</View>)}</View>;
}
