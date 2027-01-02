import { Easing, FadeIn, FadeOut, ReduceMotion, type SharedValue } from 'react-native-reanimated';

/* How things come and go, the same everywhere: what is new fades in where it belongs, and leaving is quicker than coming. */

/** Somebody who wants less movement still gets a cross-fade. Reanimated would leave that out too, so whatever only fades says this. Whatever goes from one place to another doesn't. */
export const FADES = { reduceMotion: ReduceMotion.Never } as const;
/** Quick at the start and soft at the end, both ways. */
export const SOFTLY = Easing.bezier(0.45, 0, 0.2, 1);
export const COME = 260, LEAVE = 160;
export const coming = (ms: number = COME, after = 0) => FadeIn.duration(ms).delay(after).reduceMotion(ReduceMotion.Never);
export const leaving = (ms: number = LEAVE) => FadeOut.duration(ms).reduceMotion(ReduceMotion.Never);
/** The most that one drawn frame counts for: a little more than one of 60 in a second */
const FRAME = 24;
/** From 0 to 1, counted in frames that were drawn and not by the clock: for what comes while the phone is still building the page. When that holds the picture for a moment, this waits too, and doesn't come in one step afterwards. Call it on the UI thread. */
export function steadily(to: SharedValue<number>, ms: number, done?: () => void) {
  'worklet';
  let last = 0, went = 0;
  // Without a 'worklet' of its own: it calls itself, and as one it would know itself only as undefined
  const next = (now: number) => {
    if (last) went += Math.min(FRAME, now - last) / ms;
    last = now;
    const n = Math.min(1, went);
    to.value = n * n * (3 - 2 * n);
    if (n < 1) requestAnimationFrame(next); else done?.();
  };
  requestAnimationFrame(next);
}
