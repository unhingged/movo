import type { EpisodeMark } from '../../api/types';
import { usePerson } from '../../api/me';
import { useSubs, useTitleSubs } from './api';
import { useOpenWindow } from './window';
import { got, gone } from './words';

/** For the seasons and episodes of a series: the language somebody reads that this one lacks. Only the ones without say something. */
export function useMute(id: string) {
  const view = useSubs().data, t = useTitleSubs(id).data, on = view && view.service !== 'off' && t?.here && t.kind === 'series', mine = on ? t.languages.filter((l) => l.mine) : [];
  const mute = (season: number, episode: number) => mine.find((l) => gone(l.pieces.find((p) => p.season === season && p.episode === episode)))?.language.name ?? '';
  /** "2 without Hungarian", for a season. */
  const season = (n: number) => { for (const l of mine) { const no = l.pieces.filter((p) => p.season === n && gone(p)).length; if (no) return `${no} without ${l.language.name}`; } return ''; };
  /** Which marks of a season stand for an episode that is here without them. A season counts its marks and not its numbers, so the first one that is here is the first one movo knows. */
  const ticks = (n: number, marks: EpisodeMark[]) => {
    const all = mine.map((l) => l.pieces.filter((p) => p.season === n));
    let k = -1;
    return marks.map((m) => m === 'here' && ++k >= 0 && all.some((p) => gone(p[k])));
  };
  return { mute, season, ticks };
}

/** For the facts of a title. here: the line above says it, so the facts don't. gets: what movo would get with it. Neither until movo knows. */
export function useFacts(id: string): { here?: boolean; gets?: string[] } {
  const t = useTitleSubs(id).data;
  if (!t) return {};
  return t.here ? { here: true } : { gets: t.gets.map((l) => l.name) };
}

/** For "Something is wrong with it": who says that subtitles are missing gets help with them, and not another copy. Null where movo can't help. */
export function useHelp(id: string) {
  const me = usePerson(), view = useSubs().data, t = useTitleSubs(id).data, open = useOpenWindow(), l = t?.languages.find((x) => x.mine) ?? t?.languages[0];
  if (!view || view.service === 'off' || me.role === 'viewer' || !t?.here || !l) return null;
  return () => open({ on: t.kind === 'series' ? 'eps' : got(l.pieces[0]) ? 'wrong' : 'one', lang: l.language.code });
}
