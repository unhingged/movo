import { View } from 'react-native';
import { T } from '@/look';
import type { Playing } from '@/player';
import type { Shape } from './shape';

/** The film plays on a TV nearby, so there is nothing to see here. The buttons go on working. It also covers what the device would write there itself. */
export function Airing({ p, shape: s }: { p: Playing; shape: Shape }) {
  // The round buttons stay in the middle. Lying down it stands above them, upright there is only room below them, over the bar
  const tall = s.kind === 'tall', { picture: r } = s, lost = p.subtitle && !p.subtitle.picture ? "movo's subtitles don't show on the TV." : '', most = tall ? 1.15 : 1.3;
  return (
    <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`Playing on your TV. The buttons here go on working. ${lost}`.trim()} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, alignItems: 'center', justifyContent: tall ? 'flex-end' : 'flex-start', gap: tall ? 1 : 4, paddingHorizontal: 16, paddingTop: tall ? 0 : 72, paddingBottom: tall ? 37 : 0, backgroundColor: '#0b0c0e' }}>
      <T kind="name" accessibilityRole="none" center numberOfLines={1} maxFontSizeMultiplier={most} style={{ fontSize: tall ? 18 : 20, lineHeight: tall ? 23 : 26, color: '#fff' }}>Playing on your TV</T>
      {!!lost && <T kind="small" center numberOfLines={tall ? 1 : 2} maxFontSizeMultiplier={most} style={{ fontSize: tall ? 14 : 15, lineHeight: tall ? 18 : 20, color: 'rgba(255,255,255,.72)' }}>{lost}</T>}
    </View>
  );
}
