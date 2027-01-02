/* Why a film stands still, and what the player makes of it. Without the device, so that it can be tested. */

import type { Wrong } from './wrong';

/** What movo, or whoever answers in its place, said. ApiProblem fits, without needing the device here */
interface Said { code: string; status: number; message: string }

/** movo isn't there: nobody answers, or a proxy answers for it (signs.ts gives both the same code) */
export const away = (e: Said | null) => e?.code === 'offline';

export function wrongOf(e: Said | null): Wrong {
  if (!e) return { kind: 'broken' };
  switch (e.code) {
    case 'offline': return { kind: 'line' };
    case 'busy': return { kind: 'busy' };
    case 'screen': return { kind: 'colours', says: e.message };
    case 'file': return { kind: 'gone' };
    default: return { kind: e.status === 404 ? 'gone' : 'broken', says: e.message };
  }
}

export interface Stood {
  /** It should run */
  run: boolean;
  /** A jump, another address or a change is on its way */
  busy: boolean;
  /** What the player says now */
  playing: boolean; ready: boolean;
  /** Nothing more of it is loaded, so it waits. The player says that it is ready even then */
  dry: boolean;
  /** This film had run already when it stopped, since it was put into the player */
  ran: boolean;
  /** It was asked to run once more */
  asked: boolean;
}
/**
 * The player said that it stands, and nobody pressed Pause in the app. Half a moment later: was that somebody on the lock screen, a headphone that was pulled out, a call?
 * Only a film that ran can be paused from outside. When a new one is put in, after an outage or for another picture, the old one stops because the app stops it, and the new one may be ready and not move yet.
 * So that one is asked once more to run, and only believed when it still stands. A film that ran dry waits for more, and nobody paused it.
 */
export const stood = (s: Stood): 'fine' | 'ask' | 'paused' => (!s.run || s.busy || s.playing || s.dry || !s.ready ? 'fine' : s.ran || s.asked ? 'paused' : 'ask');
