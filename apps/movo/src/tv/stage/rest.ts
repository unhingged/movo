/* The clock of the title at the top of Home: how long one rests on it, when its film comes, when the next title comes. Nothing here knows a screen. */

/** So long after a title came, or after a press, its film begins. */
export const REST = 2750;
/** The film is over and its picture comes back: so long after that began the next title comes. */
export const STANDS = 1000;
/** So long a piece plays. */
export const PIECE = 20_000;
/** So long a title without film stays: exactly as long as one with a film. */
export const STAY = REST + PIECE + STANDS;
/** A film that hasn't come after this doesn't come any more, and the title stays for the rest of its time. */
export const TRIES = 6000, AFTER = STAY - REST - TRIES;
/** Nobody has pressed anything for so long: then nothing plays and nothing turns. */
export const ASLEEP = 10 * 60_000;

export interface Now { /** There is a film of it, it may play, and it hasn't yet */ film: boolean; /** Somebody wants less motion, or there is only one */ stays: boolean; }
/** What the clock tells: how full the dot gets and in how long, and that something is to happen. */
export interface Hands { dot: (to: number, ms: number) => void; /** over: it has come to its end, nobody stopped it */ film: (on: boolean, over: boolean) => void; next: () => void; /** This one had its film, or doesn't get one */ had: () => void }

/** One title on the clock. begin() starts it anew with every press, halt() stops it, also in the middle of the film. */
export class Clock {
  private wait?: ReturnType<typeof setTimeout>;
  private now: Now = { film: false, stays: false };
  /** picture: nothing moves. asks: its time has come and the first picture of the film isn't there yet. film: it plays. */
  at: 'stands' | 'picture' | 'asks' | 'film' = 'stands';
  constructor(private hands: Hands, private pressed: () => number, private time: () => number = () => Date.now()) {}
  private after(ms: number, does: () => void) { clearTimeout(this.wait); this.wait = setTimeout(does, ms); }
  private asleep = () => this.time() - this.pressed() >= ASLEEP;
  begin(now: Now) {
    this.halt(); this.now = now;
    if (this.asleep()) return;
    this.at = 'picture';
    if (now.film) { this.hands.dot(0, 0); this.after(REST, () => { this.at = 'asks'; this.hands.film(true, false); this.after(TRIES, () => { this.at = 'picture'; this.hands.film(false, false); this.hands.had(); this.hands.dot(1, AFTER); this.after(AFTER, () => this.leaves()); }); }); return; }
    if (now.stays) { this.hands.dot(1, 0); return; }
    this.hands.dot(0, 0); this.hands.dot(1, STAY); this.after(STAY, () => this.leaves());
  }
  /** The first picture of the film is there, and it plays for so long. The dot shows how much of it is left. */
  comes(length: number) { if (this.at !== 'asks') return; this.at = 'film'; clearTimeout(this.wait); this.hands.dot(1, length); }
  /** It is over, or it broke off. Its picture comes back, and the next title a moment later. */
  ends() { if (this.at !== 'film' && this.at !== 'asks') return; this.at = 'picture'; this.hands.film(false, true); this.hands.had(); this.after(STANDS, () => this.leaves()); }
  halt() { clearTimeout(this.wait); const on = this.at === 'film' || this.at === 'asks'; this.at = 'stands'; if (on) this.hands.film(false, false); }
  private leaves() { this.at = 'stands'; if (this.now.stays || this.asleep()) { this.hands.dot(1, 0); return; } this.hands.next(); }
}
