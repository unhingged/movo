import { useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { haptic, Icon, T, useColours, useLarge, type IconName } from '../look';
import { Press } from './Press';

export interface SwipeAct { label: string; icon: IconName; danger?: boolean; onPress: () => void }

/**
 * A row that can be pulled aside, as in the device's own lists. What is under it is only a shortcut: the same has to be somewhere else as well, and screen readers don't meet it here.
 * Give the row inside `actions` for them.
 */
export function Swipe({ acts, children }: { acts: SwipeAct[]; children: ReactNode }) {
  const c = useColours(), large = useLarge(), ref = useRef<SwipeableMethods>(null), from = useRef(0), wide = large ? 120 : 88;
  if (!acts.length) return children;
  return (
    <Swipeable ref={ref} friction={1.6} overshootRight={false} rightThreshold={wide / 2} onSwipeableWillOpen={() => haptic.choose()}
      renderRightActions={() => (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', width: wide * acts.length }}>
          {acts.map((a) => (
            <Press key={a.label} label={a.label} sink={1} style={{ width: wide, height: '100%', backgroundColor: a.danger ? c.fail : c.ready }} onPress={() => { ref.current?.close(); a.onPress(); }}>
              <View style={{ height: '100%', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 6 }}><Icon name={a.icon} size={22} color={c.card} /><T kind="tinyStrong" center numberOfLines={1} adjustsFontSizeToFit style={{ color: c.card }}>{a.label}</T></View>
            </Press>
          ))}
        </View>
      )}>
      {/* A finger that moves sideways pulls the row and presses nothing. The gesture library should see to that, but misses it on the first pull after a native tab appeared */}
      <View style={{ backgroundColor: c.card }} onStartShouldSetResponderCapture={(e) => { from.current = e.nativeEvent.pageX; return false; }} onMoveShouldSetResponderCapture={(e) => Math.abs(e.nativeEvent.pageX - from.current) > 10}>{children}</View>
    </Swipeable>
  );
}
