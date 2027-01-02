/* What stands on the Home Screen of an Apple TV while movo's icon has the focus there. Only the choice and the words, without the device and without movo, so that they can be tested. shelf.ts does the rest. */
import { fresh } from '@/phone/find/watch';
import type { From } from './cover';
import type { AgeRating, CarryOn, PlayTitle, TitleCard, TitleView } from '@/api/types';

/** Why a title stands there, in the order in which they come */
export type Why = 'carry' | 'new' | 'popular';
const WHYS = ['carry', 'new', 'popular'] as const, ABOVE: Record<Why, string> = { carry: 'Carry on watching', new: 'New in your library', popular: 'Popular this week' };
/** A row fills its share first. What another one leaves free is filled up afterwards */
const SHARE: Record<Why, number> = { carry: 4, new: 4, popular: 2 }, MOST = 10;

/** What is said about one of them, as plugins/top-shelf/TopShelf.swift reads it. A change here is a change there. */
export interface Said {
  id: string;
  title: string;
  above: string;
  text: string | null;
  genre: string | null;
  year: number | null;
  seconds: number | null;
  /** Small signs that the TV draws */
  marks: ('hd' | '4k' | 'hdr' | 'dolbyVision' | 'atmos')[];
  play: string;
  more: string;
}
export interface Item extends Said {
  /** The name of the file beside the list */
  picture: string;
  /** For movo itself: is it still the right one? */
  from: From;
}
export type Rows = Record<Why, string[]>;

/** Only what is here. What this person has begun stands in the first row, and what they took out of it doesn't come back in another one. */
export const rows = (carry: CarryOn[], unseen: TitleCard[], popular: TitleCard[]): Rows => ({
  carry: carry.map((c) => c.titleId),
  new: unseen.filter((t) => t.hasBackdrop).map((t) => t.id),
  popular: popular.filter((t) => t.hasBackdrop && (t.standing.kind === 'here' || t.standing.kind === 'part')).map((t) => t.id),
});

/** look says what stands there for a title, or null when it doesn't belong there. It is asked one after the other, and only as often as needed. */
export async function pick(from: Rows, look: (id: string, why: Why) => Promise<Item | null>): Promise<Item[]> {
  const got: Record<Why, Item[]> = { carry: [], new: [], popular: [] }, seen = new Set<string>(), full = () => WHYS.reduce((n, w) => n + got[w].length, 0) >= MOST;
  for (const share of [true, false]) for (const why of WHYS) for (const id of from[why]) {
    if (full() || (share && got[why].length >= SHARE[why])) break;
    if (seen.has(id)) continue;
    seen.add(id);
    const item = await look(id, why);
    if (item) got[why].push(item);
  }
  return WHYS.flatMap((w) => got[w]);
}

/** 18 and what other countries write for it */
const grown = (a: AgeRating | null) => !!a && (Number(/\d+/.exec(a.label)?.[0] ?? 0) >= 18 || /^(NC-17|TV-MA|X|XXX)$/i.test(a.label));

/** From movo's words for a file to the signs. Of each line only the first that fits, because the TV shows one resolution and one kind of light */
const MARKS: [Item['marks'][number], RegExp][][] = [[['4k', /^[48]K$/], ['hd', /^(1440|1080|720)p$/]], [['dolbyVision', /^Dolby Vision$/], ['hdr', /^(HDR|HLG)/]], [['atmos', /^Dolby Atmos$/]]];

export interface About {
  /** The scheme that opens this app and no other: movo and movo Dev can be on the same TV */
  app: string;
  /** Several people use this TV */
  several: boolean;
}
/**
 * One title, or null. The Home Screen is seen by everybody in the room, and before anybody said who they are. So a title for adults never stands there as new or popular,
 * and among what somebody carries on with only when nobody else is signed in on this TV.
 */
export function item(why: Why, t: TitleView, p: PlayTitle, { app, several }: About): Said | null {
  const series = t.kind === 'series', here = series ? !!p.next : t.standing.kind === 'here', at = encodeURIComponent(t.id);
  if (!here || !t.hasBackdrop || (why !== 'carry' && !fresh(p)) || (grown(t.age) && (several || why !== 'carry'))) return null;
  const has = (word: RegExp) => p.facts.some((f) => word.test(f)), minutes = t.minutes ? t.minutes * 60 : null;
  return {
    id: t.id, title: t.name, above: ABOVE[why], text: t.overview.trim() || null, genre: t.genres.slice(0, 2).join(', ') || null, year: t.year,
    seconds: (series ? p.next?.length : null) ?? minutes ?? p.length,
    marks: MARKS.flatMap((of) => of.find(([, word]) => has(word))?.[0] ?? []),
    play: `${app}://player?id=${at}`, more: `${app}://title/${at}`,
  };
}

const DAY = 86_400_000;
/** What stands there now, from what list() wrote. Empty when it can't be read, or when an older movo wrote it. */
export function stood(text: string | null): Map<string, Item> {
  try { return new Map((JSON.parse(text ?? '') as { items: Item[] }).items.filter((i) => i.from).map((i) => [i.id, i])); } catch { return new Map(); }
}
/** What is written into the folder. A TV on which nobody opens movo for a month shows movo's own picture again. The day moves on once a week, so a list that stays the same isn't written every time. */
export const list = (items: Item[], now = Date.now()) => JSON.stringify({ until: (Math.ceil(now / (7 * DAY)) * 7 * DAY + 28 * DAY) / 1000, items });
