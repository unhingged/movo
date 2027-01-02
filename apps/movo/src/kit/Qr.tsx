import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { qr } from '../look/qr';

/** A picture that a phone's camera reads. White with a rim, also in the dark, or some cameras don't see it. */
export function Qr({ text, size, label }: { text: string; size: number; label: string }) {
  const m = qr(text), n = (m?.length ?? 0) + 8;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: size, height: size, borderRadius: size * 0.06, backgroundColor: '#fff', overflow: 'hidden' }}>
      {m && <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`}><Path fill="#0b0c0f" d={m.flatMap((line, y) => line.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')} /></Svg>}
    </View>
  );
}
