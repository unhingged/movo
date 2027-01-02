/* Which of the featured titles stands where, and when the next one may come. Nothing is drawn here: lead.tsx does that. */

/**
 * Places in a row, lower ones left. The one at `at` is seen, and those beside it stand ready for a finger, two on each side: whoever swipes twice finds the second one there too. What comes by itself or by a dot lies down on the old one instead,
 * so it always gets a higher place than everything that can still be seen, and a place that isn't next to it.
 */
export interface Row {
  at: number;
  /** Still seen under the new one, until that one covers them */
  under: number[];
  /** Somebody asked for it, and it isn't ready yet */
  wish: number | null;
  /** The title of each place */
  who: Record<number, string>;
}

/** The next title that way. Those in `out` don't come at the moment and are passed over. null: there is no other. */
export function after(ids: string[], id: string, step: 1 | -1, out: ReadonlySet<string>): string | null {
  const n = ids.length, from = Math.max(0, ids.indexOf(id));
  for (let k = 1; k < n; k++) { const x = ids[(((from + step * k) % n) + n) % n]!; if (x !== id && !out.has(x)) return x; }
  return null;
}

export const begin = (id: string): Row => ({ at: 0, under: [], wish: null, who: { 0: id } });

/** Gives the places beside the one that is seen their titles. far: how many on each side. 0: that one isn't there itself yet, and has the line for itself. */
export function fill(row: Row, ids: string[], out: ReadonlySet<string>, far = 2): Row {
  let who = row.who;
  for (const step of [1, -1] as const) for (let k = 1; k <= far; k++) {
    const n = row.at + step * k, old = who[n], by = who[n - step];
    // What can still be seen there isn't taken away
    if (row.under.includes(n) || (old !== undefined && old !== by && ids.includes(old) && !out.has(old))) continue;
    const now = by === undefined ? null : after(ids, by, step, out);
    if (now === (old ?? null)) continue;
    who = { ...who };
    if (now === null) delete who[n]; else who[n] = now;
  }
  return who === row.who ? row : { ...row, who };
}

const NEAR = [-2, -1, 0, 1, 2];
/** All that is drawn, from the lowest to the highest. What isn't needed any more stays until everything is still again (done): taking it away would hold the picture for a moment too. */
export const places = (row: Row): number[] => Object.keys(row.who).map(Number).sort((a, b) => a - b);

/** Higher than all of them, and beside none. */
const fresh = (row: Row) => Math.max(...places(row), row.at + 1) + 3;

/** A title that somebody asked for: a dot, or a finger that was quicker than the network. */
export function want(row: Row, id: string): Row {
  if (id === row.who[row.at]) return row.wish === null ? row : { ...row, wish: null };
  if (row.wish !== null && row.who[row.wish] === id) return row;
  const to = row.who[row.at + 1] === id && !row.under.includes(row.at + 1) ? row.at + 1 : fresh(row);
  const who = { ...row.who, [to]: id };
  // What was asked for before that isn't wanted any more
  if (row.wish !== null && row.wish !== to && Math.abs(row.wish - row.at) > 2 && !row.under.includes(row.wish)) delete who[row.wish];
  return { ...row, wish: to, who };
}
/** One further than what was asked for last, so no swipe is lost. */
export function further(row: Row, ids: string[], out: ReadonlySet<string>, step: 1 | -1): Row {
  const id = after(ids, row.who[row.wish ?? row.at]!, step, out);
  return id === null ? row : want(row, id);
}

/** A finger moved the row by one: its neighbour is the one that is seen. */
export const slid = (row: Row, step: 1 | -1): Row => (row.who[row.at + step] === undefined ? row : { ...row, at: row.at + step, wish: null });
/** The one at `to` begins to cover what was seen. too: others that can be seen just now, because a finger has moved the row a moment ago. */
export const covered = (row: Row, to: number, too: number[] = []): Row => (to === row.at || row.who[to] === undefined ? row : { ...row, at: to, under: [...new Set([...row.under, ...too.filter((n) => row.who[n] !== undefined), row.at])].filter((n) => n !== to), wish: row.wish === to ? null : row.wish });
/** It covers it. What was under it goes, unless it stands beside it. */
export function done(row: Row, at: number): Row {
  if (at !== row.at) return row;
  const keep = new Set([...NEAR.map((k) => row.at + k), row.wish]);
  if (!row.under.length && Object.keys(row.who).every((n) => keep.has(Number(n)))) return row;
  return { ...row, under: [], who: Object.fromEntries(Object.entries(row.who).filter(([n]) => keep.has(Number(n)))) as Row['who'] };
}

/** So long the one that is seen waits for the next one. After that it is passed over. */
export const PATIENCE = 5000;
/** The time of the next one has come `waited` ago. go: it is there. stay: the one that is seen stays a little longer. pass: it doesn't come. */
export const decide = (ready: boolean, waited: number): 'go' | 'stay' | 'pass' => (ready ? 'go' : waited < PATIENCE ? 'stay' : 'pass');

/** Where a finger lets go. x: how far it went, v: how fast it still is, in points a second. 1: on to the next, -1: to the one before, 0: back. */
export function lands(x: number, v: number, width: number): 1 | -1 | 0 {
  'worklet';
  // It goes on a little with its own speed. Whoever turns back at the end doesn't want it
  const to = x + v * 0.18;
  if (Math.abs(to) < width * 0.36 || Math.sign(to) !== Math.sign(x) || (Math.abs(v) > 260 && Math.sign(v) !== Math.sign(x))) return 0;
  return to < 0 ? 1 : -1;
}

/**
 * Which words and buttons may come back now. turns: a finger has the row. aim: the place where it stands or will stand. buttons: the place whose buttons are drawn. whose: the place whose words were seen last.
 * none: not yet, or somebody would press play for another title than the one that is seen. same: it stays with the old one. new: those of another one, once the old ones are gone.
 */
export function comes(turns: boolean, aim: number, buttons: number, whose: number): 'none' | 'same' | 'new' {
  'worklet';
  return turns || buttons !== aim ? 'none' : whose === aim ? 'same' : 'new';
}

/* ---------- Two pictures while a finger turns: measured at Apple's own app on an iPhone ---------- */

/** So far of the width a finger goes until the new picture is all there. */
const WHOLE = 0.62;
/** Then the old one goes too, because the lower edge of both is soft: over so much of the width. */
const AWAY = 0.25;
/** So much of the finger's way the pictures go themselves. On a tablet the picture is only as wide as its frame and has to grow for every step, so there it is less. */
export const FAR = 0.24, FAR_WIDE = 0.05;
/** How much of the new picture is there. p: how far the finger has gone, as a part of the width. */
export function melt(p: number) { 'worklet'; return Math.min(1, Math.max(0, p) / WHOLE) ** 1.5; }
/** The place a turn began at. It stays until the row has gone a whole place further, also when a finger takes it back in the middle or goes on before it has landed. */
export function settle(base: number, pos: number) { 'worklet'; return pos >= base + 1 ? Math.floor(pos) : pos <= base - 1 ? Math.ceil(pos) : base; }
/**
 * How much of the picture at place n is there. The higher place lies on top. Going on, the new one is the top one and comes over the old one, which stays whole until it is covered. Going back, the top one is the old one and goes, and the new one is under it from the first moment.
 * So the new one comes in the same way in both directions, and the page never shines through. Every whole place has the same answer from both sides, so nothing jumps there.
 */
export function shines(n: number, base: number, pos: number): number {
  'worklet';
  const from = settle(base, pos), off = pos - from, p = Math.abs(off);
  if (n === from) return p === 0 ? 1 : off > 0 ? 1 - Math.min(1, Math.max(0, (p - WHOLE) / AWAY)) : 1 - melt(p);
  if (p === 0 || n !== from + Math.sign(off)) return 0;
  return off > 0 ? melt(p) : Math.min(1, p / 0.12);
}
