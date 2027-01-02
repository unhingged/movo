import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useColours, useDark } from '../look';

const REAL = Platform.OS === 'ios' && isLiquidGlassAvailable();

/** Something that stands while the rest scrolls under it. Only for bars: glass on glass can't be read. It is solid where there is no glass, and the device makes it solid with "Reduce transparency". */
export function Glass({ round = 24, style, children }: { round?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const c = useColours(), dark = useDark(), shape: ViewStyle = { borderRadius: round, overflow: 'hidden' };
  if (REAL) return <GlassView glassEffectStyle="regular" tintColor={c.glass} style={[shape, style]}>{children}</GlassView>;
  if (Platform.OS === 'ios') return <View style={[shape, { borderWidth: StyleSheet.hairlineWidth, borderColor: c.glassEdge }, style]}><BlurView intensity={60} tint={dark ? 'dark' : 'light'} style={[StyleSheet.absoluteFill, { backgroundColor: c.glass }]} />{children}</View>;
  return <View style={[shape, { backgroundColor: c.raise, elevation: 6 }, style]}>{children}</View>;
}

/** What lies on a film is the device's own glass on Apple from iOS 26 on. Android and older iPhones have a still dark surface. With "Reduce transparency" the device makes the glass solid by itself. */
export const FILM_GLASS = REAL;
/** How long it takes to come and to go */
export const OVER_TIME = 220;
/** The dark layer between a film and clear glass, so a white sign can be read on snow. Apple gives 35 % for it */
export const OVER_DIM = 'rgba(0,0,0,.35)';

export interface OverProps {
  /** Half its height, for something round */
  round: number;
  /** For menus and cards, and for everything that lies on the bare film. Without it: buttons over the dark layer, only there clear glass can be read on snow */
  thick?: boolean;
  /** It comes and goes by itself. Never fade what stands around it: the device leaves the glass away then, and it comes back all at once */
  seen?: boolean;
  /** The device moves it under a finger */
  answers?: boolean;
  /** Where it stands and how large it is */
  style?: StyleProp<ViewStyle>;
  /** How things stand in it */
  inner?: StyleProp<ViewStyle>;
  children?: ReactNode;
}
/** Something that lies on a film: a button, a pill, a menu, a card. Always dark, with white signs. Never put one into another. */
export function Over(props: OverProps) {
  const { round, thick, seen = true, style, inner, children } = props;
  if (FILM_GLASS) return <Clear {...props} />;
  return <Animated.View style={[{ borderRadius: round, backgroundColor: thick ? '#26272b' : 'rgba(33,34,38,.8)' }, style, fades(seen)]}><View style={inner}>{children}</View></Animated.View>;
}
const fades = (seen: boolean) => ({ opacity: seen ? 1 : 0, transitionProperty: 'opacity', transitionDuration: OVER_TIME }) as const;

/**
 * The device's glass can't fade: it goes and comes in a single picture. So a surface as light as the glass stands in while it comes and goes, and that one fades.
 * The colours are measured: what the glass makes out of white and out of black.
 */
function Clear({ round, thick, seen = true, answers, style, inner, children }: OverProps) {
  const real = useStood(seen, OVER_TIME), solid = useSolid();
  return (
    <GlassView glassEffectStyle={{ style: !real ? 'none' : thick ? 'regular' : 'clear', animate: false }} colorScheme="dark" tintColor={thick ? 'rgba(24,25,29,.55)' : /* So dark that white signs stand at 4.5 to 1 also on snow: with .45 it is 4.66 */ 'rgba(29,30,34,.48)'} isInteractive={answers} style={[{ borderRadius: round }, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: real ? 0 : 1 }]}><Animated.View style={[{ flex: 1, borderRadius: round, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,.3)', backgroundColor: solid ? STANDS.solid : thick ? STANDS.thick : STANDS.clear }, fades(seen)]} /></View>
      <Animated.View style={[inner, fades(seen)]}>{children}</Animated.View>
    </GlassView>
  );
}
/** The glass itself is only there when what stands in for it has come, and it goes at once. */
function useStood(seen: boolean, ms: number, from = seen) {
  const [there, come] = useState(from);
  useEffect(() => { if (!seen) { come(false); return; } const t = setTimeout(() => come(true), ms); return () => clearTimeout(t); }, [seen, ms]);
  return seen && there;
}
const STANDS = { clear: 'rgba(52,53,57,.48)', thick: 'rgba(52,53,55,.83)', solid: '#0e0f11' };
/** "Reduce Transparency": the device makes its glass solid by itself */
function useSolid() {
  const [solid, set] = useState(false);
  useEffect(() => { void AccessibilityInfo.isReduceTransparencyEnabled().then(set); const x = AccessibilityInfo.addEventListener('reduceTransparencyChanged', set); return () => x.remove(); }, []);
  return solid;
}

/** "Increase Contrast" on an iPhone, and high contrast text on Android */
function useSharp() {
  const [sharp, set] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios'; void (ios ? AccessibilityInfo.isDarkerSystemColorsEnabled() : AccessibilityInfo.isHighTextContrastEnabled()).then(set);
    const x = ios ? AccessibilityInfo.addEventListener('darkerSystemColorsChanged', set) : AccessibilityInfo.addEventListener('highTextContrastChanged', set); return () => x.remove();
  }, []);
  return sharp;
}
/** light and dark as the page is. film: always dark, over a film and on a TV */
export type Lit = 'light' | 'dark' | 'film';
interface Coat { veil?: string; /** Over the glass, so that words can be read on white and on black */ tint: string; /** As light as that glass: it stands in while the glass comes and goes */ stands: string; solid: string; edge: string; ink: string; sub: string; /** The ground of a button in it */ part: string; ready: string; need: string; fail: string; drop: string }
const DARKER = { ink: '#f4f5f7', sub: '#dcdfe5', ready: '#62d38f', need: '#ffb765', fail: '#ff9f94' };
/** The colours of prototype/player/messages/pill.css. Measured on an iPhone over pure white and pure black: words at least 4.9 to 1, also on the button, and signs at least 3.1 */
const COATS: Record<Lit, Coat> = {
  light: { /* A stronger tint hardly changes light glass over black, and the signs had only 2.7 there. So white lies on it as well */ veil: 'rgba(255,255,255,.2)', tint: 'rgba(250,250,252,.6)', stands: 'rgba(250,250,254,.73)', solid: '#ffffff', edge: 'rgba(14,15,18,.16)', ink: '#0e0f12', sub: '#33363c', part: 'rgba(14,15,18,.08)', ready: '#11652f', need: '#874700', fail: '#b3221a', drop: '0 10px 28px -8px rgba(8,9,12,.32)' },
  dark: { ...DARKER, tint: 'rgba(34,36,41,.68)', stands: 'rgba(41,43,48,.8)', solid: '#2b2d32', edge: 'rgba(255,255,255,.12)', part: 'rgba(255,255,255,.12)', drop: '0 10px 28px -8px rgba(0,0,0,.6)' },
  film: { ...DARKER, ink: '#ffffff', tint: 'rgba(24,25,29,.62)', stands: 'rgba(35,35,39,.77)', solid: '#26272b', edge: 'rgba(255,255,255,.14)', part: 'rgba(255,255,255,.14)', drop: '0 10px 28px -10px rgba(0,0,0,.6)' },
};
export const coatOf = (lit: Lit) => COATS[lit];

/** What floats over the app by itself, over whatever page there is: the small message. Glass on Apple, solid on Android, and solid with an edge for whoever wants more contrast. It lies behind what stands in it and fills its place. Never fade what stands around it. */
export function Floats({ lit, round, seen, comes, there }: { lit: Lit; round: number; seen: boolean; /** How long it takes to come */ comes: number; /** From 0 to 1: how far it has come. What stands in for the glass fades with it */ there: SharedValue<number> }) {
  const c = COATS[lit], sharp = useSharp(), still = useSolid(), solid = Platform.OS !== 'ios' || still || sharp, real = useStood(seen, comes, false), fade = useAnimatedStyle(() => ({ opacity: there.value })), fill = StyleSheet.absoluteFill, shape = { borderRadius: round };
  return (
    <View pointerEvents="none" style={fill}>
      <Animated.View style={[fill, shape, { boxShadow: c.drop }, fade]} />
      {!solid && FILM_GLASS && <GlassView glassEffectStyle={{ style: real ? 'regular' : 'none', animate: false }} colorScheme={lit === 'light' ? 'light' : 'dark'} tintColor={c.tint} style={[fill, shape]} />}
      {!solid && FILM_GLASS && !!c.veil && <View style={[fill, shape, { backgroundColor: c.veil, opacity: real ? 1 : 0 }]} />}
      {!solid && !FILM_GLASS && <Animated.View style={[fill, shape, { overflow: 'hidden' }, fade]}><BlurView intensity={60} tint={lit === 'light' ? 'light' : 'dark'} style={fill} /></Animated.View>}
      <View style={[fill, { opacity: real && !solid && FILM_GLASS ? 0 : 1 }]}><Animated.View style={[{ flex: 1, backgroundColor: solid ? c.solid : c.stands, borderWidth: sharp ? 1.5 : solid ? 1 : StyleSheet.hairlineWidth, borderColor: sharp ? c.ink : solid ? c.edge : 'rgba(255,255,255,.3)' }, shape, fade]} /></View>
    </View>
  );
}
