import { View } from 'react-native';
import { Button } from '@/kit';
import { Icon, T } from '@/look';
import type { Shape } from './shape';

/** The picture is in the small window of the device, over other apps. */
export const Apart = ({ shape: s, onBack }: { shape: Shape; onBack: () => void }) => (
  <View style={{ position: 'absolute', left: s.picture.x, top: s.picture.y, width: s.picture.w, height: s.picture.h, backgroundColor: '#0b0c0e', alignItems: 'center', justifyContent: 'center', padding: 12, gap: 4 }}>
    {s.kind !== 'tall' && <View style={{ marginBottom: 8 }}><Icon name="small" size={40} tone="label2" /></View>}
    <T kind="name" center maxFontSizeMultiplier={1.4} style={{ fontSize: 18, lineHeight: 23 }}>It plays in the small window</T>
    {s.kind !== 'tall' && <T tone="label2" center maxFontSizeMultiplier={1.4} style={{ fontSize: 16, lineHeight: 21, marginBottom: 12 }}>You can go on with something else meanwhile.</T>}
    <View style={{ marginTop: 10 }}><Button main words={16} onPress={onBack}>Bring it back</Button></View>
  </View>
);
