import { View } from 'react-native';
import { FILM_GLASS, Over, Press } from '@/kit';
import { T } from '@/look';
import { Comes } from './Comes';
import type { Shape } from './shape';
import { SKIP_UP, type Sizes } from './sizes';
import { lit, waves } from './waves';

/** Over the intro of an episode, when the file says where it is. */
export function Skip({ on, shape: s, z, up, onPress }: { on: boolean; shape: Shape; z: Sizes; /** The buttons are there, so it stands above them */ up: number; onPress: () => void }) {
  const { picture: r, kind } = s, wide = kind === 'wide', high = wide ? 48 : z.hit;
  return (
    <Comes on={on} up={up} style={wide ? { right: z.right, bottom: 28 } : { right: s.width - r.x - r.w + 12, bottom: s.height - r.y - r.h + SKIP_UP }}>
      {(seen) => (
        <Press {...waves(high / 2)} label="Skip the intro" onPress={onPress} round={high / 2} sink={FILM_GLASS ? 1 : 0.96} slop={4}>
          {({ pressed }) => <Over thick round={high / 2} seen={seen} answers inner={{ minHeight: high, paddingHorizontal: wide ? 22 : 16, paddingVertical: 6, borderRadius: high / 2, justifyContent: 'center', backgroundColor: lit(pressed) && !FILM_GLASS ? 'rgba(255,255,255,.2)' : undefined }}><View><T kind="smallStrong" maxFontSizeMultiplier={wide && !s.pad ? 1.24 : 1.5} style={{ color: '#fff', fontSize: wide ? 16 : 15, lineHeight: 21 }}>Skip the intro</T></View></Over>}
        </Press>
      )}
    </Comes>
  );
}
