import { useEffect, useRef, useState } from 'react';

/** false with the first picture and true from the next one on, so what has just come fades in. */
export function useComes() {
  const [here, come] = useState(false);
  useEffect(() => come(true), []);
  return here;
}

/** What was there until a moment ago, for as long as it takes to fade away. */
export function useLeaves<X>(now: X | null, ms: number): { it: X; leaves: boolean } | null {
  const [, again] = useState(0), was = useRef<X | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined), there = now !== null;
  if (there) was.current = now;
  useEffect(() => {
    if (there) { clearTimeout(timer.current); return; }
    timer.current = setTimeout(() => { was.current = null; again((n) => n + 1); }, ms);
    return () => clearTimeout(timer.current);
  }, [there]);
  return was.current === null ? null : { it: was.current, leaves: !there };
}
