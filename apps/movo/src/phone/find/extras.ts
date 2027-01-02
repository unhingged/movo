/* The parts of a title's page below its episodes, as plain data, after prototype/title/page.js: trailers and extras, the facts, what the signs mean, and what goes out when somebody sends a title. No React in here. */
import type { TitleView, TrailerView, VideoKind } from '@/api/types';
import { meanOf, signsOf, type SmallSign } from './signs';
import { infoOf } from './tells';

/** What a server up to 0.4.0 calls a trailer has no kind. It doesn't say either what could upset somebody, and has no other wide pictures: then these things aren't there. */
export type Video = TrailerView & { kind?: VideoKind };

// ---------- Trailers and extras ----------

/** art: its picture, always one of movo's own, because nothing is asked of YouTube before somebody presses. at: which part of it, when several cards have the same one: how far from the left and from the top, and how much larger. */
export interface Clip { video: Video; art: `/${string}` | null; at: [x: number, y: number, by: number] }
const PARTS: Clip['at'][] = [[0.5, 0.5, 1], [0.18, 0.6, 1.55], [0.88, 0.3, 1.5], [0.5, 0.16, 1.7], [0.2, 0.24, 1.8], [0.84, 0.72, 1.7], [0.46, 0.8, 1.6], [0.5, 0.4, 2]];
const TRAILER = /^(trailer|teaser)$/;
export const isTrailer = (v: Video) => !v.kind || TRAILER.test(v.kind);
export const videosOf = (t: TitleView): Video[] => (t.videos?.length ? t.videos : t.trailers);
export function clipsOf(t: TitleView): { head: string; clips: Clip[] } | null {
  const all = videosOf(t), id = encodeURIComponent(t.id), scenes = t.scenes ?? 0;
  if (!all.length) return null;
  return {
    head: all.length === 1 ? (isTrailer(all[0]!) ? 'Trailer' : 'Extra') : all.every(isTrailer) ? 'Trailers' : 'Trailers and extras',
    // The first ones get a picture of their own. For what is left the large picture of the title has to do, each time another part of it
    clips: all.map((video, i): Clip => (i < scenes ? { video, art: `/art/${id}/scene/${i + 1}`, at: PARTS[0]! } : { video, art: t.hasBackdrop ? `/art/${id}/backdrop` : t.hasPoster ? `/art/${id}/poster` : null, at: PARTS[t.hasBackdrop ? (i - scenes + (scenes ? 1 : 0)) % PARTS.length : 0]! })),
  };
}
/** What plays after a press. A trailer that isn't allowed here gives its turn to the next one, but nobody who chose something else gets a trailer instead. */
export function turnsOf(t: TitleView, key: string | null): Video[] {
  const all = videosOf(t), one = all.find((v) => v.key === key);
  return !one ? t.trailers : isTrailer(one) ? [one, ...all.filter((v) => v !== one && isTrailer(v))] : [one];
}

// ---------- Information ----------

export type Fact = [name: string, value: string];
/** So long a value may be to stand beside another one. */
const SHORT = 21;
/** Everything the page says about it, and at its end what could upset somebody. That has a line of its own and doesn't stand beside the age, because the two can come from different countries. */
export function factsOf(t: TitleView, more?: Fact, now?: Date): Fact[][] {
  const warns = warned(t);
  return [...pairs(infoOf(t, now)), ...(warns ? [[warns]] : []), ...(more ? [[more]] : [])];
}
/** What could upset somebody, as one value. */
export function warned(t: TitleView): Fact | null {
  const all = (t.warnings ?? []).map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(', ');
  return all ? ['Contains', all] : null;
}
/** Two short ones stand beside each other, a long one has the whole line. A short one that would stand alone takes the next short one up to it. */
export function pairs(all: Fact[]): Fact[][] {
  const left = [...all], out: Fact[][] = [];
  for (let a = left.shift(); a; a = left.shift()) { const n = a[1].length > SHORT ? -1 : left.findIndex(([, v]) => v.length <= SHORT); out.push(n < 0 ? [a] : [a, left.splice(n, 1)[0]!]); }
  return out;
}

/** Each small sign that is there, with one line about it. The age explains itself. */
export const meansOf = (t: TitleView): { sign: SmallSign; text: string }[] => signsOf(t).flatMap((sign) => { const text = meanOf(sign); return text ? [{ sign, text }] : []; });

// ---------- Send it to somebody ----------

/** The page that a link leads to for whoever has no movo. Empty: it isn't published yet, and then only the name and movo's own address go out. Never the address of this movo: that is where somebody lives. */
export const PAGE = '';
/** The number stands behind a #, so it never leaves the browser that opens it. */
export function sendOf(t: Pick<TitleView, 'id' | 'name' | 'year'>, page: string = PAGE) { const name = t.year ? `${t.name} (${t.year})` : t.name; return { name, message: `${name}\n${page ? `${page}#${t.id}` : `movo://title/${t.id}`}` }; }
