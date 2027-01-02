import { useSyncExternalStore } from 'react';

/* The tabs keep the clock and the battery at the top to themselves, so it is the screen with the tabs that turns them white, as long as one picture lies under them. A sheet over it has to say the same once more. */
const pictures = new Set<object>(), ears = new Set<() => void>(), tell = () => ears.forEach((f) => f());
export const clock = {
  white: () => pictures.size > 0,
  add(me: object) { pictures.add(me); tell(); },
  remove(me: object) { pictures.delete(me); tell(); },
};
export const useClockWhite = () => useSyncExternalStore((f) => { ears.add(f); return () => void ears.delete(f); }, clock.white);
