/* The copy as one card on a large screen: how sharp it is stands in a square, and the rest beside it. The tablet and the TV draw it. No React in here. */
import type { Specs } from './tells';

/** subs: the first words of what movo knows about its subtitles. here: it is a copy that is here, so there is more to see about it. */
export function squareOf({ head, cells }: NonNullable<Specs>, subs: string | undefined) {
  const cell = (k: string) => cells.find(([n]) => n === k), here = head === 'Your copy', [picture, sound, size, beside] = [cell('Picture')?.[1] ?? '', cell('Sound')?.[1] ?? '', cell('Size'), cell('Subtitles')?.[1] ?? ''];
  const about = here && subs ? subs : beside && !/^(Not known|None)/.test(beside) ? `${beside} subtitles` : '', last = [size?.[1], size?.[2], picture.includes('HDR') && 'HDR'].filter(Boolean).join(', ');
  return { here, sharp: picture.split(/[, ]/)[0]!.replace(/^Not$/, '?'), sound, about, last, aloud: `${head}: ${[picture, sound, about, last].filter(Boolean).join(', ')}` };
}
