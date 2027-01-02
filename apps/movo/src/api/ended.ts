import { useSyncExternalStore } from 'react';
import { onSession, session, standUp } from './session';

/* A sign-in that movo doesn't know any more. That is something else than nobody being there, and it gets a page of its own at the door: "Sign in again". */
let at: string | null = null;
const ears = new Set<() => void>(), set = (to: string | null) => { if (to === at) return; at = to; ears.forEach((f) => f()); };
/** A home answers so quickly that its screens are still being built. Android stops the whole app when they are taken away in the middle of that. The opening lies over them, so nobody sees the wait. */
const BUILT = 600;
let of = '', since = 0;
onSession(() => { const { base, now, moving } = session(), it = `${base} ${now} ${!!moving}`; if (it !== of) { of = it; since = Date.now(); } });
/** This home said it. Only this app forgets the sign-in, there is nobody to tell. */
export async function ended() {
  const { base, now } = session(), rest = since + BUILT - Date.now();
  if (rest > 0) await new Promise((r) => setTimeout(r, rest));
  if (session().base !== base || session().now !== now || !now) return;
  // First the reason, then the seat: saving takes a moment, and in it the door would say hello as if nobody had ever been here
  set(base); await standUp();
}
/** Whether it is this home that said it, and nobody has signed in since. */
export const useEnded = () => useSyncExternalStore((f) => { ears.add(f); return () => { ears.delete(f); }; }, () => at !== null && at === session().base);
export const forgetEnded = () => set(null);
onSession(() => { if (at && session().base === at && session().now) set(null); });
