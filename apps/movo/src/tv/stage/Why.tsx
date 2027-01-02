import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { pt } from './pt';
import { Sign } from './Sign';
import { TOP } from './sizes';
import { W } from './W';

/** Its measures: TOP.why, and BEST.why on the large pictures. */
interface Measures { high: number; side: number; round: number; size: number; line: number; weight: '500' | '600'; /** A thin light edge around it */ edge: number }
/** A few words in a small dark frame over the name of a title: why it is shown, or a prize. star: it is a number, what others say how good it is. */
export const Why = ({ as: m = TOP.why, children, star, style }: { as?: Measures; children: ReactNode; star?: boolean; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ minHeight: pt(m.high), flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: pt(3), paddingHorizontal: pt(m.side), borderRadius: pt(m.round), borderWidth: pt(m.edge), borderColor: 'rgba(255,255,255,.18)', backgroundColor: 'rgba(0,0,0,.44)' }, style]}>
    {star && <Sign name="star" size={m.size - 1} color="#fff" solid />}<W size={m.size} high={m.line} weight={m.weight} num numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{children}</W>
  </View>
);
