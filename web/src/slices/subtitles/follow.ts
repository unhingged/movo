import { useEffect } from 'react';
import type { SubtitleLanguage, SubtitlePiece, TitleSubtitles } from '../../api/types';
import { many, useToast } from '../../kit';
import type { Spot } from './api';
import { useOpened } from './window';
import { got } from './words';

/** What this person asked movo to look for, until it is known how that ended. spot: they looked at one film or episode. was: the mark of the ones that they want replaced. */
interface Wish { id: string; lang: SubtitleLanguage; spots: string[]; spot?: Spot | null; tried: number; was?: string | null }
let wishes: Wish[] = [];
export const at = (p: Pick<SubtitlePiece, 'season' | 'episode'>) => `${p.season ?? 0}.${p.episode ?? 0}`;
/** Two that aren't the same differ here, also when both came in the same moment. */
export const mark = (p: SubtitlePiece) => [p.at, p.from, p.fit, p.movedBy, p.sounds].join();
export const follow = (w: Wish) => { wishes = [...wishes.filter((x) => x.id !== w.id || x.lang.code !== w.lang.code || !x.spots.some((s) => w.spots.includes(s))), w]; };

/** The ones that are here take the place of others, and came while somebody watched. was: the ones before, as they were when this was opened. */
export const replaced = (id: string, lang: string, piece: SubtitlePiece) => wishes.find((w) => w.id === id && w.lang.code === lang && w.was !== undefined && w.spots.includes(at(piece)));

/** Says how it ended, while the page of the title is open. movo carries on without it. */
export function useFollow(t: TitleSubtitles | undefined) {
  const toast = useToast(), now = useOpened(t?.kind === 'series').open;
  useEffect(() => {
    if (!t) return;
    for (const w of wishes.filter((x) => x.id === t.titleId)) {
      const all = t.languages.find((l) => l.language.code === w.lang.code)?.pieces.filter((p) => w.spots.includes(at(p))) ?? [], name = w.lang.name;
      if (!all.length || all.some((p) => p.state === 'looking')) continue;
      wishes = wishes.filter((x) => x !== w);
      const here = all.filter((p) => got(p) && (w.was === undefined || mark(p) !== w.was)), one = here[0], shown = now?.on === 'one' && now.lang === w.lang.code && at({ season: now.spot?.season ?? null, episode: now.spot?.episode ?? null }) === w.spots[0];
      // Whoever looks at them reads it there
      if (one && w.was !== undefined) { if (!shown) toast('There are new ones'); }
      else if (w.was !== undefined) toast(`There are no other ${name} ones yet. movo keeps looking`);
      else if (one) toast(w.spot !== undefined ? `${name} subtitles are here` : here.length > 1 ? `${many(here.length, 'more episode')} have ${name} subtitles` : `Episode ${one.episode} has ${name} subtitles now`);
      else if (all[0]!.state === 'noneYet') toast(`${w.tried ? 'Still no' : 'No'} good ${name} ones${w.tried ? '' : ' yet'}. movo keeps looking`);
    }
  }, [t]);
}
