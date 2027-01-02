/* What changes when, on the TV: which title comes next at the top of Home, and what is made ready before anybody sees it. Nothing here knows a screen. */

export type Ready = 'yes' | 'waits' | 'never';
/** So long the title that is seen waits for the next one. After that it is passed over, until it does come. */
export const PATIENCE = 6000;
/** A picture that didn't come is asked for again after this. */
export const LATER = 60_000;

export interface Asked { at: number; came?: boolean; /** When it was refused */ failed?: number }
export function readyOf(x: Asked | undefined, now: number): Ready {
  if (!x) return 'waits';
  if (x.came) return 'yes';
  if (x.failed !== undefined) return now - x.failed < LATER ? 'never' : 'waits';
  return now - x.at > PATIENCE ? 'never' : 'waits';
}

/** The next one that way, whether it is ready or not. What never comes is passed over. With nothing else to show it stays. */
export function nextOf(at: number, way: 1 | -1, all: Ready[]): number {
  for (let n = 1; n < all.length; n++) { const i = (at + way * n + all.length * n) % all.length; if (all[i] !== 'never') return i; }
  return at;
}
/** What to make ready while one is seen: the next one, the one before, then the one after next, for somebody who presses twice. */
export function around(at: number, count: number, way: 1 | -1 = 1): number[] {
  const all = [way, -way, 2 * way].map((n) => (at + n + 2 * count) % count);
  return count < 2 ? [] : [...new Set(all)].filter((i) => i !== at);
}

/** At most so many things at once. The newest wish begins first, and a wish that was taken back never begins. */
export class Few {
  private runs = new Set<string>();
  private waits: { key: string; job: () => Promise<unknown> }[] = [];
  constructor(private most: number) {}
  ask(key: string, job: () => Promise<unknown>) {
    if (this.runs.has(key)) return;
    this.drop(key); this.waits.push({ key, job }); this.next();
  }
  drop(key: string) { this.waits = this.waits.filter((x) => x.key !== key); }
  private next() {
    while (this.runs.size < this.most) {
      const x = this.waits.pop();
      if (!x) return;
      this.runs.add(x.key);
      void Promise.resolve().then(x.job).catch(() => { /* Then the page gets it itself */ }).finally(() => { this.runs.delete(x.key); this.next(); });
    }
  }
}

/** Only so many stay. The one that was used longest ago goes first. */
export class Shelfful<X> {
  private all = new Map<string, X>();
  constructor(private most: number) {}
  get(key: string) { const x = this.all.get(key); if (x !== undefined) { this.all.delete(key); this.all.set(key, x); } return x; }
  put(key: string, x: X) { this.all.delete(key); this.all.set(key, x); while (this.all.size > this.most) this.all.delete(this.all.keys().next().value!); }
}

/** How far one of several things is that come one after the other. at: 0 to 1 over the whole time. */
export function stage(at: number, all: number, begins: number, takes: number): number {
  'worklet';
  const x = Math.min(1, Math.max(0, (at * all - begins) / takes));
  return 1 - (1 - x) ** 3;
}
