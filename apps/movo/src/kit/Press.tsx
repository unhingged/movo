import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Animated, Pressable, type AccessibilityRole, type AccessibilityState, type AccessibilityValue, type AccessibilityActionInfo, type AccessibilityActionEvent, type Insets, type StyleProp, type View, type ViewStyle } from 'react-native';
import { DEVICE } from '../api/device';
import { px, useCalm, useColours } from '../look';

export interface PressProps {
  onPress?: () => void;
  /** A finger lies on it. What it opens can begin to come */
  onNear?: () => void;
  /** Press and hold: more for the same thing. Say in `hold` what it does, a screen reader offers it too */
  onLongPress?: () => void;
  hold?: string;
  /** The hold does it at once, without a menu. Then it waits longer, so that a finger resting before it pulls the page away doesn't do it too (kit/Opens.tsx) */
  atOnce?: boolean;
  /** What a screen reader says. Needed whenever there is no text inside */
  label?: string;
  hint?: string;
  role?: AccessibilityRole;
  state?: AccessibilityState;
  value?: AccessibilityValue;
  actions?: AccessibilityActionInfo[];
  onAction?: (e: AccessibilityActionEvent) => void;
  disabled?: boolean;
  /** On a TV this one has the focus when the screen opens */
  first?: boolean;
  /** How much it grows in the focus of a remote. A card 1.08, a wide row 1.02 */
  lift?: number;
  /** How far it goes in under a finger */
  sink?: number;
  onFocus?: () => void;
  onBlur?: () => void;
  style?: StyleProp<ViewStyle>;
  /** Corners of the ring that a keyboard or a remote shows */
  round?: number;
  /** It shows its focus by itself, so without the ring */
  bare?: boolean;
  /** So far beside it a press still counts. Not over a neighbour */
  slop?: number | Insets;
  /** Android: the colour of the wave that starts under the finger. Give `style` round corners and overflow: 'hidden', which cut it */
  wave?: string;
  children: ReactNode | ((at: { focused: boolean; pressed: boolean }) => ReactNode);
  ref?: Ref<ComponentRef<typeof View>>;
}

/** In thousandths of a second. React Native's own is 500 */
const HOLD = 800;

/** Everything that can be pressed is one of these: it works with a finger, with a remote, with a keyboard and with a screen reader. */
export function Press({ onPress, onNear, onLongPress, hold, atOnce, label, hint, role = 'button', state, value, actions = [], onAction, disabled, first, lift = 1.05, sink = 0.97, onFocus, onBlur, style, round = 12, bare, slop, wave, children, ref }: PressProps) {
  const c = useColours(), calm = useCalm(), [focused, setFocused] = useState(false), [pressed, setPressed] = useState(false), scale = useRef(new Animated.Value(1)).current;
  // tvOS takes the focus back to a marked view every time it is laid out again, from whatever has it by then. So the mark goes once it did its work
  const [marked, mark] = useState(!!first), before = useRef(first);
  useEffect(() => { if (first && !before.current) mark(true); before.current = first; }, [first]);
  const to = (v: number) => { if (!calm) Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 28, bounciness: DEVICE.tv ? 0 : 4 }).start(); };
  const all = [...(onPress ? [{ name: 'activate' as const }] : []), ...(onLongPress ? [{ name: 'longpress' as const, label: hold ?? 'More' }] : []), ...actions];
  return (
    <Pressable
      ref={ref} onPress={onPress} onLongPress={onLongPress} delayLongPress={atOnce ? HOLD : undefined} disabled={disabled} hitSlop={slop} android_ripple={wave ? { color: wave, foreground: true } : undefined} hasTVPreferredFocus={/* An Android phone would obey it too, and show the ring to somebody who only touches */ DEVICE.tv && marked}
      accessible accessibilityRole={role} accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled: !!disabled, ...state }} accessibilityValue={value} accessibilityActions={all}
      onAccessibilityAction={(e) => { const n = e.nativeEvent.actionName; if (n === 'activate') onPress?.(); else if (n === 'longpress') onLongPress?.(); else onAction?.(e); }}
      onFocus={() => { setFocused(true); if (marked) mark(false); if (DEVICE.tv) to(lift); onFocus?.(); }} onBlur={() => { setFocused(false); if (DEVICE.tv) to(1); onBlur?.(); }}
      onPressIn={() => { onNear?.(); setPressed(true); to(DEVICE.tv ? (lift + 1) / 2 : sink); }} onPressOut={() => { setPressed(false); to(DEVICE.tv && focused ? lift : 1); }}
      /* Android fades each layer by itself, and a button that can't be pressed got darker instead of lighter */ needsOffscreenAlphaCompositing={!!disabled}
      style={[style, focused && { zIndex: 3 }]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        {typeof children === 'function' ? children({ focused, pressed }) : children}
        {focused && !bare && <Animated.View pointerEvents="none" style={{ position: 'absolute', inset: DEVICE.tv ? 0 : -3, borderRadius: round + (DEVICE.tv ? 0 : 3), borderWidth: DEVICE.tv ? px(5) : 3, borderColor: c.focus }} />}
      </Animated.View>
    </Pressable>
  );
}
