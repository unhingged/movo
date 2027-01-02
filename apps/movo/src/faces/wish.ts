import { useSyncExternalStore } from 'react';
import type { Faced } from './regulars';

/* What somebody has just chosen is on every screen at once, before movo has answered. It lies on top of what movo said last, so one that is refused is gone by itself. */

interface Wish { id: string; picture: string | null }
let wish: Wish | null = null;
const ears = new Set<() => void>(), hear = (f: () => void) => { ears.add(f); return () => void ears.delete(f); };
/** null: what movo says counts again. */
export const wear = (next: Wish | null) => { if (wish?.id === next?.id && wish?.picture === next?.picture) return; wish = next; ears.forEach((f) => f()); };
/** The picture of somebody, as it is shown now. */
export const useWorn = (p: Faced) => { const mine = useSyncExternalStore(hear, () => (wish?.id === p.id ? wish : null)); return mine ? mine.picture : p.picture; };
