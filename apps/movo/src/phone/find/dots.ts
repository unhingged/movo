/* What the three dots on an episode hold, on a phone and on a tablet: whether it is watched, from the start, and that something is wrong with it. */
import { useReach } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { useWrong } from '@/api/requests';
import type { EpisodeView, TitleView } from '@/api/types';
import type { MenuItem } from '@/kit';
import { haptic } from '@/look';
import { held } from './answer';
import { usePlay } from './cards';
import type { cardOf } from './tells';
import { useMark, useWindow } from './todo';

/** tick is what a long press does too. It isn't there as long as nobody knows what this person watched. */
export function useDots(t: TitleView, e: EpisodeView, x: ReturnType<typeof cardOf>): { menu: MenuItem[][]; tick?: () => void } {
  const play = usePlay(), p = usePlayTitle(t.id, held(t)).data, mark = useMark(t, p, true), w = useWrong(t.id).data, window = useWindow(t.id), far = useReach() === 'gone';
  const tick = () => { haptic.choose(); mark.set(!x.watched, e.season, e.number, x.watched ? `Episode ${e.number} isn't marked any more` : `Episode ${e.number} is marked as watched`); };
  const menu: MenuItem[][] = [
    [...(p ? [{ key: 'seen', label: x.watched ? 'Mark as not watched' : 'Mark as watched', icon: x.watched ? 'undo' as const : 'check' as const, off: mark.busy, onPress: tick }] : []), ...(x.left ? [{ key: 'start', label: 'From the start', icon: 'start' as const, onPress: () => play(t.id, { season: e.season, episode: e.number, from: 0 }) }] : [])],
    w?.here && !w.busy && !w.mine ? [{ key: 'wrong', label: 'Something is wrong', icon: 'warn' as const, off: far, onPress: () => window('wrong', { season: String(e.season) }) }] : [],
  ];
  return { menu: x.can ? menu.filter((l) => l.length) : [], tick: x.can && p ? tick : undefined };
}
