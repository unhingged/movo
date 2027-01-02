/* The subtitles of one title, after web/src/slices/subtitles/api.ts. Which languages somebody reads is in mine.ts, and the service itself is settled in a browser. */
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, keep, queries, useMe } from './client';
import type { EpisodeMark, MySubtitles, SubtitleDetail, SubtitleDone, SubtitleLanguage, SubtitleLook, SubtitleOffers, SubtitlePiece, SubtitlesView, SubtitleTell, TitleSubtitles } from './types';

/** One episode of a series. A film has none. */
export interface Spot { season: number; episode: number }
export const spot = (at?: Spot | null) => ({ season: at?.season ?? null, episode: at?.episode ?? null });
const at = encodeURIComponent, asked = (s?: Spot | null) => (s ? `?season=${s.season}&episode=${s.episode}` : '');
/** The address of one language of a title, with what to do there. */
export const path = (id: string, lang: string, what = '', s?: Spot | null): `/${string}` => `/subtitles/titles/${at(id)}/${at(lang)}${what}${asked(s)}`;

/** While it says off, there is only what comes with a film. */
export const useSubs = () => { const on = !!useMe().data?.person; return useQuery({ queryKey: ['subtitles', 'view'], queryFn: () => api<SubtitlesView>('GET', '/subtitles'), enabled: on }); };
export const useMySubs = (on = true) => useQuery({ queryKey: ['subtitles', 'mine'], queryFn: () => api<MySubtitles>('GET', '/subtitles/mine'), enabled: on });
export const useTitleSubs = (id: string, on = true) => useQuery({ queryKey: ['subtitles', 'title', id], queryFn: () => api<TitleSubtitles>('GET', `/subtitles/titles/${at(id)}`), enabled: on, retry: false, refetchInterval: (q) => (q.state.data?.languages.some((l) => l.pieces.some((p) => p.state === 'looking')) ? 2500 : false) });
/** A few lines of one language. now: they are asked for again when others have taken their place. */
export const useDetail = (id: string, lang: string, s: Spot | null, now: SubtitlePiece) => useQuery({ queryKey: ['subtitles', 'one', id, lang, s?.season, s?.episode, now.state, now.at, now.movedBy], queryFn: () => api<SubtitleDetail>('GET', path(id, lang, '', s)) });
export const useOffers = (id: string, lang: string, s: Spot | null, on: boolean) => useQuery({ queryKey: ['subtitles', 'offers', id, lang, s?.season, s?.episode], queryFn: () => api<SubtitleOffers>('GET', path(id, lang, '/offers', s)), enabled: on, staleTime: 0, gcTime: 0, retry: false });

export const againSubs = () => queries.invalidateQueries({ queryKey: ['subtitles'] });
/** Looks right now. movo answers at once and goes on by itself. */
export const useLookNow = (id: string) => useMutation({ mutationFn: ({ lang, season, episodes }: { lang: SubtitleLanguage; season: number | null; episodes: number[] | null }) => api<TitleSubtitles>('POST', path(id, lang.code, '/look'), { season, episodes } satisfies SubtitleLook), onSuccess: (now) => keep(['subtitles', 'title', id], now) });
export function useTell(id: string, lang: string) {
  const key = ['subtitles', 'title', id];
  return useMutation({
    mutationFn: (on: boolean) => api<TitleSubtitles>('PUT', path(id, lang, '/tell'), { on } satisfies SubtitleTell),
    onMutate: async (on) => { const before = queries.getQueryData<TitleSubtitles>(key); if (before) await keep(key, { ...before, languages: before.languages.map((l) => (l.language.code === lang ? { ...l, told: on } : l)) }); return before; },
    onError: (_, __, before) => { if (before) void keep(key, before); },
    onSuccess: (now) => keep(key, now),
  });
}
/** Takes a change back. Only people who run movo get its id, so for everybody else there is nothing to press. */
export const undoSubs = (id: string | null) => (id ? () => api('POST', `/subtitles/history/${at(id)}/undo`).finally(againSubs) : undefined);
export type Done = SubtitleDone;

// ---------- What the page of a title says about them ----------

const got = (p?: SubtitlePiece) => !!p && (p.state === 'inside' || p.state === 'here' || p.state === 'wrong'), gone = (p?: SubtitlePiece) => !!p && !got(p) && p.state !== 'notNeeded';
/** For the seasons and episodes of a series: the language somebody reads that this one lacks. Only the ones without say something. */
export function useMute(id: string, series: boolean) {
  const view = useSubs().data, t = useTitleSubs(id, series).data, on = view && view.service !== 'off' && t?.here && t.kind === 'series', mine = on ? t.languages.filter((l) => l.mine) : [];
  return {
    mute: (season: number, episode: number) => mine.find((l) => gone(l.pieces.find((p) => p.season === season && p.episode === episode)))?.language.name ?? '',
    /** "2 without Hungarian", for a season. */
    season: (n: number) => { for (const l of mine) { const no = l.pieces.filter((p) => p.season === n && gone(p)).length; if (no) return `${no} without ${l.language.name}`; } return ''; },
    /** Which marks of a season stand for an episode that is here without them. A season counts its marks and not its numbers, so the first one that is here is the first one movo knows. */
    ticks: (n: number, marks: EpisodeMark[]) => { const all = mine.map((l) => l.pieces.filter((p) => p.season === n)); let k = -1; return marks.map((m) => m === 'here' && ++k >= 0 && all.some((p) => gone(p[k]))); },
  };
}
/** For the facts of a title. here: the line above says it, so the facts don't. gets: what movo would get with it. Neither until movo knows. */
export function useSubFacts(id: string): { here?: boolean; gets?: string[] } {
  const t = useTitleSubs(id).data;
  return !t ? {} : t.here ? { here: true } : { gets: t.gets.map((l) => l.name) };
}
/** For "Something is wrong with it": whoever says that subtitles are missing gets help with them, and not another copy. Null where movo can't help. */
export function useHelp(id: string): { on: 'eps' | 'wrong' | 'one'; lang: string } | null {
  const role = useMe().data?.person?.role, view = useSubs().data, t = useTitleSubs(id).data, l = t?.languages.find((x) => x.mine) ?? t?.languages[0];
  if (!view || view.service === 'off' || role === 'viewer' || !t?.here || !l) return null;
  return { on: t.kind === 'series' ? 'eps' : got(l.pieces[0]) ? 'wrong' : 'one', lang: l.language.code };
}
