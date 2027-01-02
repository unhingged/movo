/* The glass of an Apple TV. Everything over a film is made of it. What floats over a page can be too, see PAGES. What stands in a page itself, a card, a cover or a list, never is. */
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useFocusEffect } from 'expo-router';
import { createContext, memo, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { FADES } from './move';
import { pt } from './pt';

/** Whether this Apple TV has the system's glass */
export const REAL = Platform.OS === 'ios' && isLiquidGlassAvailable();
const DROID = Platform.OS === 'android', Blur = Animated.createAnimatedComponent(BlurView);

// Somebody asked the TV for less transparency. One question for all of them
let solid = false, asked = false;
const ears = new Set<() => void>(), put = (x: boolean) => { if (x === solid) return; solid = x; ears.forEach((f) => f()); };
function hear(f: () => void) {
  ears.add(f);
  if (!asked && Platform.OS === 'ios') { asked = true; void AccessibilityInfo.isReduceTransparencyEnabled().then(put).catch(() => {}); AccessibilityInfo.addEventListener('reduceTransparencyChanged', put); }
  return () => void ears.delete(f);
}
export const useSolid = () => useSyncExternalStore(hear, () => solid);
/** The one switch for glass outside the player: menus, buttons and dots. It is off, and all of them look as they did before there was any. The player has its glass either way. */
const PAGES: boolean = false;
/** Whether something in a page is made of glass: this TV has it, the switch is on, and nobody asked for less transparency. */
export const useGlass = () => !useSolid() && REAL && PAGES;

/**
 * bare: it lies on a picture that nothing darkens. thick: it has many words, a menu or a card. Without either it lies over the dark layer of a film.
 * The tints are as dark as white words need on snow. `stands` is what the glass makes of a middling picture, for the moments in which it can't be there itself.
 */
const TONE = {
  film: { style: 'clear', tint: 'rgba(60,62,68,.4)', stands: 'rgba(52,53,57,.48)' },
  bare: { style: 'clear', tint: 'rgba(29,30,34,.34)', stands: 'rgba(52,53,57,.4)' },
  thick: { style: 'regular', tint: 'rgba(38,39,44,.62)', stands: 'rgba(52,53,55,.83)' },
} as const;

/** The thin light around glass, as the page of a movie has it in its drawing. The TV's own edge is hardly there over a dark picture. */
const LIGHT = `inset 0 ${pt(0.75)}px ${pt(0.5)}px rgba(255,255,255,.42), inset 0 ${pt(-0.75)}px ${pt(0.5)}px rgba(255,255,255,.26), inset 0 0 0 ${pt(0.75)}px rgba(255,255,255,.12)`;

export interface ClearProps {
  thick?: boolean;
  bare?: boolean;
  /** In points of the drawing */
  round: number;
  /** It comes and goes by itself. Never fade what stands around it: the TV leaves the glass away then, and it comes back all at once */
  seen?: boolean;
  /** How long that takes */
  ms?: number;
  /** Something around it fades right now, so a still surface that can fade along takes its place */
  still?: boolean;
}
/** It fills what it stands in and lies under everything else there. */
export const Clear = memo(function Clear({ thick, bare, round, seen = true, ms = 220, still }: ClearProps) {
  // It begins empty, so what has just come fades in too. Where all of it fades in, it is there from the start. After that it changes together with the words on it
  const [here, come] = useState(!!still && seen), on = seen && here, less = useSolid(), calm = useCalm(), tone = TONE[thick ? 'thick' : bare ? 'bare' : 'film'], shape: ViewStyle = { borderRadius: pt(round) };
  const fade = (is: boolean, long = calm ? 120 : ms) => [{ opacity: is ? 1 : 0 }, { transitionProperty: 'opacity', transitionDuration: long, transitionTimingFunction: 'ease' } as object];
  useEffect(() => come(true), []);
  return (
    <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, shape, { boxShadow: DROID ? (thick ? `0 ${pt(8)}px ${pt(24)}px rgba(0,0,0,.45)` : undefined) : thick ? `0 ${pt(24)}px ${pt(60)}px ${pt(-16)}px rgba(0,0,0,.6)` : `0 ${pt(6)}px ${pt(20)}px ${pt(-8)}px rgba(0,0,0,.3)` }, ...fade(on)]} />
      {REAL && !less ? <>
        <GlassView colorScheme="dark" glassEffectStyle={{ style: !on || still ? 'none' : tone.style, animate: !still, animationDuration: ms / 1000 }} tintColor={tone.tint} style={[StyleSheet.absoluteFill, shape]} />
        {still !== undefined && <Animated.View style={[StyleSheet.absoluteFill, shape, { backgroundColor: tone.stands }, ...fade(on && still, still ? 0 : ms)]} />}
        {bare && <Animated.View style={[StyleSheet.absoluteFill, shape, { boxShadow: LIGHT }, ...fade(on)]} />}
      </> : DROID || less ? <Animated.View style={[StyleSheet.absoluteFill, shape, { backgroundColor: less ? '#2a2b2f' : thick ? '#26272b' : 'rgba(33,34,38,.8)' }, ...fade(on)]} />
        : <View style={[StyleSheet.absoluteFill, shape, { overflow: 'hidden' }]}><Old on={on} thick={thick} ms={ms} /><Animated.View style={[StyleSheet.absoluteFill, shape, { backgroundColor: thick ? 'rgba(38,39,44,.76)' : 'rgba(66,68,74,.5)', borderWidth: pt(0.75), borderColor: 'rgba(255,255,255,.26)' }, ...fade(on)]} /></View>}
    </View>
  );
});

/** An Apple TV that has no glass yet blurs what is behind it. */
export function Old({ on, thick, ms }: { on: boolean; thick?: boolean; ms: number }) {
  const much = useSharedValue(0), animated = useAnimatedProps(() => ({ intensity: much.value }));
  useEffect(() => { much.value = withTiming(on ? (thick ? 70 : 14) : 0, { duration: ms, reduceMotion: FADES }); }, [on]);
  return <Blur tint="dark" animatedProps={animated} style={StyleSheet.absoluteFill} />;
}

/** What is in here fades as a whole right now, or is about to. */
export const Fading = createContext(false);
/** So long a page and what is in it takes to be there completely: longer than PAGE, than what fades in later (COMES), and than the top of Home when one comes back to it */
const THERE = 420;
/** Glass on something that stands in a page. Pages fade when they change, so it is there as soon as its page has come, and not before. */
export function ClearHere(props: Omit<ClearProps, 'still'>) {
  const fading = useContext(Fading), [there, come] = useState(false);
  useFocusEffect(useCallback(() => {
    if (fading) return;
    const t = setTimeout(() => come(true), THERE);
    return () => { clearTimeout(t); come(false); };
  }, [fading]));
  return <Clear {...props} still={fading || !there} />;
}
