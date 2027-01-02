import { View } from 'react-native';
import { hue, T, useDark } from '../look';
import { letterOf, type Faced } from './regulars';

/** Somebody, as the first letter of their name. The same person always has the same colour. */
export function Letter({ of: p, size }: { of: Faced; size: number }) {
  const dark = useDark(), h = hue(p.id, 47, 40);
  return <View style={{ width: size, height: size, borderRadius: size, alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? `hsl(${h},24%,31%)` : `hsl(${h},31%,84%)`, experimental_backgroundImage: dark ? `linear-gradient(160deg, hsl(${h}, 22%, 38%), hsl(${h}, 26%, 24%))` : `linear-gradient(160deg, hsl(${h}, 34%, 89%), hsl(${h}, 28%, 78%))`, boxShadow: dark ? 'inset 0 0.5px 0 rgba(255,255,255,0.2)' : 'inset 0 0 0 0.5px rgba(14,15,18,0.12)' }}><T maxFontSizeMultiplier={1} style={{ fontSize: size * 0.44, lineHeight: size * 0.56, fontWeight: '700', color: dark ? `hsl(${h},40%,92%)` : `hsl(${h},45%,20%)` }}>{letterOf(p.name)}</T></View>;
}
