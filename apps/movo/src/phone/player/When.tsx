import { AccessibilityInfo, View } from 'react-native';
import { T, useLarge } from '@/look';
import type { Playing } from '@/player';
import { Lone } from './Halves';

/** Subtitles that come too early or too late, moved by half a second at a time. It counts for this film only. */
export function When({ p, onTouch }: { p: Playing; onTouch: () => void }) {
  const large = useLarge(), says = (m: number) => (m ? `${Math.abs(m)} s ${m < 0 ? 'earlier' : 'later'}` : 'As they are'), by = (d: number) => () => { const to = Math.max(-30, Math.min(30, p.move + d)); p.setMove(to); AccessibilityInfo.announceForAccessibility(says(to)); onTouch(); };
  const middle = <T kind="small" tone="label2" num center style={{ minWidth: 88 }}>{says(p.move)}</T>;
  return (
    <View style={{ gap: 6 }}>
      {large && middle}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}><Lone onPress={by(-0.5)} hint="By half a second">Earlier</Lone></View>
        {!large && middle}
        <View style={{ flex: 1 }}><Lone onPress={by(0.5)} hint="By half a second">Later</Lone></View>
      </View>
    </View>
  );
}
