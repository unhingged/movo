import { useSyncExternalStore } from 'react';

/* What the page that speaks, the sheets over it and the screens under it have to know of each other. */

export type View = 'lost' | 'ways' | 'address' | 'new';
interface Flow {
  /** The screens are there and wait to hear who is here (shell.tsx) */
  waits: boolean;
  /** Another home, which somebody has just chosen. Until its screens are there, this is what is said */
  to: { base: string; name: string } | null;
  /** How many of the sheets somebody has open. Then nothing opens under their hands, also when movo answers */
  reads: number;
  /** The sheet that lies over everything, where the system has none for that */
  sheet: { view: View; /** Only for this one thing, so its first button closes it and doesn't lead back to the ways */ alone: boolean } | null;
  /** How many pages that somebody can see now say themselves that they are old */
  dated: number;
  /** Only while building: the page that shows what the device says (phone/routes/kit-net.tsx) has to be seen while nothing answers */
  aside: boolean;
}
let now: Flow = { waits: false, to: null, reads: 0, sheet: null, dated: 0, aside: false };
const ears = new Set<() => void>();
export const flow = () => now;
export const tell = (next: Partial<Flow>) => { if ((Object.keys(next) as (keyof Flow)[]).every((k) => now[k] === next[k])) return; now = { ...now, ...next }; ears.forEach((f) => f()); };
export const useFlow = <X>(pick: (f: Flow) => X) => useSyncExternalStore((f) => { ears.add(f); return () => { ears.delete(f); }; }, () => pick(now));
export const reading = () => { tell({ reads: now.reads + 1 }); return () => tell({ reads: now.reads - 1 }); };
/** A page that says it itself is seen now. */
export const dated = () => { tell({ dated: now.dated + 1 }); return () => tell({ dated: now.dated - 1 }); };
