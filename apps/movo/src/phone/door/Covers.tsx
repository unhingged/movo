import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useContext, useEffect, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, makeMutable, useAnimatedStyle, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Poster } from '@/kit';
import { coming } from '@/kit/soft';
import { mix, Side, SIZE, useCalm, useColours, useRoomy, veil } from '@/look';
import { columnsOf, coverAt, FAINT, GAP, rowsOf, sideOf } from './places';

/* The covers behind the door, as in prototype/demo/door.css: whole on the first page of a phone, faint behind every step, and at the left of all of them on a tablet.
   They are eight films that don't exist, drawn for movo. Somebody who isn't signed in sees nothing of the home they are at the door of, and the app asks nobody for them. */
const OWN: number[] = [require('../../../assets/door/the-long-thaw.jpg'), require('../../../assets/door/kite-season.jpg'), require('../../../assets/door/glass-harbour.jpg'), require('../../../assets/door/night-ferry.jpg'), require('../../../assets/door/the-orchard-keepers.jpg'), require('../../../assets/door/low-orbit.jpg'), require('../../../assets/door/seventh-floor.jpg'), require('../../../assets/door/every-third-tuesday.jpg')];
const HIDDEN = { pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/** Down and up again, in thousandths of a second. So slow that nobody waits for it. */
const ROUND = 84_000;
/** One clock for the covers of every page, so on each step they are where they were on the one before. It stands with less movement, and while nobody has covers. */
const tide = makeMutable(0);
let watched = 0;
function useTide() {
  const calm = useCalm();
  useEffect(() => {
    if (calm) return;
    if (!watched++) { tide.value %= 1; tide.value = withRepeat(withTiming(tide.value + 1, { duration: ROUND, easing: Easing.linear }), -1); }
    return () => { if (!--watched) cancelAnimation(tide); };
  }, [calm]);
}

interface ColumnProps { x: number; rows: number; one: number; gap: number; /** How far it goes, and where to */ far: number; /** The ids of films of the household, once somebody is in */ films?: string[] }
const Column = memo(function Column({ x, rows, one, gap, far, films }: ColumnProps) {
  const c = useColours(), goes = useAnimatedStyle(() => { const p = (1 - Math.cos(tide.value * 2 * Math.PI)) / 2; return { transform: [{ translateY: far * (x % 2 ? 1 - p : p) }] }; });
  return (
    <Animated.View style={[{ width: one, gap }, goes]}>
      {Array.from({ length: rows }, (_, y) => (
        <View key={y} style={{ width: one, height: one * 1.5, borderRadius: SIZE.poster, overflow: 'hidden', backgroundColor: c.fill }}>
          <Image source={OWN[coverAt(x, y, OWN.length)]} contentFit="cover" cachePolicy="memory-disk" transition={0} style={StyleSheet.absoluteFill} />
          {!!films?.length && <Animated.View entering={coming(700, (x + y) * 60)} style={StyleSheet.absoluteFill}><Poster id={films[coverAt(x, y, films.length)]!} title="" quiet /></Animated.View>}
        </View>
      ))}
    </Animated.View>
  );
});

/** On a phone. high: how far down they reach. faint: behind a step, where they are gone before the words need the room. */
export const Reel = memo(function Reel({ high, faint }: { high: number; faint?: boolean }) {
  const { width } = useWindowDimensions(), c = useColours(), n = columnsOf(width), one = (width - 2 * GAP.phone - GAP.phone * (n - 1)) / n, stops = FAINT(high);
  useTide();
  return (
    <View {...HIDDEN} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: high, overflow: 'hidden', flexDirection: 'row', alignItems: 'flex-end', gap: GAP.phone, paddingHorizontal: GAP.phone }}>
      {Array.from({ length: n }, (_, x) => <Column key={x} {...{ x, one }} rows={rowsOf(high, one, GAP.phone, 56)} gap={GAP.phone} far={56} />)}
      {faint ? <LinearGradient colors={stops.map(([, a]) => veil(c.ground, a)) as [string, string, ...string[]]} locations={stops.map(([at]) => at) as [number, number, ...number[]]} style={StyleSheet.absoluteFill} />
        : <LinearGradient colors={[c.ground, c.ground, veil(c.ground, 0.65), veil(c.ground, 0), c.ground]} locations={[0, 58 / high, 92 / high, 0.5, 1]} style={StyleSheet.absoluteFill} />}
    </View>
  );
});

/** At the left of a tablet, and it stays there from step to step. films: what is at home, for somebody who is in. */
const Wall = memo(function Wall({ width, films }: { width: number; films?: string[] }) {
  const { height } = useWindowDimensions(), { top } = useSafeAreaInsets(), c = useColours(), ground = mix(c.label, c.ground, 0.07), n = width < 380 ? 2 : 3, one = (width - GAP.pad * (n + 1)) / n;
  useTide();
  return (
    <View {...HIDDEN} style={{ width, overflow: 'hidden', flexDirection: 'row', alignItems: 'flex-start', gap: GAP.pad, padding: GAP.pad, backgroundColor: ground }}>
      {Array.from({ length: n }, (_, x) => <Column key={x} {...{ x, one, films }} rows={rowsOf(height, one, GAP.pad, 120)} gap={GAP.pad} far={-120} />)}
      {/* The clock of an iPad stands up here, and it has to be read on every cover */}
      {top > 0 && <LinearGradient colors={[veil(ground, 0.94), veil(ground, 0.8), veil(ground, 0)]} locations={[0, 0.55, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: top + 26 }} />}
    </View>
  );
});

/** A page of the door on a tablet: covers at the left, and what is in here at the right. On a phone, in a narrow window and with very large text it is only what is in here. The page is never built anew when that changes. */
export function Beside({ films, children }: { films?: string[]; children: ReactNode }) {
  const { width } = useWindowDimensions(), roomy = useRoomy(), wall = roomy ? sideOf(width) : 0, c = useColours();
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.ground }}>
      {wall > 0 && <Wall width={wall} films={films} />}
      <Side value={wall}><View style={{ flex: 1, overflow: 'hidden' }}>{children}</View></Side>
    </View>
  );
}
export const useBesideCovers = () => useContext(Side) > 0;

export const Faint = () => <Reel faint high={Math.round(useWindowDimensions().height * 0.627)} />;
/** Around every step on a phone. The first page has covers of its own. */
export function Behind({ first, children }: { first: boolean; children: ReactNode }) {
  const beside = useBesideCovers();
  return <View style={{ flex: 1 }}>{!first && !beside && <Faint />}{children}</View>;
}
