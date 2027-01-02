import { createContext, useContext, type ReactNode } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useCalm } from '@/look';
import { LiftView } from '../../../modules/lift';
import { SNAP } from './curves';

/** An Apple TV lifts what is chosen itself: it leans towards the finger on the remote and has a soft light on it (modules/lift). Not on an Android TV, and not in an app that was built before that. There it grows and has a ring. */
export const LIFTS = !!LiftView;
/** on: it lies on the picture and moves with it. under: it stands under it and makes room */
const Where = createContext<'on' | 'under' | null>(null);
export const useLifted = () => useContext(Where);

/** An Apple TV makes the longer side of every picture so much longer. */
const MORE = 40;
/** What grows when it is chosen. `on` is only for a TV that doesn't do it by itself. */
export function Lift({ on, even, less, grow, round, ring, pressed, ms, still, style, children }: { on: boolean; /** By the same step as every picture on this TV */ even?: boolean; /** So much shorter it is while it isn't chosen (Long.tsx) */ less?: number; grow: number; round: number; /** Around it, where it doesn't lift */ ring: string; pressed?: boolean; ms: number; still?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const calm = useCalm();
  if (LiftView) return <LiftView lit more={even && grow > 1 ? MORE : 0} less={less} grow={grow} round={round} still={still ?? calm} pressed={pressed} style={style}><Where value="on">{children}</Where></LiftView>;
  return <Animated.View style={[style, { borderRadius: round, boxShadow: on ? ring : undefined, transform: [{ scale: on ? grow : 1 }] }, !calm && { transitionProperty: 'transform', transitionDuration: ms, transitionTimingFunction: SNAP }]}>{children}</Animated.View>;
}
/** Around what stands under something that lifts. */
export const Under = ({ children }: { children: ReactNode }) => <Where value="under">{children}</Where>;

/** What belongs to something that can be chosen but doesn't grow, like the name under a cover: it makes room, in the same time and on the same way. x, y: in units of the screen. */
export function Goes({ on, x, y, ms, style, children }: { on: boolean; x: number; y: number; ms: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const calm = useCalm(), where = useLifted(), quiet = { importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true } as const;
  if (where === 'on') return <View {...quiet} style={style}>{children}</View>;
  if (where === 'under' && LiftView) return <LiftView {...quiet} x={x} y={y} still={calm} style={style}>{children}</LiftView>;
  return <Animated.View {...quiet} style={[style, { transform: [{ translateX: on ? x : 0 }, { translateY: on ? y : 0 }], ...(calm ? {} : { transitionProperty: 'transform', transitionDuration: ms, transitionTimingFunction: SNAP }) }]}>{children}</Animated.View>;
}
