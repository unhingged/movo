import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Over } from '@/kit';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Icon } from '@/look';
import type { Level } from './levels';
import type { Shape } from './shape';
import type { Sizes } from './sizes';

/** How bright or how loud it is right now, at the edge where the finger pulls. It leaves by itself soon after. */
export function Dial({ which, on, value, shape: s, z }: { which: Level; on: boolean; value: SharedValue<number>; shape: Shape; z: Sizes }) {
  const high = s.pad ? 180 : 132, [none, setNone] = useState(false), fills = useAnimatedStyle(() => ({ transform: [{ translateY: high * (1 - value.value) }] }));
  useAnimatedReaction(() => value.value <= 0.001, (is, was) => { if (is !== was) runOnJS(setNone)(is); });
  const [there, setThere] = useState(on);
  useEffect(() => { if (on) { setThere(true); return; } const t = setTimeout(() => setThere(false), 260); return () => clearTimeout(t); }, [on]);
  if (!there) return null;
  return (
    <View testID={`dial-${which}`} collapsable={false} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: (s.height - high - 64) / 2, [which === 'light' ? 'left' : 'right']: (which === 'light' ? z.left : z.right) + 6 }}>
      <Over thick round={23} seen={on} inner={{ alignItems: 'center', gap: 12, paddingTop: 14, paddingHorizontal: 12, paddingBottom: 16 }}>
      <Icon name={which === 'light' ? 'sun' : none ? 'mute' : 'sound'} size={22} color="#fff" />
      <View style={{ width: 6, height: high, borderRadius: 3, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,.28)' }}><Animated.View style={[{ width: 6, height: high, borderRadius: 3, backgroundColor: '#fff' }, fills]} /></View>
      </Over>
    </View>
  );
}
