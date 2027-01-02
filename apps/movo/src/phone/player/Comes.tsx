import { useRef, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useCalm } from '@/look';
import { SETTLES, useKept } from './Grown';

/** What was there last, while it fades. */
export function useLast<V>(now: V, on: boolean): V { const was = useRef(now); if (on) was.current = now; return was.current; }

/** Something over the film that comes and goes by itself. It rises a little, and what is in it fades by itself (Over), because glass can't fade with what stands around it. */
export function Comes({ on, up = 0, style, children }: { on: boolean; /** How far it stands above its place, because the buttons are there */ up?: number; style?: StyleProp<ViewStyle>; children: (seen: boolean) => ReactNode }) {
  const calm = useCalm(), [kept, seen] = useKept(on ? 'on' : null);
  if (!kept) return null;
  return <Animated.View collapsable={false} pointerEvents={seen ? 'box-none' : 'none'} accessibilityElementsHidden={!seen} importantForAccessibility={seen ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', transform: [{ translateY: -up + (seen || calm ? 0 : 14) }] }, !calm && { transitionProperty: 'transform', transitionDuration: 300, transitionTimingFunction: SETTLES }, style]}>{children(seen)}</Animated.View>;
}
