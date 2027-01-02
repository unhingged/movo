import { useEffect } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Animated, { linear } from 'react-native-reanimated';
import type { Faced } from '@/faces/regulars';
import { useCalm } from '@/look';
import { Face } from '../stage/Face';
import { C, pt } from '../stage/pt';
import { Sign } from '../stage/Sign';
import { Come, Head, Lead, Left, Over } from './parts';

/** Passes its place and settles, as --mo-pop in the drawing. */
const SPRING = linear(0, 0.118, 0.37, 0.639, 0.859, 1.006, 1.084, 1.107, 1.096, 1.07, 1.041, 1.017, 1, 0.992, 0.989, 0.99, 0.992, 0.995, 0.998, 1, 1.001, 1.001, 1.001, 1.001, 1.001, 1, 1);
const pop = (ms: number, after = 0) => ({ animationName: { from: { opacity: 0, transform: [{ scale: 0.4 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } }, animationDuration: ms, animationDelay: after, animationTimingFunction: SPRING, animationFillMode: 'backwards' as const });
/** Where the face stands, for its way into the corner. */
export const FACE = { x: 617, y: 165, w: 210 };

/** Somebody was let in. */
export function Hello({ of: p, home }: { of: Faced; home: string }) {
  const calm = useCalm();
  useEffect(() => { AccessibilityInfo.announceForAccessibility(`Hello, ${p.name}. This TV is signed in.`); }, []);
  return (
    <>
      <Left><Come><Over>{home}</Over></Come><Come i={1}><Head>{`Hello, ${p.name}`}</Head></Come><Come i={2}><Lead>This TV is signed in. You can sign it out again in your account.</Lead></Come></Left>
      <Animated.View style={[{ position: 'absolute', left: pt(FACE.x), top: pt(FACE.y) }, !calm && pop(700)]}>
        <Face of={p} size={FACE.w} />
        <Animated.View style={[{ position: 'absolute', right: pt(2), bottom: pt(6), width: pt(60), height: pt(60), borderRadius: pt(30), alignItems: 'center', justifyContent: 'center', backgroundColor: C.ready, boxShadow: `0 0 0 ${pt(7)}px #0b0c0e` }, !calm && pop(500, 280)]}><Sign name="check" size={32} bold={3} color="#0b0c0e" /></Animated.View>
      </Animated.View>
    </>
  );
}
