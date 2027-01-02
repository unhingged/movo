import { createContext, useContext, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedRef, useAnimatedStyle, useScrollOffset, useSharedValue, type SharedValue } from 'react-native-reanimated';
import type { Scroller } from './props';

/** Where a page with a picture at its top is scrolled to. Below 0 it is pulled down past its top. */
const At = createContext<SharedValue<number> | null>(null);
export const PageAt = At.Provider;
/** The same, for whatever goes with the scrolling. Null: a page without a picture. */
export const Scrolled = At;
/** For the page itself. The screen's own thread keeps the number, so what follows it isn't a frame behind the finger. */
export function useAt(on: boolean) { const ref = useAnimatedRef<never>(), at = useScrollOffset(on ? ref : null); return { at, find: ref as unknown as (v: Scroller | null) => void }; }

/** The big picture at the top of a page. Pulled down it grows from its lower edge instead of coming away from the top of the screen, as in Apple's own apps. Android stretches the whole page by itself. */
export function Stretch({ high, children }: { high: number; children: ReactNode }) {
  const at = useContext(At), real = useSharedValue(high);
  // A little more than it needs: during a quick pull the picture may be a frame late, and nothing may show above it
  const grows = useAnimatedStyle(() => { const by = Math.max(0, -(at?.value ?? 0)), more = by + Math.min(by, 12); return { transform: [{ translateY: -more / 2 }, { scale: 1 + more / real.value }] }; });
  return <Animated.View pointerEvents="none" onLayout={(e) => { real.value = Math.max(1, e.nativeEvent.layout.height); }} style={[StyleSheet.absoluteFill, grows]}>{children}</Animated.View>;
}
