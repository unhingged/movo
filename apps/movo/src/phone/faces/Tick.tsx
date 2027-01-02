import { View } from 'react-native';
import Animated, { linear } from 'react-native-reanimated';
import { Icon, useCalm, useColours } from '@/look';

/** Passes its place a little and settles, as --mo-snap in the drawing. */
export const SNAP = linear(0, 0.063, 0.203, 0.368, 0.528, 0.667, 0.779, 0.863, 0.924, 0.965, 0.991, 1.005, 1.013, 1.015, 1.015, 1.013, 1.01, 1.008, 1.006, 1.004, 1.002, 1.001, 1.001, 1, 1, 1, 1);

/** The dark circle with the tick, on the one that is chosen. rim: a line around it, where it lies on a picture. */
export function Tick({ on, size = 24, rim }: { on: boolean; size?: number; rim?: boolean }) {
  const c = useColours(), calm = useCalm();
  return (
    <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, boxShadow: rim ? `0 0 0 2.5px ${c.ground}` : undefined, opacity: on ? 1 : 0, transform: [{ scale: on ? 1 : 0.4 }] }, !calm && { transitionProperty: ['opacity', 'transform'], transitionDuration: [140, 280], transitionTimingFunction: ['ease', SNAP] }]}>
      <Icon name="check" size={14} color={c.ground} bold={3} />
    </Animated.View>
  );
}

/** The large face with the pencil: whoever presses it chooses another picture. */
export const Pencil = ({ size, right, bottom }: { size: number; right: number; bottom: number }) => { const c = useColours(); return <View pointerEvents="none" style={{ position: 'absolute', right, bottom, width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, boxShadow: `0 0 0 3px ${c.ground}` }}><Icon name="edit" size={size < 34 ? 15 : 18} color={c.ground} bold={2.3} /></View>; };
