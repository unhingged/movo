import { Image, type ImageSource } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { art, useReach } from '@/api/client';
import { useSession } from '@/api/session';
import { useWall } from '@/kit/Empty';
import { useCalm } from '@/look';
import { C, pt } from '../stage/pt';
import { GLIDE } from '../stage/Spot';

/** Eight films that don't exist, drawn for movo. A new TV knows no movo yet, so it has no other covers, and real ones aren't movo's to give away. */
const OWN: number[] = [require('../../../assets/door/the-long-thaw.jpg'), require('../../../assets/door/kite-season.jpg'), require('../../../assets/door/glass-harbour.jpg'), require('../../../assets/door/night-ferry.jpg'), require('../../../assets/door/the-orchard-keepers.jpg'), require('../../../assets/door/low-orbit.jpg'), require('../../../assets/door/seventh-floor.jpg'), require('../../../assets/door/every-third-tuesday.jpg')];
const WIDE = (960 + 28 - 6 * 14) / 7, HIGH = WIDE * 1.5, DOWN = 206;

/** Covers behind the door. On the first page they can be seen, on the others they are only there, and when somebody is let in they light up. */
export function Wall({ step, yes }: { step: 'first' | 'other'; yes: boolean }) {
  const { base } = useSession(), away = useReach() === 'gone';
  return base && !away ? <Known step={step} yes={yes} /> : <Covers step={step} yes={yes} of={(i) => OWN[i % OWN.length]} />;
}
function Known(p: { step: 'first' | 'other'; yes: boolean }) {
  const wall = useWall();
  // The one address of a cover that movo shows to people who aren't signed in
  return <Covers {...p} of={(i) => (wall?.length ? (art(`/art/${encodeURIComponent(wall[i % wall.length]!.id)}/poster`) as ImageSource) : wall ? OWN[i % OWN.length] : undefined)} />;
}
function Covers({ step, yes, of }: { step: 'first' | 'other'; yes: boolean; of: (i: number) => ImageSource | number | undefined }) {
  const calm = useCalm(), far = step !== 'first' && !yes;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Animated.View style={[{ position: 'absolute', left: pt(-14), right: pt(-14), top: pt(-30), opacity: step === 'first' && !yes ? 1 : yes ? 0.5 : 0.16, transform: [{ scale: far ? 1.05 : 1 }] }, !calm && { transitionProperty: ['opacity', 'transform'], transitionDuration: [700, 1100], transitionTimingFunction: ['ease', GLIDE] }]}>
        <Animated.View style={[{ gap: pt(14) }, !calm && { animationName: { '0%': { transform: [{ translateY: 0 }] }, '50%': { transform: [{ translateY: pt(-DOWN) }] }, '100%': { transform: [{ translateY: 0 }] } }, animationDuration: 90_000, animationTimingFunction: 'linear', animationIterationCount: 'infinite' }]}>
          {[0, 1, 2, 3].map((y) => <View key={y} style={{ flexDirection: 'row', gap: pt(14) }}>{[0, 1, 2, 3, 4, 5, 6].map((x) => <View key={x} style={{ width: pt(WIDE), height: pt(HIGH), borderRadius: pt(12), overflow: 'hidden', backgroundColor: C.card }}><Image source={of(y * 7 + x)} contentFit="cover" transition={300} style={StyleSheet.absoluteFill} /></View>)}</View>)}
        </Animated.View>
      </Animated.View>
      {step === 'first' ? <LinearGradient colors={['rgba(11,12,14,.34)', 'rgba(11,12,14,.08)', 'rgba(11,12,14,.62)', 'rgba(11,12,14,.93)', '#0b0c0e', '#0b0c0e']} locations={[0, 0.18, 0.42, 0.54, 0.7, 1]} style={StyleSheet.absoluteFill} /> : <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: 'radial-gradient(90% 100% at 50% 50%, rgba(11,12,14,.5), #0b0c0e)' }]} />}
    </View>
  );
}
