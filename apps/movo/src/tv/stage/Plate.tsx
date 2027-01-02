import { createContext, useContext } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useCalm } from '@/look';
import { pt } from './pt';
import { Shade } from './Shade';

const DROID = Platform.OS === 'android';
/** How strong the white of a plate is: while it only lies there, while what belongs to it is chosen, and while it is chosen itself (from its top to its bottom). */
const WHITE = { rests: 0.12, near: 0.1, on: [0.3, 0.2] } as const;
/** How much of that white there may be, 0 to 1: on a bright picture less, or white words on it can't be read. Its edge of light stays as it is (bright.ts). */
export const Plates = createContext(1);
/** Its edge when it is chosen: light falls from above. */
const EDGE = { borderTopColor: 'rgba(255,255,255,.75)', borderLeftColor: 'rgba(255,255,255,.25)', borderRightColor: 'rgba(255,255,255,.25)', borderBottomColor: 'rgba(255,255,255,.08)' };

/**
 * What words lie on that can be chosen and aren't a button: the words of an episode, a copy, a part of the information. An Apple TV makes it paler and gives it an edge of light, and keeps solid white for buttons.
 * It fills what it lies in and stands behind its words. bare: without being chosen there is nothing of it. near: what belongs to it is chosen, like the picture over the words of an episode.
 */
export function Plate({ on, near, bare, round }: { on: boolean; near?: boolean; bare?: boolean; round: number }) {
  const calm = useCalm(), share = useContext(Plates), fades = (seen: boolean) => ({ opacity: seen ? 1 : 0, transitionProperty: 'opacity', transitionDuration: calm ? 120 : seen ? 140 : 300, transitionTimingFunction: 'ease' }) as const, fills = [StyleSheet.absoluteFill, { borderRadius: round, overflow: 'hidden' as const }];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {!bare && <View style={[fills, { backgroundColor: `rgba(255,255,255,${WHITE.rests * share})`, borderWidth: pt(0.5), borderColor: 'rgba(255,255,255,.08)' }]} />}
      {near !== undefined && <Animated.View style={[fills, { backgroundColor: `rgba(255,255,255,${WHITE.near * share})` }, fades(near && !on)]} />}
      <Animated.View style={[fills, fades(on)]}>
        <Shade colour="#ffffff" stops={[[WHITE.on[0] * share, 0], [WHITE.on[1] * share, 0.6], [WHITE.on[1] * share, 1]]} style={StyleSheet.absoluteFill} />
        <View style={[fills, DROID ? { borderWidth: pt(3), borderColor: '#fff' } : { borderWidth: pt(0.75), ...EDGE }]} />
      </Animated.View>
    </View>
  );
}
