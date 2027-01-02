import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { DEVICE } from '../api/device';
import { haptic, Icon, LIFT, mix, px, SIZE, T, useCalm, useColours, useLarge, veil, type IconName } from '../look';
import { Blend } from './Blend';
import { Press, type PressProps } from './Press';
import { LEAVE } from './soft';
import { useSwap } from './swap';

export interface ButtonProps extends Pick<PressProps, 'onPress' | 'onLongPress' | 'hold' | 'label' | 'hint' | 'disabled' | 'first' | 'onFocus' | 'onBlur' | 'ref'> {
  children?: string;
  icon?: IconName;
  /** Its icon is filled in: play, where that is what the screen is for */
  solid?: boolean;
  /** The one that most people press. One on a screen, or none */
  main?: boolean;
  danger?: boolean;
  /** Only the words */
  plain?: boolean;
  /** Quieter: it stands in a grey line */
  soft?: boolean;
  /** Only the icon, in a circle. Needs a label */
  round?: boolean;
  big?: boolean;
  /** The size of its words where everything is a little smaller than elsewhere: in the player */
  words?: 14 | 15 | 16 | 18;
  /** Less room at its sides: next to the main one in a narrow bar */
  tight?: boolean;
  /** Another height than the usual one, where the drawing has it: on a picture */
  height?: number;
  /** As wide as what it stands in */
  wide?: boolean;
  /** It works on it. It can't be pressed and says so */
  busy?: boolean;
  /** One of several, and this one is chosen */
  chosen?: boolean;
  /** Its word changes in front of somebody: the old one goes, and the new one comes after so many milliseconds. 'unseen': the button itself isn't seen just now, so it changes at once. Its width is said from outside then */
  turns?: number | 'unseen';
  /** It is done when it is pressed: a phone says so with a touch */
  feel?: 'done' | 'choose';
  style?: StyleProp<ViewStyle>;
}

export function Button({ children, icon, solid, main, danger, plain, soft, round, big, words, tight, height, wide, busy, chosen, feel, turns, disabled, label, onPress, style, ...rest }: ButtonProps) {
  const c = useColours(), tv = DEVICE.tv, high = height ?? (big ? SIZE.buttonBig : SIZE.button), quiet = plain && !tv, large = useLarge();
  return (
    <Press {...rest} bare={tv} round={high / 2} sink={0.965} label={label ?? children} disabled={disabled || busy} state={{ busy: !!busy, ...(chosen === undefined ? {} : { selected: chosen }) }}
      onPress={onPress && (() => { if (feel) haptic[feel](); onPress(); })} style={[{ minHeight: high, borderRadius: high }, main && !danger && !tv && !busy && !disabled && { boxShadow: LIFT.main }, wide ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start' }, large && !tv && { maxWidth: '100%' }, round && { width: high }, disabled && !busy && { opacity: 0.42 }, style]}>
      {({ focused, pressed }) => {
        const lit = tv && (focused || chosen), dark = main && !danger && !tv;
        const ink = lit ? '#0b0c0f' : busy && !tv ? (main ? c.label : c.label2) : danger ? (main ? c.card : c.fail) : dark ? c.onkey : soft && !tv ? c.label2 : c.label;
        const ground = lit ? (focused ? '#ffffff' : 'rgba(255,255,255,.9)') : tv ? 'rgba(120,126,140,.34)' : quiet ? (pressed ? c.fill : 'transparent') : busy && main ? c.fill2 : main ? (danger ? c.fail : c.key) : pressed ? c.fill2 : c.fill;
        const inside = (
          <>
            {busy ? <ActivityIndicator size="small" color={ink} /> : icon && <Icon name={icon} color={ink} size={round ? SIZE.icon : tv ? px(32) : words ? words * 1.25 : 19} bold={solid ? 1.4 : icon === 'check' ? 2.6 : 2.2} solid={solid} grows={!round} />}
            {!!children && <T kind="strong" center style={[{ color: ink, flexShrink: (wide && turns === undefined) || large ? 1 : 0 }, tv && { fontSize: px(31) }, !!words && { fontSize: words, lineHeight: 21 }]}>{children}</T>}
          </>
        );
        return (
          <View style={{ minHeight: high, borderRadius: high, overflow: 'hidden', backgroundColor: ground, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: tv ? px(16) : 7, paddingHorizontal: round ? 0 : tv ? px(38) : tight ? 12 : big ? 24 : words && words < 16 ? 14 : 16, paddingVertical: round ? 0 : tv ? 0 : 6 }}>
            {dark && !busy && <Blend colors={[mix(c.key2, c.key, pressed ? 0.6 : 1), c.key]} locations={[0, 0.7]} style={StyleSheet.absoluteFill} />}
            {turns === undefined ? inside : <Turn of={`${busy ? 'busy' : icon} ${children}`} after={turns}>{inside}</Turn>}
          </View>
        );
      }}
    </Press>
  );
}

/** One word becomes the other in the middle of a button that stays. The new one is only drawn when the old one has gone: with both there, a slow phone shows them over each other. */
function Turn({ of, after, children }: { of: string; after: number | 'unseen'; children: ReactNode }) {
  const calm = useCalm(), [word, style] = useSwap(of, children, calm || after === 'unseen' ? after === 'unseen' ? after : 0 : Math.max(0, after - LEAVE));
  return <Animated.View style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 16 }, style]}>{word}</Animated.View>;
}

/** For words in a line of text that can be pressed: "Forgot the password". */
export const Link = ({ children, onPress, first }: { children: string; onPress: () => void; first?: boolean }) => {
  const c = useColours();
  return (
    <Press onPress={onPress} label={children} first={first} style={{ minHeight: SIZE.hit, alignSelf: 'center', justifyContent: 'center' }}>
      {({ pressed }) => <View style={{ minHeight: SIZE.hit, justifyContent: 'center', paddingHorizontal: 12 }}><T kind="strong" center style={{ color: pressed ? veil(c.label, 0.5) : c.label }}>{children}</T></View>}
    </Press>
  );
};
