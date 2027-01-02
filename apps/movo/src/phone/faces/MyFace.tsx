import { View } from 'react-native';
import { Face } from '@/faces/Face';
import { called, type Faced } from '@/faces/regulars';
import { useWorn } from '@/faces/wish';
import { Press } from '@/kit';
import { Pencil } from './Tick';

/** Your own face, large, with a pencil on its edge. onPress: missing where nobody can choose, such as with an older movo or out of reach. Then it is only the face. */
export function MyFace({ of: p, size, pencil, right, bottom, onPress }: { of: Faced; size: number; pencil: number; right: number; bottom: number; onPress?: () => void }) {
  const now = called(useWorn(p), p.name), face = <Face of={p} size={size} />;
  if (!onPress) return face;
  return <Press label={`Change your picture. Now: ${now}`} round={size / 2} sink={0.96} onPress={onPress} style={{ width: size, height: size }}><View>{face}<Pencil size={pencil} right={right} bottom={bottom} /></View></Press>;
}
