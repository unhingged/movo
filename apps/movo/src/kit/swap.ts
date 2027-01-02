import { useEffect, useRef, useState } from 'react';
import { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { COME, FADES, LEAVE } from './soft';

/**
 * For what is replaced as a whole, such as the covers of a list with another filter: what was there goes away, and then the other comes. key: another one is another thing. With the same key everything new is shown at once,
 * such as the next page of a list. after: how much later than usual the other one comes, or 'unseen' while nobody sees any of it: then it is there at once. Gives back what to show, and the style for everything that belongs to it.
 */
export function useSwap<X>(key: string, value: X, after: number | 'unseen' = 0) {
  const [shown, setShown] = useState(key), seen = useSharedValue(1), last = useRef(key), kept = useRef(value), style = useAnimatedStyle(() => ({ opacity: seen.value }));
  last.current = key;
  if (key === shown || after === 'unseen') kept.current = value;
  useEffect(() => {
    if (after === 'unseen') { seen.value = 1; setShown(key); return; }
    if (key === shown) { const come = withTiming(1, { duration: COME, ...FADES }); seen.value = after > 0 ? withDelay(after, come, ReduceMotion.Never) : come; return; }
    // The newest one, also when somebody chose again meanwhile
    const next = () => setShown(last.current);
    seen.value = withTiming(0, { duration: LEAVE, ...FADES }, (done) => { if (done) scheduleOnRN(next); });
  }, [key, shown]);
  return [kept.current, style] as const;
}
