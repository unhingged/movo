import { StyleSheet, View } from 'react-native';
import { hue } from '../look';
import { pt } from '../tv/stage/pt';
import { W } from '../tv/stage/W';
import { letterOf, type Faced } from './regulars';

/** Somebody's letter on their own colour, in the TV's own font. */
export function Letter({ of: p, size }: { of: Faced; size: number }) {
  const h = hue(p.id, 47, 40), n = size / pt(1);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: `hsl(${h},24%,31%)` }}>
      <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: `linear-gradient(160deg, hsl(${h}, 22%, 38%), hsl(${h}, 26%, 24%))` }]} />
      <W size={n * 0.44} high={n * 0.56} weight="600" maxFontSizeMultiplier={1} style={{ color: `hsl(${h},40%,92%)` }}>{letterOf(p.name)}</W>
    </View>
  );
}
