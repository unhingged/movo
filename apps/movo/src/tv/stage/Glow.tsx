import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { makeMutable, runOnJS, useAnimatedStyle, withTiming, type SharedValue } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { glows, tinted, useLit, type Lit as Colours } from '@/phone/find/lit';
import { FADES, SOFT } from './move';
import { C, HIGH, pt, WIDE } from './pt';
import { Rounds } from './Shade';

const Card = createContext(C.card);
/** On a lighter page a card is lighter still, never a dark hole. */
const RAISED = 'rgba(255,255,255,.08)';
/** What a card on this page is made of: it picks up a little of the light. */
export const useCard = () => useContext(Card);
export function Lit({ of, much, ground = C.ground, children }: { of: string | null | undefined; much: number; /** What the page lies on */ ground?: string; children: ReactNode }) {
  const k = useLit(of), card = useMemo(() => (ground !== C.ground ? RAISED : k ? tinted(glows(k, true, much, ground)[0], true) : C.card), [k, much, ground]);
  return <Card value={card}>{children}</Card>;
}

interface Lamp { key: number; of: string; k: Colours; on: SharedValue<number> }
let count = 0;
const lamp = (of: string, k: Colours, on: number): Lamp => ({ key: ++count, of, k, on: makeMutable(on) });
/**
 * A poster lights the room: its two strongest colours in three round glows, as on the phone (phone/parts/Light.tsx). It stands still while the page scrolls over it.
 * Another poster's light comes while the old one goes, and until its colours are known the old one stays. over: how long that takes
 */
export function Glow({ of, much, ground = C.ground, over = 420 }: { of: string | null | undefined; much: number; ground?: string; over?: number }) {
  const calm = useCalm(), k = useLit(of), [all, set] = useState<Lamp[]>(() => (of && k ? [lamp(of, k, 1)] : [])), lit = useRef(all), long = useRef(over);
  long.current = calm ? 200 : over;
  useEffect(() => {
    const was = lit.current, top = was.at(-1), time = { duration: long.current, easing: SOFT, reduceMotion: FADES };
    if (k === undefined && of) return;
    if (k ? top?.of === of : !was.length) return;
    const next = k && of ? lamp(of, k, 0) : null, now = next ? [...was, next] : was;
    was.forEach((x) => { x.on.value = withTiming(0, time); });
    lit.current = now; set(now);
    if (next) next.on.value = withTiming(1, time, (done) => { 'worklet'; if (done) runOnJS(alone)(next.key); });
  }, [of, k]);
  const alone = (key: number) => { const now = lit.current.filter((x) => x.key >= key); lit.current = now; set(now); };
  return <>{all.map((x) => <Lamps key={x.key} k={x.k} on={x.on} much={much} ground={ground} />)}</>;
}
function Lamps({ k, on, much, ground }: { k: Colours; on: SharedValue<number>; much: number; ground: string }) {
  const [one, two] = glows(k, true, much, ground), seen = useAnimatedStyle(() => ({ opacity: on.value }));
  return (
    <Animated.View needsOffscreenAlphaCompositing pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, seen]}>
      <Rounds of={[{ colour: one, most: 1, x: 0.3, y: 0.04, rx: 0.74, ry: 0.82 }, { colour: two, most: 1, x: 0.96, y: -0.06, rx: 0.7, ry: 0.9 }, { colour: two, most: 0.55, x: 0.6, y: 1.08, rx: 0.6, ry: 0.6 }]} style={{ width: pt(WIDE), height: pt(HIGH) }} />
    </Animated.View>
  );
}
