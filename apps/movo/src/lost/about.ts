import { useEffect, useReducer } from 'react';
import { Platform } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { near } from '../api/address';
import { DEVICE } from '../api/device';
import { phaseOf, secondsLeft, TIMES, whyAt } from '../api/lost';
import { cause, useWay } from '../api/reach';
import { useSession } from '../api/session';
import { useFlow } from './flow';
import { homeOf, place, type About } from './words';

export const NOUN: About['noun'] = DEVICE.tv ? 'TV' : Platform.OS === 'ios' && Platform.isPad ? 'iPad' : DEVICE.tablet ? 'tablet' : 'phone';

export interface Now extends About { /** It asks at this moment */ trying: boolean; /** Seconds until it asks again */ left: number | null }

/** What the opening gives to the words under the head (Speaks). */
export interface SpeaksProps { of: Now; /** How far up the head has gone, for the words that go along */ lift: SharedValue<number>; /** The words need so much more room than there is under the head */ onLift: (up: number, /** On a phone that lies on its side the words stand beside the head, which goes so far to the left */ left?: number) => void }

/** What can be said right now about the way to movo. It draws again when the next thing is said, and once a second while it counts. null: movo answers. */
export function useNow(): Now | null {
  const way = useWay(), { base, name, role } = useSession(), to = useFlow((f) => f.to), [, again] = useReducer((n: number) => n + 1, 0), { lost } = way, now = Date.now(), c = cause(way), left = lost && secondsLeft(lost, now, c);
  useEffect(() => {
    if (!lost) return;
    const t = now - lost.from, next = [TIMES.SAY, whyAt(c), TIMES.REST, TIMES.LONG].map((n) => n - t), tick = left === null ? 0 : (lost.next! - now) % 1000 || 1000, all = [...next, tick].filter((n) => n > 0);
    if (!all.length) return;
    const timer = setTimeout(again, Math.min(...all) + 15);
    return () => clearTimeout(timer);
  });
  const other = to && to.base !== base ? to : null, at = other?.base ?? base ?? '';
  if (!lost && !other) return null;
  // Somebody has just chosen another home, and the sheet is still going down: nothing the search for the last one knows is true for it
  const own = other ? null : lost;
  return { cause: c, phase: own ? phaseOf(own, now, c) : 'say', home: homeOf(other?.name ?? name), at: place(at), near: near(at), noun: NOUN, run: role === 'owner' || role === 'admin', late: !!own && now - own.from > TIMES.LONG, says: own?.says, trying: !own || own.trying !== null, left: own && left };
}
