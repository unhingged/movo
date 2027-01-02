import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Poster } from '@/kit';
import { useCalm } from '@/look';
import { DEEP } from '@/phone/find/colour';
import { deepOf, useLit } from '@/phone/find/lit';
import { HIGH, pt } from './pt';
import { Rounds, Shade } from './Shade';
import { NIGHT } from './sizes';
import { Shot, type Pictured } from './Star';

/** The dark that lies on every picture at the top of Home, whatever its colours are. */
const DARK = '#04060a';

/** The picture of a title over the whole screen, at the top of Home. moves: it comes slowly closer, for a title that has no film of itself. */
export function Wall({ of: t, moves }: { of: Pictured; moves?: boolean }) {
  const calm = useCalm(), k = useLit(t.id, t.hasPoster), deep = k ? deepOf(k) : DEEP, near = useSharedValue(0), goes = moves && !calm;
  useEffect(() => { if (goes) near.value = withTiming(1, { duration: NIGHT.closer.long, easing: Easing.bezier(0.3, 0.1, 0.5, 1) }); return () => cancelAnimation(near); }, [goes]);
  const closer = useAnimatedStyle(() => ({ transform: [{ translateX: `${-0.6 * near.value}%` }, { translateY: `${-0.8 * near.value}%` }, { scale: 1 + NIGHT.closer.by * near.value }] }));
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <View style={{ height: pt(HIGH), overflow: 'hidden', backgroundColor: deep }}><Animated.View style={closer}><Shot of={t} high={HIGH} from={24} /></Animated.View></View>
      {!t.hasBackdrop && <View style={{ position: 'absolute', right: pt(60), top: pt(97.5), borderRadius: pt(8), boxShadow: `0 ${pt(30)}px ${pt(54)}px ${pt(-20)}px rgba(8,9,12,.7)` }}><Poster id={t.id} title={t.name} quiet none={!t.hasPoster} round={pt(8)} style={{ width: pt(230) }} /></View>}
    </View>
  );
}
/** Dark from above, from the left and from below, over whatever is shown: the sign of the menu, the words and the first row stand on it. */
export const Night = () => (
  <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: pt(HIGH) }}>
    <Shade colour={DARK} stops={[[NIGHT.above.most, 0], [0, 1]]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: pt(NIGHT.above.high) }} />
    <Shade colour={DARK} stops={[[NIGHT.left.most, 0], [0, NIGHT.left.to]]} side style={StyleSheet.absoluteFill} />
    <Shade colour={DARK} stops={NIGHT.below} style={StyleSheet.absoluteFill} />
  </View>
);
/** What the words bring with them. It fills what holds it, and that reaches past the words: DUSK says how far, so none of it is cut off. */
export const Dusk = () => <Rounds of={[{ colour: DARK, most: 0.6, mid: [0.32, 0.52], x: 0.21, y: 0.5, rx: 0.543, ry: 0.495 }]} style={StyleSheet.absoluteFill} />;
/** The same once more for a very bright picture, and it reaches to where the lines end. How much of it there is, is said by bright.ts. home: over the picture at the top of Home, which has less dark of its own there */
export const Deeper = ({ home }: { home?: boolean }) => <Rounds of={[{ colour: DARK, most: home ? 0.64 : 0.45, flat: 0.5, x: 0.263, y: 0.5, rx: 0.737, ry: 0.495 }]} style={StyleSheet.absoluteFill} />;
/** Behind the small signs of a title where they go on past the words, and only on a bright picture. How much of it there is, is said by bright.ts. long: so far they go on, and as far as that it's as dark as in its middle */
export const Beside = ({ long }: { long: number }) => <Rounds of={[{ colour: DARK, most: 1, flat: Math.max(0.3, long / (long + BESIDE.before + BESIDE.after)), x: 0.5, y: 0.5, rx: 0.5, ry: 0.5 }]} style={StyleSheet.absoluteFill} />;
/** Behind what stands at the right of a page, and only on a bright picture. It reaches so far past that on each side. */
export const Besides = () => <Rounds of={[{ colour: DARK, most: 0.45, flat: 0.5, x: 0.5, y: 0.5, rx: 0.5, ry: 0.5 }]} style={StyleSheet.absoluteFill} />;
export const BESIDES = { side: 150, high: 110 };
/** How far it goes: from before the end of the words to behind the last sign, and as high as the dark behind the words, so nobody sees a spot. */
export const BESIDE = { before: 170, after: 170, high: 112 };
export const DUSK = { left: -60, right: -271, top: -165, bottom: -205 };
