/* The small signs on a title's page, after prototype/title/page.js: the age, and what the file on this server really has. Every file says what it is, from SD to 4K. The phone, the tablet and the TV each draw
   them in their own size (SmallSigns.tsx). Words, no logos. What movo doesn't know yet gets no sign, so there is never one that says no. */
import type { AgeRating, CopyView, TitleView } from '@/api/types';
import { held } from './answer';
import { age } from './words';

export interface SmallSign {
  text: string;
  /** Whole words for whoever listens */
  aloud: string;
  /** What is drawn when that isn't just its words in a frame. full: on a light ground, with the word cut out of it */
  draw?: { text: string; full?: boolean }[];
  /** A finer frame: the smallest picture, and what is still on its way */
  thin?: boolean;
  /** What is about the same and stands beside each other shares one frame */
  of?: 'picture' | 'words';
  /** What it means, where that depends on the title. Otherwise it stands in MEANS */
  mean?: string;
}

/** allHdr10Plus: from the server after 0.5.1 on. An older one doesn't say it, and then it is HDR like the others. */
type Copy = CopyView & { allHdr10Plus?: boolean | null };
const copyOf = (t: TitleView): Copy | null => (held(t) && t.copy && !t.copy.coming ? t.copy : null);
/** The picture. all… is what movo read in the files, and of a series what all of its episodes here have in common. null: it hasn't read them yet, and what the name of a file promises gets no sign.
    An older server (0.4.0) doesn't have these fields and only knows the three plain ones. For a movie they are good enough. For a series they are those of the best episode, and a sign has to be true for each of them, so there is none. */
const pictureOf = (t: TitleView, c: Copy): { resolution?: number | null; hdr?: boolean | null; dolbyVision?: boolean | null; plus?: boolean | null } => (c.allResolution !== undefined ? { resolution: c.allResolution, hdr: c.allHdr, dolbyVision: c.allDolbyVision, plus: c.allHdr10Plus } : t.kind === 'movie' ? c : {});

// ---------- The size ----------

const SIZES = [[2160, '4K'], [1080, 'Full HD'], [720, 'HD'], [0, 'SD']] as const, PICTURE = { of: 'picture' } as const;
type Size = (typeof SIZES)[number][1];
/** The server counts the lines the way people name them, so a film that is cut wide isn't taken for a smaller one: 3840 by 1600 is 2160, 1920 by 800 is 1080, 1280 by 536 is 720 and 720 by 304 is 480. */
const sizeOf = (lines: number): Size => SIZES.find(([from]) => lines >= from)![1];
const SAID: Record<Size, string> = { '4K': '4K', 'Full HD': 'Full HD', HD: 'HD', SD: 'standard definition' };
/** It fills up as the picture gets better: a fine frame, a whole one, half filled, filled. */
const SIZE: Record<Size, SmallSign> = {
  SD: { text: 'SD', aloud: SAID.SD, thin: true, ...PICTURE }, HD: { text: 'HD', aloud: SAID.HD, ...PICTURE },
  'Full HD': { text: 'Full HD', aloud: SAID['Full HD'], draw: [{ text: 'Full' }, { text: 'HD', full: true }], ...PICTURE }, '4K': { text: '4K', aloud: SAID['4K'], draw: [{ text: '4K', full: true }], ...PICTURE },
};

/** A better copy that is really coming: its download runs. Not one that somebody only asked for, and not one that is stuck. Only of a movie, because a request for a series is about episodes that are missing. */
function comingOf(t: TitleView, now: number): Size | null {
  const r = t.request, to = r?.release?.facts.resolution;
  if (!r || !to || t.kind !== 'movie' || r.stuck || r.paused || (r.state !== 'downloading' && r.state !== 'importing')) return null;
  // The copy is here a moment before its request is over
  return t.addedAt && new Date(t.addedAt) >= new Date(r.askedAt) ? null : SIZES.findIndex(([, x]) => x === sizeOf(to)) < SIZES.findIndex(([, x]) => x === sizeOf(now)) ? sizeOf(to) : null;
}
function sizeSign(t: TitleView, c: Copy): SmallSign | null {
  const lines = pictureOf(t, c).resolution;
  if (lines == null) return null;
  const has = sizeOf(lines), best = t.kind === 'series' && c.resolution ? sizeOf(Math.max(lines, c.resolution)) : has, to = comingOf(t, lines);
  if (to) return { text: `${has} → ${to}`, aloud: `${SAID[has]}, and ${SAID[to]} is on its way`, thin: true, mean: `A better copy is on its way. You have ${has} now, and ${to} is coming.` };
  return best === has ? SIZE[has] : { text: `${has} – ${best}`, aloud: `from ${SAID[has]} to ${SAID[best]}`, mean: `Its episodes differ. The smallest picture is ${has}, and the best one is ${best}.`, ...PICTURE };
}
/** Whether its size stands among the signs. Then no sentence has to say it again. */
export const sized = (t: TitleView) => { const c = copyOf(t); return !!c && sizeSign(t, c) !== null; };

// ---------- Light and sound, for the page of a title and for the start of a film ----------

export type Light = 'dolbyVision' | 'hdr10Plus' | 'hdr';
const LIGHT: Record<Light, string> = { dolbyVision: 'Dolby Vision', hdr10Plus: 'HDR10+', hdr: 'HDR' };
export const sizeOnly = (lines: number): SmallSign => SIZE[sizeOf(lines)];
export const lightSign = (l: Light): SmallSign => ({ text: LIGHT[l], aloud: l === 'hdr10Plus' ? 'HDR10 plus' : LIGHT[l], ...PICTURE });
const SPEAKERS = [[8, '7.1', 'seven'], [7, '6.1', 'six'], [6, '5.1', 'five']] as const;
/** Only the best one. Stereo is nothing special, so it has no sign. */
export function soundSign(channels: number | null | undefined, atmos: boolean | null | undefined): SmallSign | null {
  const many = SPEAKERS.find(([from]) => (channels ?? 0) >= from);
  return atmos === true ? { text: 'Dolby Atmos', aloud: 'Dolby Atmos' } : many ? { text: many[1], aloud: `${many[1]} surround sound` } : null;
}

// ---------- What they mean ----------

/** One line about each, for the end of the page. */
export const MEANS: Record<string, string | undefined> = {
  SD: 'Smaller than HD. It is fine on a phone and looks softer on a large TV.', HD: 'Sharp on a phone and a tablet, and a little softer on a large TV.', 'Full HD': 'More than twice as many dots as HD. Sharp on most TVs.', '4K': 'Four times as many dots as Full HD. You see it best on a large TV.',
  'Dolby Vision': 'Brighter lights and deeper shadows, on a screen that can show it.', HDR: 'Brighter lights and deeper shadows, on a screen that can show it.', 'HDR10+': 'HDR that is set anew for every scene, on a screen that can show it.',
  ...Object.fromEntries(SPEAKERS.map(([, x, n]) => [x, `Sound for ${n} speakers around you, and one more for the deep sounds.`])),
  'Dolby Atmos': 'Sound from all around you and from above, with the right speakers or headphones.', CC: 'It has subtitles.', SDH: 'Subtitles that also say who speaks and what one hears.', AD: 'A voice says what there is to see.',
};
/** The age explains itself, and has none. */
export const meanOf = (s: SmallSign) => s.mean ?? MEANS[s.text];

/** The age alone, for where nothing else is said about the file. */
export const signOf = (a: AgeRating | null | undefined): SmallSign | null => { const printed = a && age(a); return printed ? { text: printed[0], aloud: printed[1] ?? printed[0] } : null; };
export const WORDS: SmallSign[] = [{ text: 'CC', aloud: 'subtitles', of: 'words' }, { text: 'SDH', aloud: 'subtitles for the hard of hearing', of: 'words' }, { text: 'AD', aloud: 'audio description', of: 'words' }];

/** In this order everywhere. A title that isn't here has only its age. */
export function signsOf(t: TitleView): SmallSign[] {
  const c = copyOf(t), p = c && pictureOf(t, c), has = [c?.hasSubtitles, c?.sdh, c?.audioDescription];
  return [signOf(t.age), ...(c ? [sizeSign(t, c), p?.dolbyVision ? lightSign('dolbyVision') : p?.hdr ? lightSign(p.plus ? 'hdr10Plus' : 'hdr') : null, soundSign(c.channels, c.atmos), ...WORDS.filter((_, i) => has[i] === true)] : [])].filter((x): x is SmallSign => !!x);
}
