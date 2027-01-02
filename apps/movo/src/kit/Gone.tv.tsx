import { useRef } from 'react';
import { useNow } from '../lost/about';
import { useTry } from '../lost/try';
import { noteOf, reasonOf } from '../lost/words';
import { Button } from './Button';
import { Empty } from './Empty';

/** A TV says it in a note of its own (tv/Notes.tsx). */
export const Stale = (_: { at?: number; onAgain: () => unknown }) => null;

/** movo can't be reached, and this page knows nothing from before. On a TV it says why in the same words as everywhere (lost/words.ts). */
export function Gone({ onAgain }: { onAgain: () => void }) {
  const now = useNow(), last = useRef(now), again = useTry((yes) => { if (yes) onAgain(); });
  if (now) last.current = now;
  const x = last.current;
  return <Empty icon="wifioff" title={x ? noteOf(x) : "movo doesn't answer"} action={<Button first icon="refresh" busy={again.busy} onPress={again.go}>{again.busy ? 'Trying' : 'Try now'}</Button>}>{x ? reasonOf(x) : undefined}</Empty>;
}
