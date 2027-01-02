import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useInks } from '@/phone/find/white';
import { letteringReady, lettersOf } from './letters';
import { FADES } from './move';
import { pt } from './pt';
import { Title } from './W';

/** The name of a title on its picture: its own lettering, standing on its lowest line, or its name in movo's font. As phone/find/name.tsx, in the sizes of a TV. sizes: of a short, a long and a very long name. */
export function Name({ id, title, none, waited, width = 330, height = 104, sizes = [[48, 48], [38, 40], [30, 33]], place = 72, wide: most = 460 }: { id: string; title: string; none?: boolean; /** Its place was there first, so it fades in */ waited?: boolean; width?: number; height?: number; sizes?: [number, number][]; /** So high its place is until it is there, and so wide a name without a lettering gets */ place?: number; wide?: number }) {
  const [, draw] = useState(0), of = none ? null : lettersOf(id), [late] = useState(waited || of === undefined);
  useInks();
  useEffect(() => {
    if (none || lettersOf(id) !== undefined) return;
    let here = true;
    void letteringReady(id).then(() => { if (here) draw((n) => n + 1); });
    return () => { here = false; };
  }, [id, none]);
  const comes = late ? FadeIn.duration(240).reduceMotion(FADES) : undefined;
  if (of === null) { const [size, high] = sizes[title.length > 40 ? 2 : title.length > 20 ? 1 : 0]!; return <Animated.View entering={comes}><Title size={size} high={high} accessibilityRole="header" style={{ color: '#fff', maxWidth: pt(most) }}>{title}</Title></Animated.View>; }
  // Its place stays free until it is there. What stands under it keeps its place in any case: all of this hangs from its lowest line
  if (!of) return <View accessible accessibilityRole="header" accessibilityLabel={title} style={{ height: pt(place) }} />;
  const wide = Math.min(width, height * of.ratio);
  return <Animated.View entering={comes}><Image accessible accessibilityRole="header" accessibilityLabel={title} source={of.ref} contentFit="cover" transition={0} style={{ width: pt(wide), height: pt(wide / of.ratio) }} /></Animated.View>;
}
