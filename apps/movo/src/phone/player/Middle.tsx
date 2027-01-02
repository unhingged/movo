import Animated, { FadeIn } from 'react-native-reanimated';
import { Icon, useCalm } from '@/look';
import { Hold, Ten, type Playing } from '@/player';
import { Disc } from './Lies';
import type { Sizes } from './sizes';

/** Ten seconds back, pause, ten seconds on. The glass stays while it loads, only its sign gives way. */
export function Three({ p, z, seen, right = true, onSkip, onTouch }: { p: Playing; z: Sizes; seen: boolean; /** The right one has its place to itself */ right?: boolean; onSkip: (by: number) => void; onTouch: () => void }) {
  const busy = p.state === 'starting' || p.state === 'waiting', does = (act: () => void) => () => { act(); onTouch(); };
  return <>
    <Disc size={z.ten} label="10 seconds back" seen={seen} onPress={does(() => onSkip(-10))}><Ten back size={z.ten * 0.58} /></Disc>
    <Disc size={z.play} label={busy ? (p.state === 'starting' ? 'Starting' : 'Loading') : p.state === 'playing' ? 'Pause' : 'Play'} seen={seen} onPress={does(p.toggle)}>{busy ? <Ring /> : p.state === 'playing' ? <Hold size={z.play * 0.4} color="#fff" /> : <Icon name="play" solid size={z.play * 0.44} color="#fff" />}</Disc>
    <Disc size={z.ten} label="10 seconds on" seen={seen && right} onPress={does(() => onSkip(10))}><Ten size={z.ten * 0.58} /></Disc>
  </>;
}

/** movo works on it. It comes only when that takes a moment, and breathes for whoever wants less movement. */
export function Ring() {
  const calm = useCalm();
  return (
    <Animated.View entering={calm ? undefined : FadeIn.delay(400).duration(200)}>
      <Animated.View style={[{ width: 44, height: 44, borderRadius: 22, borderWidth: 4, borderColor: 'rgba(255,255,255,.26)', borderTopColor: '#fff', animationIterationCount: 'infinite' }, calm ? { animationName: { from: { opacity: 1 }, '50%': { opacity: 0.35 }, to: { opacity: 1 } }, animationDuration: 1400, animationTimingFunction: 'ease-in-out' } : { animationName: { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } }, animationDuration: 750, animationTimingFunction: 'linear' }]} />
    </Animated.View>
  );
}
