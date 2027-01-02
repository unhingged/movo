import { Image } from 'expo-image';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { art } from '@/api/client';
import { Poster } from '@/kit';
import { useCalm } from '@/look';
import { DEEP } from '@/phone/find/colour';
import { deepOf, useLit } from '@/phone/find/lit';
import { onMeasured, pageUnder } from './bright';
import { FADES } from './move';
import { HIGH, pt, SIDE, WIDE } from './pt';
import { lightReady, shotOf } from './ready';
import { Shade } from './Shade';
import { NIGHT, TITLE } from './sizes';

export interface Pictured { id: string; name: string; hasPoster: boolean; hasBackdrop: boolean }

/** The wide picture itself. Decoded before (ready.ts) it is there with the first frame, and otherwise it fades in over the dark. from: how far down its middle is, when it is higher than its place. */
export function Shot({ of: t, high, from, meanwhile }: { of: Pictured; high: number; from: number; /** Until it is there, the poster stands in its place, out of focus. The list somebody came from has it already */ meanwhile?: boolean }) {
  const [ref] = useState(() => shotOf(t)), calm = useCalm(), at = encodeURIComponent(t.id), late = calm ? 0 : 320;
  // A decoded one would come without the blur on an Apple TV. It is at hand by then, so it doesn't fade
  if (!t.hasBackdrop) return <Image source={t.hasPoster ? art(`/art/${at}/poster`) : null} recyclingKey={t.id} contentFit="cover" blurRadius={48} transition={ref ? 0 : late} style={{ height: pt(high), opacity: 0.8 }} />;
  if (!ref) return <View style={{ height: pt(high) }}>{meanwhile && t.hasPoster && <Image source={art(`/art/${at}/poster`)} contentFit="cover" blurRadius={48} transition={{ duration: late, skipOnCacheHit: 'memory' }} style={[StyleSheet.absoluteFill, { opacity: 0.6 }]} />}<Image source={art(`/art/${at}/backdrop?size=large`)} recyclingKey={t.id} contentFit="cover" contentPosition={{ left: '50%', top: `${from}%` }} transition={late} style={StyleSheet.absoluteFill} /></View>;
  // An Apple TV doesn't heed contentPosition for a picture that is decoded already, so its place is worked out here
  const by = Math.max(WIDE / ref.width, high / ref.height), w = ref.width * by, h = ref.height * by;
  return <View style={{ height: pt(high), overflow: 'hidden' }}><Image source={ref} contentFit="cover" transition={0} style={{ position: 'absolute', left: pt((WIDE - w) / 2), top: pt(((high - h) * from) / 100), width: pt(w), height: pt(h) }} /></View>;
}
/** Everything in the dark colour of a title. When that is known only after the picture is there, one becomes the other. */
function Tint({ deep, children }: { deep: string; children: ReactNode }) {
  const [first] = useState(deep), long = 420;
  return <Animated.View key={deep} entering={deep === first ? undefined : FadeIn.duration(long).reduceMotion(FADES)} exiting={FadeOut.duration(long).reduceMotion(FADES)} style={StyleSheet.absoluteFill}>{children}</Animated.View>;
}
/** What the picture of a title asks for on its page (bright.ts). */
export const usePageLight = (id: string) => useSyncExternalStore(onMeasured, () => pageUnder(id));
/** The picture once more, so much out of focus that only its colours are left. */
const Softly = ({ of: t }: { of: Pictured }) => {
  const at = encodeURIComponent(t.id);
  return t.hasBackdrop || t.hasPoster ? <Image source={art(t.hasBackdrop ? `/art/${at}/backdrop` : `/art/${at}/poster`)} contentFit="cover" blurRadius={BLUR} transition={0} style={StyleSheet.absoluteFill} /> : null;
};
/** In points of the small picture. An Apple TV reaches about a sixteenth of the width of the screen */
const BLUR = 160;
/** The picture behind the page about one title. It fills the screen and stays where it is, and the page goes by over it: with the first step down it becomes soft colours, as far as the page has gone, and the poster beside the words goes. far: Room's `behind`. */
export function Behind({ of: t, far, words, film, runs, right, bare }: { of: Pictured; far: SharedValue<number>; /** Lies on the picture, and under the dark */ film?: ReactNode; /** How much of that is seen. While it runs, the poster beside the words is away */ runs?: SharedValue<number>; /** So far what stands at the right goes in a large card, measured from its own edge (Room.tsx). On the screen that is half as far, because the card begins further in */ right?: SharedValue<number>; /** 0: no words stand on it, so nothing has to be dark for them. In a large card */ words?: SharedValue<number>; /** It is a card beside the one in the middle, without any words */ bare?: boolean }) {
  useEffect(() => lightReady(t), [t.id]);
  const k = useLit(t.id, t.hasPoster), deep = k ? deepOf(k) : DEEP, { less } = usePageLight(t.id), soft = useAnimatedStyle(() => ({ opacity: far.value })), goes = useAnimatedStyle(() => ({ opacity: (1 - far.value) * (1 - (runs ? runs.value : 0)), transform: [{ translateX: right ? right.value / 2 : 0 }] })), dark = useAnimatedStyle(() => ({ opacity: words ? words.value : 1 }));
  // Large text makes what stands at the right higher, so the cover over it gets smaller. Both begin at the same line
  const wide = useWindowDimensions().fontScale > 1 ? 150 : TITLE.scores.wide;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: deep }]}>
        <Shot of={t} high={HIGH} from={18} meanwhile />
        {film}
        {!bare && <Animated.View style={[StyleSheet.absoluteFill, dark]}><Tint deep={deep}>
          <Shade colour={deep} stops={[[NIGHT.left.most, 0], [0, NIGHT.left.to]]} side style={StyleSheet.absoluteFill} />
          <Shade colour={deep} stops={TITLE.below} style={StyleSheet.absoluteFill} />
        </Tint></Animated.View>}
      </View>
      {!t.hasBackdrop && <Animated.View style={[{ position: 'absolute', /* As wide as what stands at the right below it, and it ends over that */ right: SIDE + pt(TITLE.scores.wide - wide), top: pt(60), borderRadius: pt(8), boxShadow: `0 ${pt(30)}px ${pt(54)}px ${pt(-20)}px rgba(8,9,12,.7)` }, goes]}><Poster id={t.id} title={t.name} quiet none={!t.hasPoster} round={pt(8)} style={{ width: pt(wide) }} /></Animated.View>}
      <Animated.View needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, { backgroundColor: deep }, soft]}>
        <Softly of={t} />
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: less, transitionProperty: 'opacity', transitionDuration: 300 }]} />
        <Shade colour="#000000" stops={TITLE.soft.below} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}
