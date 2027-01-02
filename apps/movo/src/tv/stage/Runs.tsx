/* One long row with parts of its own, like the seasons of a series. What stands where: laid.ts. It only draws what is near, and when it runs far it draws the place it runs to before it goes. */
import { createContext, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Platform, View } from 'react-native';
import Animated, { cancelAnimation, Easing, scrollTo, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { runOnJS } from 'react-native-worklets';
import { useCalm } from '@/look';
import { LINE, lastHeard } from './focus';
import { drawn, FAR, Long, onWay, wayOf, type Laid } from './laid';
import { FADES } from './move';
import { pt, WIDE } from './pt';
import { useWithin } from './Step';
import { Way } from './Way';

/** However far it is: an Apple TV needs a quarter of a second too. */
const RUNS = { duration: 250, easing: Easing.inOut(Easing.quad) }, OUT = 120, IN = 240;
/** So far beside the screen everything is drawn. little: while a page is coming, one more on each side is enough. */
const BESIDE = { little: 300, full: 1130 }, CALM = 600;
/** Over and under what stands in it, inside of it: what is chosen grows into that. */
const HEAD = 16, FOOT = 18;

/** What one can do with the row from outside. */
export interface Runs { /** It runs there, and this one stands at its left then */ run: (i: number) => void; /** The same at once, when nobody has touched it yet */ stand: (i: number) => void }
const InLong = createContext<Long | null>(null);
/** For the last thing of a row that is shorter than the screen */
const Ends = createContext<((v: ComponentRef<typeof View> | null) => void) | undefined>(undefined);

/** One thing in the row. It says where the row has to stand when it is chosen. i: which one of all. */
export function Slot({ i, onFocus, children }: { i: number; onFocus?: () => void; children: ReactNode }) {
  const way = useContext(InLong)!, ends = useContext(Ends), p = way.laid.all[i]!, at = useSyncExternalStore(way.hear, () => p.x - way.to(i));
  return <View ref={i === way.laid.all.length - 1 ? ends : undefined} collapsable={false} {...{ scrollSnapOffset: pt(at) }} onFocus={() => { way.go(i); onFocus?.(); }} style={{ position: 'absolute', left: pt(p.x), top: pt(HEAD), width: pt(p.wide) }}>{children}</View>;
}

/** of: where everything stands. It has to be the same object as long as nothing of that changed. begins: this one stands at its left from the start. high: how high the things in it are. draw: what is drawn of one part: the first and the last place of each stretch that is near, one after the other. */
export function LongRow({ of: laid, begins, high, label, few: little, runs, draw }: { of: Laid; begins: number; high: number; label: string; few?: boolean; runs: RefObject<Runs | null>; draw: (part: number, near: number[]) => ReactNode }) {
  const calm = useCalm(), [way] = useState(() => new Long(laid, begins)), [start] = useState(() => ({ x: pt(way.now), y: 0 })), list = useAnimatedRef<Animated.ScrollView>(), [few, setFew] = useState(!!little), [, again] = useState(0);
  /** Where it stands, and for a moment also where it is going */
  const [at, setAt] = useState<[number, number][]>(() => [[way.now, way.now]]), wants = useRef<number | null>(null), rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  const from = useSharedValue(0), to = useSharedValue(0), part = useSharedValue(-1), seen = useSharedValue(1), covers = useAnimatedStyle(() => ({ opacity: seen.value })), most = pt(FAR);
  useAnimatedReaction(() => part.value, (is, was) => { if (is >= 0 && is !== was) scrollTo(list, onWay(from.value, to.value, is, most), 0, false); });
  // Whoever comes into it while it only wants to go stays where they are
  const within = useWithin((on) => { way.enter(on); if (on) wants.current = null; });
  if (Platform.OS === 'ios') way.pull = (x) => list.current?.scrollTo({ x: pt(x), animated: true });
  way.stands = () => { clearTimeout(rest.current); cancelAnimation(part); setAt([[way.now, way.now]]); if (few) startTransition(() => setFew(false)); };
  // Something before what one sees became wider or narrower: the row goes with it, and nobody sees that
  const moved = useRef(0);
  if (way.laid !== laid) moved.current += way.lays(laid);
  useLayoutEffect(() => { if (!moved.current) return; moved.current = 0; list.current?.scrollTo({ x: pt(way.now), animated: false }); setAt([[way.now, way.now]]); }, [laid]);

  const rests = useCallback(() => { clearTimeout(rest.current); const look = () => { const left = CALM - (Date.now() - lastHeard()); if (left > 0) rest.current = setTimeout(look, left); else startTransition(() => setAt([[way.now, way.now]])); }; rest.current = setTimeout(look, CALM); }, []);
  /** Where it is this moment. It can still be on its way to the season before */
  const stood = () => (part.value > 0 && part.value < 1 ? onWay(from.value, to.value, part.value, most) / pt(1) : way.now);
  const jump = useCallback((x: number) => { way.put(x); list.current?.scrollTo({ x: pt(x), animated: false }); }, []);
  const goes = useCallback(() => {
    const i = wants.current;
    wants.current = null;
    if (i === null) return;
    const was = stood(), x = way.rests(i), stands = way.stands;
    // What it leaves stays drawn until nothing moves any more
    way.stands = undefined;
    if (calm) { seen.value = withTiming(0.02, { duration: OUT, reduceMotion: FADES }, (ok) => { 'worklet'; if (ok) runOnJS(jump)(x); }); seen.value = withDelay(OUT + 20, withTiming(1, { duration: IN, reduceMotion: FADES }), FADES); }
    else { from.value = pt(was); to.value = pt(x); part.value = 0; part.value = withTiming(1, RUNS); way.put(x); }
    way.stands = stands;
    rests();
  }, [calm]);
  useEffect(() => {
    if (wants.current === null) return;
    // After the picture in which it was drawn, so that nothing of it falls into its way
    let two = 0; const one = requestAnimationFrame(() => { two = requestAnimationFrame(goes); });
    return () => { cancelAnimationFrame(one); cancelAnimationFrame(two); };
  }, [at]);
  runs.current = useMemo(() => ({
    run: (i) => { wants.current = i; const x = way.rests(i), was = stood(); setAt([[way.now, way.now], [was, was], ...wayOf(was, x)]); },
    stand: (i) => { const x = way.rests(i); if (x === way.now) return; jump(x); again((n) => n + 1); },
  }), []);
  // What lies further away is made when the page has come and nobody has pressed anything for a moment
  useEffect(() => { if (!few) return; let wait: ReturnType<typeof setTimeout>; const look = () => { const left = CALM - (Date.now() - lastHeard()); if (left > 0) wait = setTimeout(look, left); else startTransition(() => setFew(false)); }; wait = setTimeout(look, 2 * CALM); return () => clearTimeout(wait); }, [few]);
  useEffect(() => () => clearTimeout(rest.current), []);

  const near = drawn(laid, at, few ? BESIDE.little : BESIDE.full), parts = new Map<number, number[]>();
  for (const [a, b] of near) for (let i = a; i <= b;) { let k = i; const of = laid.all[i]!.of; while (k < b && laid.all[k + 1]!.of === of) k++; parts.set(of, [...(parts.get(of) ?? []), i, k]); i = k + 1; }
  // A short row leaves the right side of the screen empty. Whoever comes past there gets to its last one, and not over it into the row after
  const [last, setLast] = useState<ComponentRef<typeof View> | null>(null), free = laid.ends < WIDE - 40;
  return (
    <InLong value={way}><Animated.View collapsable={false} {...LINE} onFocus={within.onFocus} onBlur={within.onBlur} style={covers}>
      <Ends value={free ? setLast : undefined}>
        <Animated.ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} contentOffset={start} snapToAlignment={'item' as never} removeClippedSubviews={false} accessibilityLabel={label} style={{ overflow: 'visible' }}>
          <View style={{ width: pt(laid.ends + 40), height: pt(HEAD + high + FOOT) }}>{[...parts].map(([of, x]) => draw(of, x))}</View>
        </Animated.ScrollView>
      </Ends>
      {free && <Way to={last} style={{ position: 'absolute', left: pt(laid.ends + 20), right: 0, top: pt(HEAD), bottom: pt(FOOT) }} />}
    </Animated.View></InLong>
  );
}
