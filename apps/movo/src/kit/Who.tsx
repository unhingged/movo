import { Image, type ImageProps } from 'expo-image';
import { useState } from 'react';
import { PixelRatio, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { art } from '../api/client';
import { makerPicture } from '../api/titles';
import { DEVICE } from '../api/device';
import { mix, T, useCalm, useColours, veil } from '../look';

/** "Ellen Burstyn" is EB, "Zendaya" is Z, "F. Murray Abraham" is FA. Small words such as "de" don't count. */
export function lettersOf(name: string): string {
  const w = name.replace(/[.']/g, '').split(/[\s-]+/).filter((x) => /^\p{Lu}/u.test(x)), first = [...(w[0] ?? name)][0] ?? '', last = w.length > 1 ? [...w.at(-1)!][0]! : '';
  return (first + last).toUpperCase();
}

/** Whose small picture has been seen. Where the same face is larger, it shows that one until the large one is there, so nobody turns into letters on the way to their page. */
const seen = new Set<number>();

/** Somebody who made a film or is in it: their picture in a circle, and their letters where there is none. The name stands beside it, so a screen reader leaves this out. none: movo knows that there is no picture. */
export function Who({ of: p, size, round: r = size / 2, onShown, style }: { of: { id: number; name: string; hasPicture?: boolean }; size: number; /** Its corner, half of its size by itself. <Lifts> reads it on Android, so what grows is a circle from the start */ round?: number; onShown?: () => void; style?: StyleProp<ViewStyle> }) {
  const c = useColours(), calm = useCalm(), [failed, setFailed] = useState<number>(), round = { borderRadius: r }, little = PixelRatio.getPixelSizeForLayoutSize(size) <= 185;
  const face = (small: boolean, more: ImageProps) => <Image accessible={false} source={art(makerPicture(p.id, small))} recyclingKey={`person ${p.id}`} contentFit="cover" contentPosition={{ left: '50%', top: '20%' }} cachePolicy="memory-disk" style={StyleSheet.absoluteFill} {...more} />;
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: size, height: size, ...round, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: mix(c.label, c.ground, 0.11) }, style]}>
      {/* The letters lie under the picture, so one that doesn't come leaves them there */}
      <T allowFontScaling={false} center style={[/* A TV has movo's own font, where the weight is a file of its own */ DEVICE.tv ? { fontFamily: 'MovoSans-SemiBold', fontSize: size * 0.3, lineHeight: size * 0.42, letterSpacing: size * -0.006 } : { fontSize: size * 0.34, lineHeight: size * 0.42, fontWeight: '600', letterSpacing: size * -0.007 }, { color: c.label2 }]}>{lettersOf(p.name)}</T>
      {/* The pictures are upright, and a face is a little above their middle */}
      {p.hasPicture && !little && seen.has(p.id) && face(true, {})}
      {p.hasPicture && failed !== p.id && face(little, { transition: { duration: calm ? 0 : 180, skipOnCacheHit: 'memory' }, onDisplay: () => { if (little) seen.add(p.id); onShown?.(); }, onError: () => setFailed(p.id) })}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, round, { borderWidth: DEVICE.tv ? 1 : StyleSheet.hairlineWidth, borderColor: veil(c.label, 0.22) }]} />
    </View>
  );
}
