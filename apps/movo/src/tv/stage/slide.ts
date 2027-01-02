/* A finger on the glass of an Apple TV's remote: which way it went, and whether that leads anywhere. Not how fast: whoever slides slowly means the same as whoever swipes. Without a screen, so that it can be tested. */

/** So far it has to go to count as a swipe when the TV has said nothing about it, in parts of the screen. Nobody knows how many that are for the glass of every remote, so what the TV says itself comes first, and whether something lies further that way only the TV can say. */
export const FAR = 0.25;
/** The TV says that there is nothing further that way after about as far as to the next thing. Then it only has to be clear that the finger went that way. */
const NEAR = 0.04;
/** It goes one way when it goes that much further that way than the other. Between two ways it goes nowhere. */
const CLEARLY = 1.5;
/** A finger that stays within this much for so long has come to rest. What it does then is something new, also when it was never lifted. */
const TREMBLE = 0.02, RESTS = 400;
/** What moved shortly before the finger came is still on its way. */
const CALM = 120;
/** A flick runs on for so long after the finger was lifted. */
const LATE = 400;
/** A slide still goes on as long as it gets further all the time. A thumb that only lies there trembles, and gets nowhere by it. */
const FURTHER = 0.015, ON = 140, TURNS = 0.05;

export type Way = 'left' | 'right' | 'up' | 'down';
export interface Told { /** It went that way, once for every slide, whatever it moved */ swipe?: Way; /** It went that way and nothing moved: there is nothing further that way */ nowhere?: Way; /** It went that way, counted from where the focus moved last. In the menu that is enough to leave it */ on?: Way }
interface At { x: number; y: number }

const wayOf = (a: At, b: At, far: number): Way | undefined => {
  const x = b.x - a.x, y = b.y - a.y, w = Math.abs(x), h = Math.abs(y);
  if (w >= far && w >= h * CLEARLY) return x < 0 ? 'left' : 'right';
  if (h >= far && h >= w * CLEARLY) return y < 0 ? 'up' : 'down';
};
const along = (p: At, way: Way) => (way === 'left' ? -p.x : way === 'right' ? p.x : way === 'up' ? -p.y : p.y);

/** One finger. Each of its slides says each thing at most once, so a menu that opened under it isn't closed by the way back, and nothing opens twice. n: how often the focus has moved so far. */
export class Slide {
  private from: At = { x: 0, y: 0 };
  /** Where the focus moved last in it */
  private since: At = this.from;
  private still: At = this.from;
  private stillAt = 0;
  private p: At = this.from;
  private n = 0;
  /** The focus moved in it, or was still moving when it began */
  private led = false;
  private said: Told = {};
  private lifted = 0;
  private goes: { way: Way; best: number; at: number } | null = null;
  /** How many slides it has made without being lifted, and where it was when something opened under it */
  private slides = 0;
  private opened = { n: 0, slides: 0 };

  /** It came down. moved: when the focus moved last. */
  begins(at: number, n: number, moved: number) { this.lifted = 0; this.anew({ x: 0, y: 0 }, at, n); this.led = moved > at - CALM; }
  private anew(p: At, at: number, n: number) { this.from = this.since = this.still = this.p = p; this.stillAt = at; this.n = n; this.led = false; this.said = {}; this.goes = null; this.slides++; }
  private counts(p: At, n: number) { if (n !== this.n) { this.n = n; this.led = true; this.since = p; } }

  /** It is there now, counted from where it came down. */
  moves(p: At, at: number, n: number): Told {
    if (at - this.stillAt > RESTS) this.anew(this.still, at, n);
    if (Math.hypot(p.x - this.still.x, p.y - this.still.y) > TREMBLE) { this.still = p; this.stillAt = at; }
    this.p = p;
    const g = this.goes;
    if (g) { const far = along(p, g.way); if (far > g.best + FURTHER) { g.best = far; g.at = at; } else if (far < g.best - TURNS) this.goes = null; }
    this.counts(p, n);
    const out: Told = {}, whole = wayOf(this.from, p, FAR), on = wayOf(this.since, p, FAR);
    if (whole) this.swipe(out, whole);
    if (on && !this.said.on) out.on = this.said.on = on;
    return out;
  }
  /** It was lifted there. */
  ends(p: At, at: number, n: number): Told { const out = this.moves(p, at, n); this.lifted = at; this.goes = null; return out; }

  /** The TV says that nothing lies further that way. Only if the finger really went there: an arc on the glass, or a thumb that rolls, can look like any way for a moment. */
  nowhere(way: Way, at: number, n: number): Told {
    const out: Told = {};
    this.counts(this.p, n);
    if ((this.lifted && at - this.lifted > LATE) || (!this.lifted && at - this.stillAt > RESTS) || wayOf(this.from, this.p, NEAR) !== way) return out;
    this.swipe(out, way);
    if (!this.led && !this.said.nowhere) out.nowhere = this.said.nowhere = way;
    if (wayOf(this.since, this.p, NEAR) === way && !this.said.on) out.on = this.said.on = way;
    return out;
  }
  /** The TV calls it a swipe: it was quick, and far enough for this remote. */
  swipes(way: Way): Told { const out: Told = {}; this.swipe(out, way); return out; }
  private swipe(out: Told, way: Way) { if (!this.said.swipe) out.swipe = this.said.swipe = way; }

  /** Something opened or closed under it while it went that way. */
  heads(way: Way, at: number) { this.opened = { n: this.n, slides: this.slides }; this.goes = this.lifted ? null : { way, best: along(this.p, way), at }; }
  /** It still goes further that way, and would take along whatever gets the focus. Not when it turns, rests, trembles or was lifted. */
  goesOn(at: number) { return !!this.goes && at - this.goes.at < ON; }
  /** It is still the slide under which something opened. The TV keeps what is left of it, also while the finger rests, and the next tremble would move the focus once more. Until it was lifted, the focus went somewhere, or it clearly begins a new one. */
  same() { return !this.lifted && this.n === this.opened.n && !(this.slides !== this.opened.slides && wayOf(this.from, this.p, NEAR)); }
}
