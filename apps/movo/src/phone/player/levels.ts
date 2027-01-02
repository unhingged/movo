import { useCallback, useEffect, useRef } from 'react';
import { useSharedValue } from 'react-native-reanimated';
import type { Playing } from '@/player';
import { levels } from '../../../modules/levels';

export type Level = 'light' | 'loud';

/**
 * How bright and how loud it is, 0 to 1, for the two edges of the picture.
 * The brightness is the screen's own while the film is large, and goes back to what it was when somebody leaves.
 * The loudness: Android lets an app set the one of films and music. An iPhone doesn't, only its keys may, so there it is the film that gets quieter or louder under what the keys say.
 */
export function useLevels(p: Playing, large: boolean) {
  const light = useSharedValue(1), loud = useSharedValue(1), mine = useRef<number | null>(null), last = useRef({ light: -1, loud: -1 }), now = useRef(p); now.current = p;
  const own = !!levels?.setLoud;
  /** Somebody may have turned it with the keys since the last time */
  const ask = useCallback(() => {
    void levels?.light().then((v) => { light.value = v; }).catch(() => {});
    if (levels?.loud) void levels.loud().then((v) => { loud.value = v; }).catch(() => {}); else loud.value = now.current.loud;
  }, [light, loud]);
  const set = useCallback((which: Level, to: number) => {
    // A finger says it 60 times a second, a device needs it less often
    if (Math.abs(last.current[which] - to) < 0.008 && to > 0 && to < 1) return;
    last.current[which] = to;
    if (which === 'light') { mine.current = to; void levels?.setLight(to).catch(() => {}); } else if (own) void levels?.setLoud?.(to).catch(() => {}); else now.current.setLoud(to);
  }, [own]);
  useEffect(() => {
    if (!large) return;
    ask();
    if (mine.current !== null) void levels?.setLight(mine.current).catch(() => {});
    return () => { if (mine.current !== null) void levels?.giveBack().catch(() => {}); };
  }, [large, ask]);
  return { light, loud, ask, set, /** An app from before the module can't do it */ canLight: !!levels };
}
