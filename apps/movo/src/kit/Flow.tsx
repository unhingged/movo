import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { LinearTransition, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { coming, FADES, SOFTLY } from './soft';

const GLIDE = LinearTransition.duration(280).easing(SOFTLY);
/** What stands beside something that becomes higher or lower. It goes to its new place instead of jumping there. comes: it fades in when it is drawn for the first time, after so many milliseconds. onCame: it stands there now, so whatever is heavy to draw can come next. */
export function Flow({ comes, after, onCame, style, children }: { comes?: boolean; after?: number; onCame?: () => void; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return <Animated.View layout={GLIDE} entering={!comes ? undefined : onCame ? coming(undefined, after).withCallback(() => { 'worklet'; scheduleOnRN(onCame); }) : coming(undefined, after)} style={style}>{children}</Animated.View>;
}
/** What was there before stays until the next is, a little back. */
export function Before({ on, children }: { on: boolean; children: ReactNode }) {
  const back = useAnimatedStyle(() => ({ opacity: withTiming(on ? 0.4 : 1, { duration: 200, ...FADES }) }));
  return <Animated.View style={back}>{children}</Animated.View>;
}
