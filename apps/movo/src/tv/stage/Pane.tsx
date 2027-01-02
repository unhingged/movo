/* What the side menu stands on. On an Apple TV it is glass, as the menu of the system's own app is. An Android TV, and somebody who asked for less transparency, keep the solid ground. */
import { GlassView } from 'expo-glass-effect';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { Old, REAL, useSolid } from './Clear';
import { MENU } from './move';
import { HOLD, made, type Made } from './panes';
import { pt } from './pt';

const Glass = Animated.createAnimatedComponent(GlassView);

export const useMade = (): Made => made({ apple: Platform.OS === 'ios', real: REAL, less: useSolid() });

/** How the glass comes and goes, in ms. It can't fade with the words: a glass in something that fades isn't drawn at all, so it does it by itself and in the same time */
const COMES = MENU.light[0] + MENU.light[1], GOES = MENU.shuts[0] + MENU.shuts[1];

/** Lies under the words, in what gets larger. size: 0 as the closed sign, 1 as the menu. light: how much of it is there */
export function Pane({ of, open, size, light, wide, high, low, round }: { of: Made; open: boolean; size: SharedValue<number>; light: SharedValue<number>; wide: number; high: number; low: number; round: number }) {
  const ms = useCalm() ? MENU.calm : open ? COMES : GOES;
  // Its lower edge goes down with the words, so its round corners and the light along its edge are right at every moment
  const reach = useAnimatedStyle(() => ({ height: Math.min(high, low + (high - low) * size.value) }));
  const there = useAnimatedStyle(() => ({ opacity: light.value })), holds = useAnimatedStyle(() => ({ opacity: light.value * HOLD.much }));
  const shape = { position: 'absolute' as const, left: 0, top: 0, width: wide, borderRadius: round };
  if (of === 'solid') return null;
  return (
    <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
      <Animated.View style={[shape, { boxShadow: `0 0 ${pt(30)}px rgba(0,0,0,.2)` }, reach, there]} />
      {of === 'glass'
        ? <Glass colorScheme="dark" glassEffectStyle={{ style: open ? 'regular' : 'none', animate: true, animationDuration: ms / 1000 }} style={[shape, reach]} />
        : <Animated.View style={[shape, { overflow: 'hidden' }, reach]}><Old on={open} thick ms={ms} /><Animated.View style={[StyleSheet.absoluteFill, { borderRadius: round, backgroundColor: 'rgba(24,25,29,.72)', borderWidth: pt(0.75), borderColor: 'rgba(255,255,255,.14)' }, there]} /></Animated.View>}
      <Animated.View style={[shape, { backgroundColor: `rgb(${HOLD.to},${HOLD.to},${HOLD.to})`, mixBlendMode: 'darken' }, reach, holds]} />
    </View>
  );
}
