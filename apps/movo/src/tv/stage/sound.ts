/* The sound of a piece of film that plays by itself (Glimpse.tsx): it comes up softly with the picture, is gone before the picture is, and there is never more than one. Nothing here knows a screen or a player, so it can be tested. */

/** Quieter than a film somebody chose. On the whole screen it is as loud as one */
export const LOUD = 0.6, WHOLE = 1;
/** comes: with the picture. goes: somebody does something else. ends: before the piece is over. turns: to the whole screen and back */
export const SOUND = { comes: 800, goes: 200, ends: 800, turns: 400 };
/** As often a fade takes a step. A step is so small then that nobody hears one */
const STEP = 16;

/** Where the sound comes from: a player. open: it may be heard from now on, at nothing yet. fade: from what it is now to this, in so long. */
export interface Out { open: () => void; shut: () => void; fade: (to: number, ms: number) => void }

/** So loud it is on the way. An ear hears the half of something loud only as a little less, so it goes evenly in what one hears, and the last bit of it goes the slowest. */
export const between = (from: number, to: number, k: number) => { const r = Math.sqrt(from) + (Math.sqrt(to) - Math.sqrt(from)) * Math.min(1, Math.max(0, k)); return r * r; };
/** A fade for a player that only knows a loudness. */
export function fader(set: (to: number) => void, time: () => number = () => Date.now()) {
  let now = 0, steps: ReturnType<typeof setInterval> | undefined;
  return (to: number, ms: number) => {
    clearInterval(steps);
    const from = now, at = time();
    const step = () => { const k = ms > 0 ? (time() - at) / ms : 1; set(now = between(from, to, k)); if (k >= 1) clearInterval(steps); };
    if (ms <= 0 || from === to) { ms = 0; step(); } else steps = setInterval(step, STEP);
  };
}

/** Who is heard just now */
let one: Voice | null = null;
/** Somebody does something else: what is heard goes at once, and not only when everything is drawn anew. */
export const soundGoes = () => one?.goes();

export class Voice {
  /** quiet: nothing of it is heard. waits: the one before isn't gone yet. on: it is heard, or comes. goes: it is on its way out */
  at: 'quiet' | 'waits' | 'on' | 'goes' = 'quiet';
  private wait?: ReturnType<typeof setTimeout>;
  private end?: ReturnType<typeof setTimeout>;
  private level = LOUD;
  /** When it is gone */
  private until = 0;
  constructor(private out: Out) {}

  /** Its picture comes. left: so many milliseconds it still has, asked again at the end, because it may have got stuck on its way. */
  comes(left: () => number) {
    clearTimeout(this.wait); clearTimeout(this.end);
    // Never two at once: the one before is gone first
    const before = one && one !== this && one.at !== 'quiet' ? one : null;
    before?.goes(); one = this;
    // On its way out it turns round where it is
    const begins = () => { if (this.at !== 'goes') this.out.open(); this.at = 'on'; this.out.fade(this.level, SOUND.comes); this.ends(left); };
    if (before) { this.at = 'waits'; this.wait = setTimeout(begins, SOUND.goes); } else begins();
  }
  /** Out with the piece, so that it doesn't break off */
  private ends(left: () => number) { const all = left(); if (all > SOUND.ends + 60) this.end = setTimeout(() => this.ends(left), all - SOUND.ends); else this.goes(Math.max(0, all)); }
  /** It fills the screen, or doesn't any more. */
  whole(on: boolean) { const to = on ? WHOLE : LOUD; if (to === this.level) return; this.level = to; if (this.at === 'on') this.out.fade(to, SOUND.turns); }
  /** Somebody does something else, or it is over. What is on its way out already doesn't take longer by that. */
  goes(ms = SOUND.goes) {
    clearTimeout(this.wait); clearTimeout(this.end);
    if (this.at === 'quiet' || this.at === 'waits') { if (this.at === 'waits') this.quiet(); return; }
    const now = Date.now(), long = this.at === 'goes' ? Math.min(ms, Math.max(0, this.until - now)) : ms;
    this.at = 'goes'; this.until = now + long; this.out.fade(0, long); this.wait = setTimeout(() => this.quiet(), long + STEP);
  }
  /** At once: the player goes away */
  cut() { clearTimeout(this.wait); clearTimeout(this.end); if (this.at !== 'quiet') { this.out.fade(0, 0); this.quiet(); } }
  private quiet() { this.at = 'quiet'; if (one === this) one = null; this.out.shut(); }
}
