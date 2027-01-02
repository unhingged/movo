import { createContext, useCallback, useContext, useLayoutEffect, useState } from 'react';

/** Says that something in here takes the whole page, and gives back how to take that away again. */
type Tell = () => () => void;
const Fills = createContext<Tell | null>(null);
export const Holds = Fills.Provider;

/** For what takes the whole page: the round room, a page at the door. What it stands in then grows with it. Everything else keeps its own height, so what follows stands right below it. */
export function useFills(on = true) {
  const tell = useContext(Fills);
  useLayoutEffect(() => (on ? tell?.() : undefined), [on, tell]);
}

/** For what stands around it: whether something in here takes the whole page, and what Holds hands down. It passes the word on to what it stands in itself. */
export function useHolds(): [boolean, Tell] {
  const [n, set] = useState(0), tell = useCallback(() => { set((x) => x + 1); return () => set((x) => x - 1); }, []);
  useFills(n > 0);
  return [n > 0, tell];
}
