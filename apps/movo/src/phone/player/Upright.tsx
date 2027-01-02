import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { OVER_TIME } from '@/kit';
import { clock, T } from '@/look';
import type { Playing } from '@/player';
import { Bar } from './Bar';
import type { Shape } from './shape';

/** What lies on the picture only while the device stands upright: the time and the bar. The buttons are in Always. The name, the lists and the lock have no room here: they stand under the picture, or come when it lies. */
export function Upright({ p, shape: s, on, there, wrong, onPull }: { p: Playing; shape: Shape; on: boolean; /** The film is known, and nothing is wrong */ there: boolean; /** Something is wrong, or it isn't open yet after that. The bar stays, as dark as the rest, and says where it was */ wrong: boolean; /** A finger is on the bar */ onPull: (on: boolean) => void }) {
  const f = p.film, { picture: r } = s, dim = on && wrong && !!f;
  const at = Math.floor(p.at), ahead = Math.ceil(p.ahead / 5) * 5, [finger, setFinger] = useState<number | null>(null), says = Math.floor(finger ?? at), time = { color: 'rgba(255,255,255,.78)', fontSize: 13, lineHeight: 16, fontWeight: '500' } as const;
  return (
    <View pointerEvents={on && there ? 'box-none' : 'none'} accessibilityElementsHidden={!on || !there} importantForAccessibility={on && there ? 'auto' : 'no-hide-descendants'} style={StyleSheet.absoluteFill}>
      {f && (there || p.length > 0) && (
        <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 10, height: 16, left: 16, right: 16, top: r.y + r.h - 31 }, { opacity: on && there ? 1 : dim ? 0.42 : 0, transitionProperty: 'opacity', transitionDuration: OVER_TIME }]}>
          <T kind="tiny" num accessible={false} maxFontSizeMultiplier={1.24} style={time}>{clock(says)}</T>
          <Bar at={at} length={p.length} ahead={ahead} chapters={f.chapters} strip={f.strip} kind={s.kind} pad={s.pad} onJump={p.jump} onPull={onPull} onSeek={setFinger} />
          <T kind="tiny" num accessible={false} maxFontSizeMultiplier={1.24} style={[time, { textAlign: 'right' }]}>{`-${clock(Math.max(0, p.length - says))}`}</T>
        </Animated.View>
      )}
    </View>
  );
}
