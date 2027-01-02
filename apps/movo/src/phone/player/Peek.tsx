import { View } from 'react-native';
import type { PlayStrip } from '@/api/types';
import { clock, CORNER, T } from '@/look';
import { Shot } from '@/player';
import type { Shape } from './shape';

const SHADE = { textShadowColor: 'rgba(0,0,0,.7)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 } } as const;
/** What stands above the finger on the bar: a small picture of that place, with its time and chapter under it. As long as movo has no small pictures of a film, the time stands there alone. */
export function Peek({ at, chapter, strip, kind, x, width }: { at: number; chapter?: string; strip: PlayStrip | null; kind: Shape['kind']; /** Drawn alike on a tablet */ pad?: boolean; /** Where the finger is on the bar, and how long that is */ x: number; width: number }) {
  // It may stand over the times at both ends, but not at the edge of the screen
  const over = 52, cut = kind === 'wide' ? 208 : 148, room = strip ? cut + 5 : 260;
  return (
    <View testID="peek" pointerEvents="none" style={{ position: 'absolute', bottom: 26, width: room, left: Math.max(-over, Math.min(width + over - room, x - room / 2)), gap: 6, alignItems: 'center' }}>
      {strip && <View style={{ borderWidth: 2.5, borderColor: '#fff', borderRadius: CORNER.wide(15, 2.5), overflow: 'hidden', boxShadow: '0 16px 40px -10px rgba(0,0,0,.7)' }}><Shot strip={strip} at={at} width={cut} /></View>}
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 9, maxWidth: room }}>
        <T kind="strong" num maxFontSizeMultiplier={1.3} style={{ fontSize: 17, lineHeight: 21, fontWeight: '700', color: '#fff', ...SHADE }}>{clock(at)}</T>
        {chapter ? <T kind="small" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontSize: 14, lineHeight: 18, flexShrink: 1, color: 'rgba(255,255,255,.86)', ...SHADE }}>{chapter}</T> : null}
      </View>
    </View>
  );
}
