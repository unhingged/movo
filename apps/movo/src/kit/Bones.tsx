import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, makeMutable, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { LIFT, SIZE, T, useCalm, useColours, useCover, useDark, useEdge, useHeights, usePad, usePane, veil } from '../look';
import { FADES, leaving } from './soft';

/** What is about to stand there: Home with its picture and its rows, a wall of covers, or rows on a card. */
export type Shape = 'home' | 'covers' | 'rows';
/** The shape a page waits in. A page sets it, and a sheet is a page of its own without one, so it only waits with a small sign. */
export const Shaped = createContext<Shape | null>(null);
/** How high the bar of a page with a large title will be. The iPhone says it only once the page is seen, and until then it is a guess that is too low. 0: nothing to say. */
export const Tall = createContext(0);

/** Everything that waits breathes together, so one quiet shape can take the place of another without a step. */
const BREATH = makeMutable(1);
let waiting = 0;
export function useBreath() {
  const calm = useCalm();
  useEffect(() => {
    if (calm) return;
    if (!waiting++) BREATH.value = withDelay(400, withRepeat(withTiming(0.45, { duration: 1600 }), -1, true));
    // Whoever takes its place says so in the same moment
    return () => { waiting--; setTimeout(() => { if (!waiting) { cancelAnimation(BREATH); BREATH.value = 1; } }, 60); };
  }, [calm]);
  return useAnimatedStyle(() => ({ opacity: calm ? 1 : BREATH.value }));
}

const SLOW = 6000;
/** The shape of a page while movo answers, as in prototype/demo/phone-states.js. It comes after a moment, so that a quick answer isn't preceded by a flash, and says so when it takes long. */
export function Bones({ like, columns = 3 }: { like: Shape; /** For covers: as many as will stand side by side */ columns?: number }) {
  const calm = useCalm(), c = useColours(), dark = useDark(), edge = useEdge(), by = useHeights(), { width, height } = usePane(), on = useSharedValue(0), [slow, setSlow] = useState(false), breath = useBreath(), /* What has come is under it already */ leave = leaving(200), came = useAnimatedStyle(() => ({ opacity: on.value }));
  useEffect(() => { on.value = withDelay(180, withTiming(1, { duration: 220, ...FADES }), ReduceMotion.Never); }, [calm]);
  useEffect(() => { const n = setTimeout(() => setSlow(true), SLOW); return () => clearTimeout(n); }, []);
  const bar = (wide: number | `${number}%`, high = 13) => <Animated.View style={[{ width: wide, height: high, borderRadius: 6, backgroundColor: c.fill2 }, breath]} />, block = (wide: number, high: number, round: number) => <Animated.View style={[{ width: wide, height: high, borderRadius: round, backgroundColor: c.fill2 }, breath]} />;
  const cover = useCover(), wide = usePad() ? 124 : cover, head = (first?: boolean) => <View style={{ marginTop: first ? 4 : 22, marginBottom: 12, marginHorizontal: 4 }}>{bar(150, 18)}</View>, gap = SIZE.gap, one = (width - edge * 2 - gap * (columns - 1)) / columns;
  const rows = (n: number) => <View style={{ paddingVertical: 4, borderRadius: SIZE.card, backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>{times(n, (i) => <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14 }}>{block(48, 72, 8)}<View style={{ flex: 1, gap: 9 }}>{bar('62%')}{bar('38%')}</View></View>)}</View>;
  const shelf = <>{head()}<View style={{ flexDirection: 'row', gap: 12, marginHorizontal: -edge, paddingHorizontal: edge + 4, overflow: 'hidden' }}>{times(Math.ceil(width / (wide + 12)), (i) => <View key={i} style={{ width: wide, gap: 9 }}>{block(wide, wide * 1.5, SIZE.poster)}{bar('80%')}{bar('46%')}</View>)}</View></>;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={slow ? 'Loading. This takes longer than usual' : 'Loading'} accessibilityLiveRegion="polite">
      <Animated.View style={came}>
        {like === 'home' ? <><Animated.View style={breath}><LinearGradient colors={[c.fill2, c.fill2, veil(c.ground, 0)]} locations={[0, 0.6, 1]} style={{ height: by(684, 566), marginHorizontal: -edge }} /></Animated.View><Animated.View exiting={leave}>{shelf}{shelf}</Animated.View></>
          : like === 'covers' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, paddingTop: 4 }}>{times(columns * 4, (i) => <View key={i}>{block(one, one * 1.5, SIZE.poster)}</View>)}</View>
          : <>{head(true)}{rows(3)}{head()}{rows(2)}</>}
      </Animated.View>
      {slow && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: Math.round(height * (like === 'home' ? 0.46 : 0.3)), alignItems: 'center' }}><View style={{ maxWidth: '84%', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 26, backgroundColor: c.card, boxShadow: '0 8px 28px rgba(0,0,0,.14)' }}><T kind="smallStrong" center>This takes longer than usual</T></View></View>}
    </View>
  );
}
const times = (n: number, make: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => make(i));
