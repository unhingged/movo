/* Going through a row as large cards: every size and time in one place. In points of a screen of 1920 by 1080, as they were measured on an Apple TV. The picture of a title always lies there for the whole screen, and a card is a window over it. */
export const CARD = {
  wide: 1920, high: 1080,
  /** Free at the left and right, and at the top. At the bottom it runs out of the screen */
  side: 120, top: 40, round: 36, gap: 20,
  /** From one card to the next the picture goes only so far, while the edge goes the whole way: it wipes over the picture */
  drift: 332,
  /** How dark a neighbour is */
  dark: 0.76,
  /** The words stand so much further in than on the page */
  words: 80,
  /** What can have the focus in a card: from its top so far down. Below it is the way to the large button */
  hold: 380,
};
/** In ms, from the press on. opens: all of it is over by then. poster: the wide picture comes over the cover. dims: from here on the neighbours and the covers get dark, with the same spring as everything else. covers: the covers of the row go while the cards lie on them. first, words: the words come so long after a card was opened, and after the next one was asked for. grown, slid: nothing moves any more, neither what grew out of the row nor what slid to the side. What isn't there yet is only made after that, or the card would stand still on its way. loads, film: the moving piece is asked for and begins so long after the card stood still, and it is waited for so long (waits). */
export const TIME = { opens: 900, there: 610, shuts: 620, poster: [200, 610], dims: 120, covers: 50, first: 800, words: 650, grown: 640, slid: 800, comes: 420, goes: 120, page: 250, back: 250, loads: 1200, film: 2750, waits: 6000 } as const;
/** With less motion nothing grows and nothing slides: one becomes the other, and its words are there as soon as that is done. */
export const CALM = { fades: 200, words: 120, page: 300 } as const;
/** Both without any swing. SLIDE, from card to card: half of the way after 0.17 s, 90 % after 0.40. A quick press gives it a new goal, and it keeps its speed. OPENS, from the row to the card and back: half after 0.14 s, 90 % after 0.32. */
export const SLIDE = { stiffness: 94, damping: 19.4, mass: 1 }, OPENS = { stiffness: 146, damping: 24.2, mass: 1 };

/** Where something is on the screen. */
export interface Rect { x: number; y: number; w: number; h: number; /** It is a cover that got longer, and this line stands in its lower part */ tail?: string }
/** How far something is that begins and ends at these times, evenly. */
export function during(ms: number, [begins, ends]: readonly [number, number]) { 'worklet'; return Math.min(1, Math.max(0, (ms - begins) / (ends - begins))); }
/** The same, slow at both ends. */
export function softly(ms: number, times: readonly [number, number]) { 'worklet'; const x = during(ms, times); return x * x * (3 - 2 * x); }
/** How far OPENS is so many ms after it began, for what follows it a moment later. */
export function opensAt(ms: number) { 'worklet'; const t = Math.max(0, ms) * 0.012083, end = 9.4; return t >= end ? 1 : (1 - (1 + t) * Math.exp(-t)) / (1 - (1 + end) * Math.exp(-end)); }
/** A spring takes long for its last hundredth. Without it a card lies exactly on its cover when that comes back, and nothing stands double. */
export function settles(x: number) { 'worklet'; return Math.min(1, Math.max(0, (x - 0.014) / 0.986)); }
/** Where the window of a card is. off: how many cards it is from the middle. full: 0 a card, 1 the whole page. */
export function windowOf(off: number, full: number, c = CARD): Rect {
  'worklet';
  const side = c.side * (1 - full), step = c.wide - 2 * side + c.gap;
  return { x: side + off * step, y: c.top * (1 - full), w: c.wide - 2 * side, h: c.high };
}
/** Where the picture in it is, on the screen and not in the window. */
export function pictureOf(off: number, full: number, c = CARD) { 'worklet'; const step = windowOf(1, full, c).x - windowOf(0, full, c).x; return off * (c.drift + (step - c.drift) * full); }
/** With less motion: where a card is while the one that was in the middle becomes another one. turn: 0 to 1 the new one comes over the old one, and to 2 the old one comes to its place at the side. */
export function calmly(n: number, at: number, was: number, turn: number): { off: number; seen: number } {
  'worklet';
  if (at === was) return { off: n - at, seen: 1 };
  // What stands further right lies on top. So either the new one comes over the old one, or the old one goes off the new one
  if (n === at) return { off: 0, seen: at > was ? Math.min(1, turn) : 1 };
  if (n === was) return turn < 1 ? { off: 0, seen: at > was ? 1 : 1 - turn } : { off: n - at, seen: turn - 1 };
  return { off: n - at, seen: Math.min(1, turn) };
}
/** With less motion: the words between the card and the page. They go out where they stand on the card, and come again where they stand on the page. Where they are in the window, which is the whole screen by then. Never quite 0, or the button in them would lose the focus. */
export function wordsCalmly(full: number, c = CARD): { x: number; y: number; seen: number } {
  'worklet';
  if (full <= 0) return { x: c.words - c.side, y: -c.top, seen: 1 };
  return full < 0.5 ? { x: c.words, y: 0, seen: Math.max(0.02, 1 - 2 * full) } : { x: 0, y: 0, seen: Math.max(0.02, 2 * full - 1) };
}
/** From one place to another. */
export function between(a: Rect, b: Rect, at: number): Rect { 'worklet'; return { x: a.x + (b.x - a.x) * at, y: a.y + (b.y - a.y) * at, w: a.w + (b.w - a.w) * at, h: a.h + (b.h - a.h) * at }; }
/** Which cards are there: the one in the middle and its neighbours (beside: how many at each side), and those that were there a moment ago and are still on their way out. */
export function around(at: number, n: number, was: number[] = [], reach = 3, beside = 1): number[] {
  const all = new Set([...Array.from({ length: 2 * beside + 1 }, (_, k) => at - beside + k), ...was.filter((i) => Math.abs(i - at) <= reach)]);
  return [...all].filter((i) => i >= 0 && i < n).sort((a, b) => a - b);
}
/** The one that stands nearest to this one and is still in the row. -1: none of them is. */
export function nearest(ids: string[], at: number, now: string[]): number {
  const left = new Set(now);
  for (let k = 0; k < ids.length; k++) for (const i of [at + k, at - k]) if (i >= 0 && i < ids.length && left.has(ids[i]!)) return i;
  return -1;
}
