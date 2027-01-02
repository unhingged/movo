import Animated from 'react-native-reanimated';
import { useCalm } from '@/look';

/** movo works on it, as small as an icon. It breathes for whoever wants less movement. */
export function Spin() {
  const calm = useCalm();
  return <Animated.View style={[{ width: 20, height: 20, borderRadius: 10, borderWidth: 2.5, borderColor: 'rgba(255,255,255,.26)', borderTopColor: '#fff', animationIterationCount: 'infinite' }, calm ? { animationName: { from: { opacity: 1 }, '50%': { opacity: 0.35 }, to: { opacity: 1 } }, animationDuration: 1400, animationTimingFunction: 'ease-in-out' } : { animationName: { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } }, animationDuration: 750, animationTimingFunction: 'linear' }]} />;
}
