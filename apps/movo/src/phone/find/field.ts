import { useSyncExternalStore } from 'react';
import type { SearchBarCommands } from 'react-native-screens';

/* On an Android phone the search stands at the bottom, in place of the tabs (phone/parts/Bar.tsx), and what it finds is on the page (routes/…/search.tsx). This is what both know. An iPhone has its own field for that. */

let text = '';
const ears = new Set<() => void>();
export const inBar = {
  /** The page listens here */
  hears: null as { type: (to: string) => void; enter: () => void; clear: () => void } | null,
  /** The field itself, while it is there */
  input: null as { focus: () => void; blur: () => void } | null,
  set(to: string) { text = to; ears.forEach((f) => f()); },
};
export const useInBar = () => useSyncExternalStore((f) => { ears.add(f); return () => void ears.delete(f); }, () => text);
/** The same orders as for the field of an iPhone. */
export const orders: SearchBarCommands = { setText: (to) => inBar.set(to), clearText: () => inBar.set(''), focus: () => inBar.input?.focus(), blur: () => inBar.input?.blur(), toggleCancelButton: () => {}, cancelSearch: () => inBar.input?.blur() };
