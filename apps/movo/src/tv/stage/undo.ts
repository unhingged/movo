/* Undo on a TV. A message there can't have a button: it would need the focus. So what somebody has just taken off, or marked, stays where it is for a moment and says "Undo". OK brings it back, and with the next step somewhere else it is done. Back is such a step: it never brings back what somebody wanted gone. What is drawn from this is in Undone.tsx. */

/** view: what it stands on, as the TV knows it. leaves: they moved on, so now it is really done. Until then movo knows nothing of it, so there is no answer that could come too late. back: for what movo has done already, it takes that back, and nothing has to leave. */
export interface Taken { key: string; view: unknown; leaves?: () => unknown; back?: () => unknown }

/** A sheet that closes gives the focus back in a few steps, and an Android TV puts it somewhere else in between. So long nothing counts as moving on. */
export const SETTLES = 700;
/** The focus rests somewhere else for so long before the row closes. Who runs along it with the key held down would lose their way, and who comes back at once finds it still there. */
export const RESTS = 300;
/** The second of two quick presses on "Take it off" isn't meant for Undo. */
export const EARLY = 350;

/** How long what was taken off is covered after that, until it has gone for everybody. */
export const GOES = 600;

/** Sets a clock, and gives back what stops it. */
type Clock = (does: () => void, ms: number) => () => void;
const clock: Clock = (does, ms) => { const n = setTimeout(does, ms); return () => clearTimeout(n); };

/** Only ever one. Whoever takes off the next thing has moved on from the one before. */
export class Undo {
  now: Taken | null = null;
  /** On their way to movo. They are gone for whoever looks, whatever a list says that was asked for before */
  private going: ReadonlySet<string> = new Set();
  private since = 0;
  private at: unknown = null;
  private stop: (() => void) | undefined;
  private ears = new Set<() => void>();
  constructor(private wait: Clock = clock, private time: () => number = Date.now) {}
  hear = (f: () => void) => { this.ears.add(f); return () => void this.ears.delete(f); };
  private tell() { this.ears.forEach((f) => f()); }
  /** What was only marked says it while somebody is on it. Movo may have answered late, and they are somewhere else by then. */
  is = (key: string) => this.now?.key === key && (!!this.now.leaves || this.at === this.now.view);
  /** What is on its way. The same set until something changes */
  gone = () => this.going;

  offers(it: Taken) {
    this.leaves();
    this.now = it; this.since = this.time();
    this.later(SETTLES);
    this.tell();
  }
  private later(ms: number) { this.stop?.(); this.stop = this.wait(() => { this.stop = undefined; if (this.now && this.at !== this.now.view) this.leaves(); }, ms); }
  /** Something on a page has the focus now. What lies over a page, and the menu at the side, don't count: from there somebody comes back. */
  moved(view: unknown) {
    this.at = view;
    if (!this.now) return;
    if (!this.now.leaves) this.tell();
    if (view === this.now.view) return;
    this.later(Math.max(RESTS, this.since + SETTLES - this.time()));
  }
  /** Something isn't on the page any more. */
  left(view: unknown) { if (this.now?.view === view) this.leaves(); }
  /** OK on it. false: too early, or it isn't there. */
  takes(key: string): unknown {
    const it = this.now;
    if (it?.key !== key || this.time() - this.since < EARLY) return false;
    this.ends();
    return it.back ? it.back() : true;
  }
  /** Nobody can take it back any more. */
  leaves() {
    const it = this.now;
    if (!it) return;
    this.ends();
    if (!it.leaves) return;
    const has = (yes: boolean) => { const all = new Set(this.going); if (yes) all.add(it.key); else all.delete(it.key); this.going = all; this.tell(); }, ends = () => has(false);
    has(true);
    let first = true; const both = () => { if (first) first = false; else ends(); };
    this.wait(both, GOES); void Promise.resolve(it.leaves()).then(both, both);
  }
  private ends() { this.stop?.(); this.stop = undefined; this.now = null; this.tell(); }
}
export const undo = new Undo();
