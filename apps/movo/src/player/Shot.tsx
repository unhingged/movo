import { Image } from 'expo-image';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { PlayStrip } from '../api/types';
import { cutAt } from './cut';
import { sheetAt } from './strip';

/** One small picture out of a sheet: what the film shows at that second. Black until its sheet is there. */
export function Shot({ strip: s, at, width, round = 10, style }: { strip: PlayStrip; at: number; width: number; round?: number; style?: StyleProp<ViewStyle> }) {
  const c = cutAt(s, at), high = (width * 9) / 16;
  return (
    <View style={[{ width, height: high, borderRadius: round, overflow: 'hidden', backgroundColor: '#000' }, style]}>
      {/* A sheet of its own each: otherwise the old one would stay for a moment, cut at the new place. The last one can have fewer rows */}
      <Image key={c.sheet} source={{ uri: sheetAt(s, c.sheet) }} cachePolicy="memory" contentFit="cover" contentPosition="top left" transition={0} accessible={false} style={{ position: 'absolute', left: -c.column * width, top: -c.row * high, width: s.across * width, height: rowsOf(s, c.sheet) * high }} />
    </View>
  );
}
const rowsOf = (s: PlayStrip, sheet: number) => Math.min(s.down, Math.ceil((s.count - sheet * s.across * s.down) / s.across));
