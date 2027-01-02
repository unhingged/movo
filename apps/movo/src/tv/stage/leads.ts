/* Which title Left and Right bring at the top of Home, with a key and with a finger, and when Left opens the menu there instead. Nothing here knows a screen, so it can be tested. */
import type { Ready } from './turn';

/** Presses that come this close after each other are one go: who goes back quickly and arrives at the first title doesn't mean the menu with the next press */
export const SAME_GO = 500;
/** What a slide means can be said a moment after the finger was lifted */
const AFTER = 250;
/** A finger that stays within this much for so long has come to rest, and what it does then is a new slide (as in slide.ts) */
const TREMBLE = 0.02, RESTS = 400;

/** The one before this one. What never comes is passed over. Before the first one there is nothing: -1. It doesn't go round, because Left opens the menu there. */
export function before(at: number, all: Ready[]): number { for (let n = at - 1; n >= 0; n--) if (all[n] !== 'never') return n; return -1; }

interface One { /** It began while a title was on its way */ came: boolean; /** What had the focus then */ from: unknown; /** It has brought a title already. A TV can tell of the same slide twice, in its own words and in movo's */ said: boolean; x: number; y: number; still: number; lifted: number }

export class Leads {
  private until = 0;
  private one: One | null = null;
  /** A title goes, and the next one is at rest after so long. */
  turns(at: number, long: number) { this.until = Math.max(this.until, at + Math.max(long, SAME_GO)); }
  /** Left, and there is none before this one. While it still moves that belongs to the same go, and so does what follows it closely. */
  ends(at: number) { if (this.same(at)) this.until = Math.max(this.until, at + SAME_GO); }
  /** One is on its way, or its words are. */
  moves(at: number) { return at < this.until; }

  /** Where a finger is, in parts of the glass, and what has the focus. */
  down(at: number, from: unknown, x = 0, y = 0) { this.one = { came: this.moves(at), from, said: false, x, y, still: at, lifted: 0 }; }
  goes(at: number, from: unknown, x: number, y: number) {
    const o = this.one;
    if (!o || Math.hypot(x - o.x, y - o.y) <= TREMBLE) return;
    if (at - o.still > RESTS) this.down(at, from, x, y); else Object.assign(o, { x, y, still: at });
  }
  up(at: number) { if (this.one) this.one.lifted = at; }
  private slide(at: number) { const o = this.one; return o && (!o.lifted || at - o.lifted < AFTER) ? o : null; }

  /** Left doesn't open the menu now, although there is no title before this one. */
  same(at: number) { const o = this.slide(at); return this.moves(at) || (!!o?.came && at - o.still <= RESTS); }
  /** A finger went that way. Does it bring another title? Only if it began on the last button there, as with a key: who comes to that button with the same slide stays there. end: that button. */
  swipes(at: number, end: unknown): boolean {
    const o = this.slide(at);
    if (!o || o.said || !end || o.from !== end) return false;
    return o.said = true;
  }
}
