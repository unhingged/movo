/* What movo puts into the row with the very large pictures: titles that are here and that this person hasn't seen. A few today and others tomorrow. Nothing is drawn here: big.tsx does that. */
import type { TitleCard } from '@/api/types';

/** At most so many, and fewer than so many are no row. */
const MOST = 6, LEAST = 3;
/** From the best of them, so a day never brings what is only middling. */
const FROM = 30;

/** A number between 0 and 1 for one title on one day. The same on every device, and nothing is kept for it. */
export function dice(id: string, day: string): number {
  let h = 2166136261;
  for (const c of `${day} ${id}`) { h ^= c.codePointAt(0)!; h = Math.imul(h, 16777619); }
  // Titles whose names are nearly the same end up far from each other too
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
/** This person's day, "2027-01-01". */
export const dayOf = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

const rated = (a: TitleCard, b: TitleCard) => (b.rating ?? 0) - (a.rating ?? 0);
/**
 * The ones for this day, best rated first. not: those that stand on the page already.
 * Each title has its own number for the day, so when one has been watched, only that one goes and one other comes. The rest stays where it is.
 */
export function forToday(all: TitleCard[], day: string, not: ReadonlySet<string>): TitleCard[] {
  const best = all.filter((t) => t.rating && !not.has(t.id)).sort(rated).slice(0, FROM), now = best.map((t) => ({ t, n: dice(t.id, day) })).sort((a, b) => a.n - b.n).slice(0, MOST).map((x) => x.t);
  return now.length < LEAST ? [] : now.sort(rated);
}
/** How wide a large card is on a tablet: two stand there whole, and the third looks in, or the row would seem to end at the edge. room: from the first one to the edge of the screen. */
export const two = (room: number) => Math.min(460, Math.floor((room - 2 * 18 - 56) / 2));
