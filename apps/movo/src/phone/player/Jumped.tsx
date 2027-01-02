import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Over } from '@/kit';
import { T } from '@/look';
import type { Shape } from './shape';
import { middleOf, type Sizes } from './sizes';

export interface Jump { by: number; /** Subtitles show until it is back where it was */ lent: boolean; /** By a button, so the buttons are there */ pressed: boolean; n: number }

/** Ten seconds were jumped, and where to. */
export function Jumped({ jump: { by, lent, pressed, n }, shape: s, z }: { jump: Jump; shape: Shape; z: Sizes }) {
  const { picture: r } = s, [seen, see] = useState(true), [there, stay] = useState(true), /* Lying down the camera is at one of the sides */ far = s.kind === 'wide';
  useEffect(() => { stay(true); see(true); const ends = lent ? 1000 : 500, a = setTimeout(() => see(false), ends), b = setTimeout(() => stay(false), ends + 300); return () => { clearTimeout(a); clearTimeout(b); }; }, [n, lent]);
  if (!there) return null;
  return (
    <View collapsable={false} pointerEvents="none" /* A screen reader has the button of the same name */ accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute' }, /* Lying down the title is where it stands otherwise */ far && pressed ? { bottom: s.height - middleOf(s, z) + z.ten / 2 + 10 } : { top: r.y + r.h / 2 + 44 }, by < 0 ? { left: far ? z.left : r.x + 16 } : { right: far ? z.right : s.width - r.x - r.w + 16 }]}>
      <Over thick round={16} seen={seen} inner={{ paddingHorizontal: 14, paddingVertical: 6 }}><T kind="smallStrong" maxFontSizeMultiplier={1.4} style={{ fontSize: 15, lineHeight: 20, color: '#fff' }}>{by < 0 ? `10 seconds back${lent ? ', with subtitles' : ''}` : '10 seconds on'}</T></Over>
    </View>
  );
}
