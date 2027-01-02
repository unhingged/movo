import { useState } from 'react';
import { View } from 'react-native';
import { Wide } from '@/kit';
import type { Known } from './known';
import { Shade } from './Shade';
import type { Shape } from './shape';

/** The picture of a film that couldn't be opened, where the film would be: of the episode, or else of the title. Without any it stays black. */
export function Still({ known: k, shape: s }: { known: Known; shape: Shape }) {
  const f = k.film, [gone, setGone] = useState<'none' | 'episode' | 'both'>('none'), episode = f.episode !== null && gone === 'none', { picture: r } = s, w = Math.min(r.w, (r.h * 16) / 9), h = Math.min(r.h, (r.w * 9) / 16);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {gone !== 'both' && (episode || k.backdrop) && <Wide id={f.titleId} season={episode ? f.season : null} episode={episode ? f.episode : null} large={s.pad || s.kind === 'wide'} onMissing={() => setGone(episode ? 'episode' : 'both')} style={{ width: w, height: h }} />}
      <Shade on tall={s.kind === 'tall'} low={false} />
    </View>
  );
}
