import { TIME } from './large';

/** When a piece is asked for, when it plays, and when nobody waits for it any longer: ms from now on. opened: when somebody opened the page. Whoever comes back to its top waits as long again, and that counts from then (null). */
export function filmWaits(opened: number | null, now: number): { loads: number; plays: number; gives: number } {
  const from = opened ?? now, at = (ms: number) => Math.max(0, from + ms - now), plays = at(TIME.film);
  return { loads: at(TIME.loads), plays, gives: plays + TIME.waits };
}

/** When the piece of a title begins, for as long as somebody is at that title: on its page, on its card, and from the one to the other. One rule for both. now: ms. */
export class Begins {
  private from: number | null; private seen = false;
  constructor(now: number) { this.from = now; }
  /** Somebody goes to another card */
  comes(now: number) { this.from = now; this.seen = false; }
  /** The card becomes the page, or the page the card, and nothing runs yet: the wait begins there */
  turns(now: number) { this.from = now; }
  /** It was seen to its end, and that was all */
  ended() { this.seen = true; }
  /** How long it still waits, or null: not again. One that was cut off, by the player, a menu or the way down the page, waits as long as the first time */
  next(now: number) { if (this.seen) return null; const wait = filmWaits(this.from, now); this.from = null; return wait; }
}
