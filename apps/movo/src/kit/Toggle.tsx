import { Platform, Switch, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useDerivedValue, withTiming } from 'react-native-reanimated';
import { DEVICE } from '../api/device';
import { haptic, useCalm, useColours } from '../look';
import { Press } from './Press';

const OWN = Platform.OS === 'android' && !DEVICE.tv;
/** On or off, only to look at. On an iPhone it is the device's, on Android movo's: the one there is small, and not as in the prototype. */
export function Knob({ on }: { on: boolean }) { const c = useColours(); return OWN ? <Drawn on={on} /> : <Switch value={on} trackColor={{ true: c.on, false: Platform.OS === 'android' ? c.label3 : undefined }} thumbColor="#ffffff" />; }
function Drawn({ on }: { on: boolean }) {
  const { fill2, on: green } = useColours(), calm = useCalm(), at = useDerivedValue(() => withTiming(on ? 1 : 0, { duration: calm ? 0 : 240 }));
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(at.value, [0, 1], [fill2, green]) })), knob = useAnimatedStyle(() => ({ transform: [{ translateX: at.value * 16 }] }));
  return <Animated.View style={[{ width: 52, height: 30, borderRadius: 15 }, track]}><Animated.View style={[{ position: 'absolute', left: 3, top: 3, width: 30, height: 24, borderRadius: 12, backgroundColor: '#ffffff', boxShadow: '0 0 0 0.5px rgba(0,0,0,.06), 0 2px 5px rgba(0,0,0,.22)' }, knob]} /></Animated.View>;
}

/** A switch that stands alone, next to a row that leads somewhere. Where the whole row is the switch, take Switched. */
export function Toggle({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  const c = useColours(), flip = (to: boolean) => { haptic.choose(); onChange(to); };
  if (OWN) return <Press role="switch" label={label} state={{ checked: on }} sink={1} round={15} disabled={disabled} onPress={() => flip(!on)} style={{ alignSelf: 'center' }}><View style={{ minHeight: 44, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}><Knob on={on} /></View></Press>;
  return <Switch style={{ alignSelf: 'center' }} accessibilityLabel={label} value={on} disabled={disabled} onValueChange={flip} trackColor={{ true: c.on, false: Platform.OS === 'android' ? c.label3 : undefined }} thumbColor="#ffffff" />;
}
