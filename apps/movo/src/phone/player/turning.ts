import { useCallback, useEffect, useRef } from 'react';
import { Dimensions } from 'react-native';
import { stage } from './stage';
import { ANDROID } from './useShape';

type Way = 'free' | 'landscape' | 'portrait_up';
/** The page of the player says it, on both systems. Leaving it, the next page's own rule counts again. */
const say = (way: Way) => stage.options({ orientation: way === 'free' ? (ANDROID ? 'default' : 'all') : way });
const lies = () => { const w = Dimensions.get('window'); return w.width > w.height; };

/**
 * How the device may turn while a film is large: as it's held, unless somebody pressed the button.
 * The button lays the picture across and holds it there. Pressed again, the device decides again, and only when it lies on a side itself the picture is held upright.
 */
export function useTurning() {
  const held = useRef<Way>('free'), later = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hold = useCallback((way: Way) => { clearTimeout(later.current); held.current = way; say(way); }, []);
  const turn = useCallback(() => {
    if (!lies()) { hold('landscape'); return; }
    if (held.current === 'free') { hold('portrait_up'); return; }
    hold('free');
    later.current = setTimeout(() => { if (lies()) hold('portrait_up'); }, 800);
  }, [hold]);
  /** Locked, it stays as it lies: in a child's hands or in a bag it would turn all the time */
  const lock = useCallback((to: boolean) => { clearTimeout(later.current); say(to ? 'landscape' : held.current); }, []);
  useEffect(() => () => clearTimeout(later.current), []);
  return { turn, lock };
}
