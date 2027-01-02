/* One row over all seasons of a series: where everything in it stands, and where the row goes. The server says how many episodes each season has before their names are there, so every place is known from the start, and nothing moves when a season arrives. In points of the drawing, without React. */
/** The whole screen, as in pt.ts. That one needs React */
const WIDE = 960;
/** From the edge of the screen to the first thing, and as much is free at the right of the last one. */
const SIDE = 40;
/** One part of the row: a season. card: it isn't here, so a card stands before its episodes. none: nothing is known of it, and a card says so. */
export interface Part { of: number; count: number; card?: boolean }
/** n: which episode. 0: the card before them. */
export interface Place { key: string; of: number; n: number; x: number; wide: number }
export interface Laid { all: Place[]; /** Where each part begins: the first of its places */ begins: Map<number, number>; /** From the edge of the screen to where the last one ends */ ends: number }

export function lay(parts: Part[], size: { wide: number; card: number; gap: number }): Laid {
  const all: Place[] = [], begins = new Map<number, number>();
  let x = SIDE;
  for (const p of parts) {
    const card = !!p.card || !p.count;
    begins.set(p.of, all.length);
    if (card) { all.push({ key: `${p.of}-0`, of: p.of, n: 0, x, wide: size.card }); x += size.card + size.gap; }
    for (let n = 1; n <= p.count; n++) { all.push({ key: `${p.of}-${n}`, of: p.of, n, x, wide: size.wide }); x += size.wide + size.gap; }
  }
  return { all, begins, ends: all.length ? x - size.gap : SIDE };
}

/** Where the row stands, and where it goes. It stands until what somebody gets to would be cut off, and then it goes just so far that this is whole, as on an Apple TV. */
export class Long {
  /** So far it is scrolled */
  now = 0;
  /** Moves the row itself. An Apple TV leaves a row alone when somebody comes into it from above and what they get to can already be seen */
  pull?: (to: number) => void;
  /** It stands somewhere else now */
  stands?: () => void;
  private here = false;
  private ears = new Set<() => void>();
  constructor(public laid: Laid, begins = 0) { this.now = this.rests(begins); }
  hear = (f: () => void) => { this.ears.add(f); return () => void this.ears.delete(f); };
  get most() { return Math.max(0, this.laid.ends + SIDE - WIDE); }
  /** Where it stands with this one at its left. At its end it can't go so far. */
  rests(i: number) { const p = this.laid.all[i]; return p ? Math.max(0, Math.min(this.most, p.x - SIDE)) : 0; }
  /** Where it stands when somebody gets to this one. */
  to(i: number) {
    const p = this.laid.all[i], now = Math.min(this.now, this.most);
    if (!p) return now;
    return p.x < now + SIDE ? Math.max(0, p.x - SIDE) : p.x + p.wide > now + WIDE - SIDE ? Math.min(this.most, p.x + p.wide + SIDE - WIDE) : now;
  }
  go(i: number) {
    const to = this.to(i), was = this.now, p = this.laid.all[i];
    if (p && !this.here && to !== was && p.x >= was && p.x + p.wide <= was + WIDE) this.pull?.(to);
    this.here = true;
    this.put(to);
  }
  enter(on: boolean) { this.here = on; }
  put(to: number) { if (to === this.now) return; this.now = to; this.ears.forEach((f) => f()); this.stands?.(); }
  /** Something before what one sees became wider or narrower. Returns how far the row has to go at once, so that it looks the same. */
  lays(laid: Laid) {
    const was = this.laid;
    this.laid = laid;
    const seen = was.all.find((p) => p.x >= this.now), again = seen && laid.all.find((p) => p.key === seen.key), by = again ? again.x - seen.x : 0;
    this.now = Math.max(0, Math.min(this.most, this.now + by));
    return by;
  }
}

/** Which ones are drawn: what can be seen when the row stands at one of these, and so far beside it. The first and the last of each stretch, one after the other. */
export function drawn(laid: Laid, at: [from: number, to: number][], beside: number): [first: number, last: number][] {
  const out: [number, number][] = [];
  for (const [from, to] of [...at].sort((a, b) => a[0] - b[0])) {
    const first = laid.all.findIndex((p) => p.x + p.wide > from - beside);
    let last = first;
    if (first < 0) continue;
    while (last + 1 < laid.all.length && laid.all[last + 1]!.x < to + WIDE + beside) last++;
    const before = out.at(-1);
    if (before && first <= before[1] + 1) before[1] = Math.max(before[1], last); else out.push([first, last]);
  }
  return out;
}

/** So far somebody sees it go, at most. Further than that it leaves out the middle, where it is so quick that nobody sees what goes by. */
export const FAR = 1400;
/** Where the row is on its way from one place to another. part: 0 to 1, how much of the way has gone. */
export function onWay(from: number, to: number, part: number, most = FAR) {
  'worklet';
  const way = to - from;
  if (Math.abs(way) <= most) return from + way * part;
  const side = way > 0 ? 1 : -1;
  return part < 0.5 ? from + side * most * part : to - side * most * (1 - part);
}
/** What has to be drawn for that way, at its beginning and at its end. */
export function wayOf(from: number, to: number): [[number, number], [number, number]] {
  const far = Math.abs(to - from), half = far <= FAR ? far : FAR / 2, side = to > from ? 1 : -1, span = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);
  return [span(from, from + side * half), span(to - side * half, to)];
}
