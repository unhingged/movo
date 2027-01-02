import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useCalm } from '@/look';
import { C, pt } from '../stage/pt';
import { Sign } from '../stage/Sign';
import { POP } from './parts';

/** Rings that go out while the TV looks for movo. */
export function Radar({ state }: { state: 'look' | 'found' | 'none' }) {
  const calm = useCalm(), found = state === 'found';
  return (
    <View accessible={false} style={{ width: pt(176), height: pt(176), alignSelf: 'center', marginBottom: pt(22), alignItems: 'center', justifyContent: 'center' }}>
      {[1, 0.74, 0.48].map((s, i) => <Animated.View key={`${state}${i}`} style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: pt(88), borderWidth: pt(2), borderColor: found ? C.ready : C.label3, opacity: 0.5, transform: [{ scale: s }] }, state === 'look' && !calm && { animationName: { from: { transform: [{ scale: 0.36 }], opacity: 0.8 }, to: { transform: [{ scale: 1 }], opacity: 0 } }, animationDuration: 1500, animationDelay: i * -500, animationTimingFunction: 'linear', animationIterationCount: 'infinite' }]} />)}
      <Animated.View key={state} style={[{ width: pt(72), height: pt(72), borderRadius: pt(22), alignItems: 'center', justifyContent: 'center', backgroundColor: found ? C.ready : C.card, boxShadow: `inset 0 ${pt(0.5)}px 0 rgba(255,255,255,.16), 0 0 0 ${pt(0.5)}px rgba(255,255,255,.09), 0 ${pt(12)}px ${pt(24)}px ${pt(-6)}px rgba(0,0,0,.5)` }, found && !calm && { animationName: { from: { opacity: 0, transform: [{ scale: 0.6 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } }, animationDuration: 340, animationTimingFunction: POP }]}><Sign name={found ? 'check' : state === 'none' ? 'wifioff' : 'wifi'} size={34} color={found ? C.card : state === 'none' ? C.need : C.label} /></Animated.View>
    </View>
  );
}
