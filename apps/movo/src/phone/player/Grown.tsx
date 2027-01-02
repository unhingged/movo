import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';
import { OVER_TIME, Over } from '@/kit';
import { useCalm } from '@/look';
import type { Sizes } from './sizes';

export type Small = 'speed' | 'sound' | 'subs';
/** How far the middle of its button is from the right edge: three in one pill, 54 wide each */
const FROM: Record<Small, number> = { subs: 27, sound: 81, speed: 135 };
/** What came from somewhere and settles */
export const SETTLES = cubicBezier(0.32, 0.72, 0, 1);

/** Something that was closed stays a moment longer, so it can fade: [what it is, whether it is seen]. */
export function useKept<V extends string>(now: V | null, ms = OVER_TIME): [V | null, boolean] {
  const [kept, keep] = useState(now), [seen, see] = useState(false);
  useEffect(() => {
    if (now === null) { see(false); const t = setTimeout(() => keep(null), ms); return () => clearTimeout(t); }
    // One frame later, or the glass would be there at once
    keep(now); const n = requestAnimationFrame(() => see(true)); return () => cancelAnimationFrame(n);
  }, [now, ms]);
  return [kept, seen && now !== null];
}

/** A small menu that grows out of its button in the pill over the bar. What one chooses shows in the film at once, so it stays open until somebody presses beside it. */
export function Grown({ which, label, seen, z, bottom, room, onClose, children }: { which: Small; label: string; seen: boolean; z: Sizes; /** Where its lower edge stands, and how high it may get */ bottom: number; room: number; onClose: () => void; children: ReactNode }) {
  const calm = useCalm(), me = useRef<ComponentRef<typeof View>>(null), [more, setMore] = useState(false), at = useRef({ y: 0, high: 0, all: 0 });
  const look = (now: Partial<typeof at.current>) => { Object.assign(at.current, now); const { y, high, all } = at.current; setMore(all - y - high > 6); };
  // Whoever hears the screen goes in with it
  useEffect(() => { const t = setTimeout(() => { if (me.current) AccessibilityInfo.sendAccessibilityEvent(me.current as never, 'focus'); }, 320); return () => clearTimeout(t); }, []);
  return (
    // Its button is 22 above the lower edge. The 15 are what is missing when it grows out of the edge itself
    <Animated.View pointerEvents={seen ? 'auto' : 'none'} accessibilityViewIsModal onAccessibilityEscape={onClose} style={[{ position: 'absolute', right: z.right, bottom, width: z.menu, transformOrigin: [z.menu - FROM[which], '100%', 0] }, !calm && { animationName: { from: { transform: [{ translateY: -15 }, { scale: 0.32 }] } }, animationDuration: 280, animationTimingFunction: SETTLES }]}>
      <Over thick round={z.round} seen={seen} inner={{ borderRadius: z.round, overflow: 'hidden' }}>
        <View ref={me} accessible={false} accessibilityLabel={label}>
          <ScrollView alwaysBounceVertical={false} showsVerticalScrollIndicator={false} scrollEventThrottle={32} style={{ maxHeight: room }} contentContainerStyle={{ padding: 10 }}
            onScroll={(e) => look({ y: e.nativeEvent.contentOffset.y })} onLayout={(e) => look({ high: e.nativeEvent.layout.height })} onContentSizeChange={(_, all) => look({ all })}>{children}</ScrollView>
        </View>
        {/* A list that goes on ends softly, so nobody takes it for the whole */}
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 44, opacity: more ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 160 }}><LinearGradient colors={['rgba(50,51,54,0)', 'rgba(50,51,54,.94)']} locations={[0, 0.92]} style={{ flex: 1 }} /></Animated.View>
      </Over>
    </Animated.View>
  );
}
