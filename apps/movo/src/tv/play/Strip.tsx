import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { PlayStrip } from '@/api/types';
import { clock, useCalm } from '@/look';
import { Shot, useStrip } from '@/player';
import { pt, RIM } from '../stage/pt';
import { Title, W } from '../stage/W';
import type { Couch } from './couch';
import { INK, useMoves } from './kit';

const STEP = 158, PLACES = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
type Run = NonNullable<Couch['run']>;

/**
 * Running through the film: what it shows around the place where somebody is, one step from picture to picture, and the step gets longer the longer the key is held.
 * Before movo has made the pictures the time and the chapter stand there alone, nearer to the bar.
 */
export function Strip({ run, at, length, strip, chapter }: { run: Run | null; at: number; length: number; strip: PlayStrip | null; chapter: string }) {
  const calm = useCalm(), moves = useMoves(), r = run ?? { at, step: 10, hold: false, way: 1, ms: 170, n: 0 }, x = useSharedValue(0), slides = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] })), far = pt(STEP * 0.8);
  // At three minutes a step the nine of them lie on several sheets
  useStrip(strip, at); useStrip(run && strip, r.at + r.way * r.step * 4); useStrip(run && strip, r.at - r.way * r.step * 4);
  useEffect(() => {
    if (!run || calm) { cancelAnimation(x); x.value = 0; return; }
    x.value = r.way * far; x.value = withTiming(0, { duration: r.ms, easing: r.hold ? Easing.linear : Easing.bezier(0.2, 0.8, 0.3, 1) });
  }, [run?.n, !!run]);
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', left: 0, right: 0, top: pt(260), height: pt(150), opacity: run ? 1 : 0 }, moves({ opacity: [200, 'ease'] })]}>
      {strip && run && <Animated.View style={[StyleSheet.absoluteFill, slides]}>{PLACES.map((i) => <Place key={i} i={i} strip={strip} at={r.at + i * r.step} length={length} />)}</Animated.View>}
      <View style={{ position: 'absolute', left: 0, right: 0, top: pt(strip ? -58 : 76), flexDirection: 'row', justifyContent: 'center', alignItems: 'baseline', gap: pt(14) }}>
        <Title size={30} high={36} tight={-0.038} style={{ fontFamily: 'MovoSans-Bold', ...GLOW }}>{clock(r.at)}</Title>
        {r.hold && !!chapter && <W size={18} high={24} style={{ color: INK.soft, ...GLOW, transform: [{ translateY: pt(2) }] }}>{chapter}</W>}
      </View>
    </Animated.View>
  );
}
const GLOW = { textShadowColor: 'rgba(0,0,0,.8)', textShadowOffset: { width: 0, height: pt(2) }, textShadowRadius: pt(12) };

const Place = memo(function Place({ i, strip, at, length }: { i: number; strip: PlayStrip; at: number; length: number }) {
  const mid = i === 0, wide = mid ? 216 : 150;
  if (at < 0 || at >= length) return null;
  return (
    <View style={[{ position: 'absolute', left: pt(480 + i * STEP + Math.sign(i) * 34 - wide / 2), top: pt(mid ? -4 : 34), borderRadius: pt(mid ? 14 : 11), opacity: mid ? 1 : 0.62 }, mid && { zIndex: 2, boxShadow: RIM }]}>
      <Shot strip={strip} at={at} width={pt(wide)} round={pt(mid ? 14 : 11)} />
    </View>
  );
});
