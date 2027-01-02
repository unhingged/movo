import { createContext, memo, useContext, useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type AccessibilityRole, type AccessibilityState, type AccessibilityValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';
import { useCalm } from '@/look';
import { ICONS } from '@/look/icons';
import { focusOn } from '../stage/focus';
import { pt } from '../stage/pt';
import { GLIDE, SNAP } from '../stage/Spot';
import { W } from '../stage/W';
import { traceFocus } from './trace';

/* What all parts of the player are made of. The measures are points of the drawing (prototype/player/new/couch.css), which is 960 by 540. */

export const ANDROID = Platform.OS === 'android';
/** What lies on a film is lighter than on a dark page. */
export const INK = { label: '#f4f5f7', soft: '#d3d6dc', grey: '#c3c7cf', quiet: '#e0e2e7', white: '#ffffff' };
/** What a button is made of while something else is chosen, and what is on among several. */
export const FILL = 'rgba(150,156,170,.24)', FILL2 = 'rgba(170,176,190,.36)', GROUP = 'rgba(255,255,255,.07)', OPEN = 'rgba(255,255,255,.24)', MAIN = 'rgba(255,255,255,.26)', NOW = '#5a5e67';
/** The light upper edge of a button. */
export const EDGE = `inset 0 ${pt(0.5)}px 0 rgba(255,255,255,.14)`;

/**
 * Which one is chosen. On an Apple TV it turns white and lifts, and its shadow says how high it lies. On an Android TV the surface gets lighter, and a clear frame goes round it with a
 * little space between.
 */
export const PICK = ANDROID
  ? { ground: '#4b4f58', ink: '#ffffff', ink2: '#dfe2e8', high: `0 0 0 ${pt(3)}px #0b0c0e, 0 0 0 ${pt(6)}px #fff`, big: 1.05, mid: 1.05, small: 1, row: 1 }
  : { ground: '#ffffff', ink: '#111316', ink2: '#4a4f58', high: `0 ${pt(16)}px ${pt(28)}px ${pt(-8)}px rgba(0,0,0,.6), 0 ${pt(3)}px ${pt(8)}px rgba(0,0,0,.3)`, big: 1.1, mid: 1.06, small: 1.04, row: 1.02 };
/** The ground of the chosen one. It fades in with its shadow, under the words. flat: it lies in a menu, where nothing has room around it. grows: so much larger than its button at each side. */
export function Mark({ on, round, flat, grows = 0 }: { on: boolean; round: number; flat?: boolean; grows?: number }) {
  const moves = useMoves();
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { margin: pt(-grows), borderRadius: pt(round + grows), backgroundColor: PICK.ground, opacity: on ? 1 : 0 }, flat && ANDROID ? { borderWidth: pt(3), borderColor: '#ffffff' } : { boxShadow: flat ? `0 ${pt(8)}px ${pt(18)}px ${pt(-8)}px rgba(0,0,0,.55)` : PICK.high }, moves({ opacity: [160, 'ease'] })]} />;
}

const EASE = { glide: GLIDE, snap: SNAP, ease: 'ease', line: 'linear' } as const;
/** What moves, how long and how: moves({ transform: [500, 'glide'], opacity: [260, 'ease'] }). With "Reduce Motion" nothing goes anywhere, it only fades. */
export function useMoves() {
  const calm = useCalm();
  return (what: Partial<Record<'transform' | 'opacity' | 'backgroundColor' | 'width' | 'marginLeft' | 'marginRight', [ms: number, how: keyof typeof EASE]>>) => {
    const all = Object.entries(what).filter(([k]) => !calm || k === 'opacity' || k === 'backgroundColor');
    return all.length ? { transitionProperty: all.map(([k]) => k), transitionDuration: all.map(([, v]) => (calm ? 120 : v[0])), transitionTimingFunction: all.map(([, v]) => EASE[calm ? 'ease' : v[1]]) } as object : {};
  };
}

/**
 * Words and signs on something that can be chosen. On an Apple TV they lie there twice, light and dark, and the dark ones come and go together with the white ground: changed at once, they
 * would be white on white until the ground has gone. An Android TV keeps its light words.
 */
export function Ink({ on, style, children }: { on: boolean; style?: StyleProp<ViewStyle>; children: (dark: boolean) => ReactNode }) {
  const moves = useMoves();
  return (
    <View style={style}>
      {children(ANDROID && on)}
      {!ANDROID && <Animated.View style={[StyleSheet.absoluteFill, style, { opacity: on ? 1 : 0 }, moves({ opacity: [160, 'ease'] })]}>{children(true)}</Animated.View>}
    </View>
  );
}
export const inkOf = (dark: boolean) => (dark ? PICK.ink : INK.white);

const OWN = {
  wave: '<path d="M3 10.5v3M7.5 7v10M12 3.5v17M16.5 8v8M21 10.5v3"/>',
  pause: '<rect x="14" y="3" width="5" height="18" rx="1"/><rect x="5" y="3" width="5" height="18" rx="1"/>',
};
export type Sign = keyof typeof OWN | keyof typeof ICONS;
/** The icons as the player's drawing has them. */
export const Ic = memo(function Ic({ name, size = 20, color = INK.label, bold = 2, solid }: { name: Sign; size?: number; color?: string; bold?: number; solid?: boolean }) {
  return <SvgXml accessible={false} importantForAccessibility="no" xml={`<svg viewBox="0 0 24 24" fill="${solid ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${bold}" stroke-linecap="round" stroke-linejoin="round">${({ ...ICONS, ...OWN } as Record<string, string>)[name]}</svg>`} width={pt(size)} height={pt(size)} color={color} />;
});

/** OK was pressed. Every button says it in the same way, because couch.ts knows which one is chosen. */
export const Ok = createContext<() => void>(() => {});

/**
 * One thing that can be chosen in the player. Only the one that couch.ts has chosen can have the TV's focus at all, so the TV never moves it by itself: not to a card that has just come,
 * and not away from a button that has gone.
 */
export function Spot({ on, label, hint, role = 'button', state, value, style, children }: { on: boolean; label: string; hint?: string; role?: AccessibilityRole; state?: AccessibilityState; value?: AccessibilityValue; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const view = useRef<ComponentRef<typeof View>>(null), has = useRef(false), ok = useContext(Ok);
  useEffect(() => {
    if (!on) return;
    // More than once, because what has only just come may not be on the glass yet
    const go = () => { if (!has.current) focusOn(view.current); }, all = [0, 40, 140, 400].map((ms) => setTimeout(go, ms));
    return () => all.forEach(clearTimeout);
  }, [on]);
  return (
    <Pressable ref={view} focusable={on} onPress={ok} onFocus={() => { has.current = true; traceFocus(label); }} onBlur={() => { has.current = false; }} tvParallaxProperties={{ enabled: false }} accessible accessibilityRole={role} accessibilityLabel={label} accessibilityHint={hint} accessibilityState={state} accessibilityValue={value}
      accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={ok} style={style}>{children}</Pressable>
  );
}

export interface BtnProps { on: boolean; label?: string; icon?: Sign; /** The one that helps most. It is a little lighter while something else is chosen */ main?: boolean; high?: number; side?: number; size?: number; /** At least so wide, whatever it says */ wide?: number; /** It lies in a menu */ flat?: boolean; /** Its ground, when it isn't the usual one */ ground?: ReactNode; /** Lies on its ground and under its words */ under?: ReactNode; /** false: it fades away, and its ground does so by itself */ seen?: boolean; children: string }
/** What is in here is on its way out. What was pressed in it keeps its white until it has faded, though it isn't chosen any more. */
export const Gone = createContext(false);
export function useShown(on: boolean) { const gone = useContext(Gone), was = useRef(on); if (!gone) was.current = on; return gone ? was.current : on; }
/** A button. */
export function Btn({ on, label, icon, main, high = 48, side = 22, size = 17, wide, flat, ground, under, seen = true, children }: BtnProps) {
  const moves = useMoves(), white = useShown(on);
  return (
    <Spot on={on} label={label ?? children} style={on && !flat && { zIndex: 2 }}>
      <Animated.View collapsable={false} style={[{ minHeight: pt(high), minWidth: wide && pt(wide), paddingHorizontal: pt(side), borderRadius: pt(high / 2), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: pt(7), transform: [{ scale: white ? (flat ? PICK.small : PICK.mid) : 1 }] }, moves({ transform: [300, 'snap'] })]}>
        {ground ?? <View style={[StyleSheet.absoluteFill, { borderRadius: pt(high / 2), backgroundColor: main ? MAIN : FILL, boxShadow: EDGE }]} />}
        <Mark on={white && seen} round={high / 2} flat={flat} />
        {under}
        <Animated.View style={[{ opacity: seen ? 1 : 0 }, moves({ opacity: [200, 'ease'] })]}>
          <Ink on={white} style={{ flexDirection: 'row', alignItems: 'center', gap: pt(7) }}>{(dark) => <>
            {icon && <Ic name={icon} color={inkOf(dark)} />}
            <W size={size} high={21} weight="600" numberOfLines={1} style={{ color: inkOf(dark) }}>{children}</W>
          </>}</Ink>
        </Animated.View>
      </Animated.View>
    </Spot>
  );
}

/** It goes round while somebody waits. With "Reduce Motion" it breathes. */
export function Spin({ size, bold }: { size: number; bold: number }) {
  const calm = useCalm();
  return <Animated.View style={[{ width: pt(size), height: pt(size), borderRadius: pt(size / 2), borderWidth: pt(bold), borderColor: 'rgba(244,245,247,.26)', borderTopColor: INK.label }, { animationName: calm ? { '50%': { opacity: 0.35 } } : { to: { transform: [{ rotate: '360deg' }] } }, animationDuration: calm ? 1400 : 750, animationIterationCount: 'infinite', animationTimingFunction: calm ? 'ease-in-out' : 'linear' } as object]} />;
}
