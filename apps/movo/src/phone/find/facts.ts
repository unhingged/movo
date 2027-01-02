import { usePerson } from '@/api/client';
import { useTitleAsk } from '@/api/requests';
import { useSubFacts } from '@/api/subs';
import { useQualities } from '@/api/titles';
import type { EpisodeView, SeasonView, TitleView } from '@/api/types';
import { gb, list, many } from '@/look/text';
import { count, held, real } from './answer';
import { ageIn, comes, length, res } from './words';
import type { Want } from './wanted';

/* What the page of a title says about its copy and about itself, for the phone and the TV. Only words: each draws them after its own drawing. */

/** What the copy is like, or what somebody would get, as far as the names of the files say. Null: nothing to say. */
export function useSpecs(t: TitleView): { head: string; cells: [name: string, value: string, about: string][] } | null {
  const me = usePerson(), copy = t.goneAt && !t.copy?.coming ? null : t.copy, guess = !copy && !t.goneAt && me.role !== 'viewer', f = useTitleAsk(t.id, true).data?.forecast, facts = guess ? f?.offer?.facts : null, wants = useQualities().data?.languages ?? [], more = useSubFacts(t.id);
  if (!copy && !facts) return null;
  const at = (copy ?? facts)!, p = at.resolution, sound = copy ? copy.sound : facts!.languages.length ? facts!.languages : [t.language], lack = wants.find((l) => l !== 'English' && !sound.includes(l)), subs = [...new Set([...(more.gets ?? []), ...at.subtitles])], none = !!copy && !copy.coming;
  return {
    head: none ? 'Your copy' : t.request ? 'What is coming' : "What you'd get",
    cells: [
      ['Picture', [res(p) || 'Not known', (at.hdr || at.dolbyVision) && 'HDR'].filter(Boolean).join(', '), p === 2160 ? 'Sharp on a big TV' : p === 1080 ? 'Sharp on most TVs' : p ? 'Fine on a phone or tablet' : "The name doesn't say"],
      ['Sound', list(sound), sound.length > 1 ? 'You choose while you watch' : lack ? `No ${lack} sound` : 'The original'],
      // Once it is here, a line of its own says it
      ...(more.here ? [] : [['Subtitles', subs.length ? list(subs) : none ? 'None beside it' : 'Not known yet', more.gets?.length ? 'movo gets them with it' : subs.length ? 'What comes inside it' : none ? 'The file itself may have some' : "The name doesn't say"] as [string, string, string]]),
      ['Size', gb(copy?.size ?? f!.size), t.kind === 'series' ? many(real(t).reduce((n, s) => n + s.episodes, 0), 'episode') : t.minutes ? length(t.minutes) : ''],
    ],
  };
}

/** The lines of "More about it". Empty: nothing more is known yet. */
export function aboutOf(t: TitleView): [name: string, value: string][] {
  const set = t.collection;
  return ([
    ['Original title', t.originalName !== t.name && t.originalName], ['Language', t.language], ['Age', t.age && ageIn(t.age)], ['Country', list(t.countries)], ['Made by', list(t.studios)], ['First shown on', list(t.networks)],
    ['How it stands', t.kind === 'series' && (t.running ? 'More is coming' : t.status === 'ended' || t.status === 'canceled' ? 'It has ended' : '')], ['Collection', set && `${set.name}${set.part && set.of ? `, part ${set.part} of ${set.of}` : ''}`], ['Awards', t.awards],
  ] as const).flatMap(([k, v]): [string, string][] => (v ? [[k, String(v)]] : []));
}

// ---------- Seasons and episodes ----------

export const seasonName = (s: Pick<SeasonView, 'number'>) => (s.number ? `Season ${s.number}` : 'Specials');
/** What there is of a season, in two or three words. */
export function seasonSays(s: SeasonView) {
  const here = count(s, 'here');
  return here === s.marks.length ? 'All here' : here ? `${here} of ${s.marks.length} here` : count(s, 'onTheWay') ? 'On its way' : count(s, 'soon') === s.marks.length ? 'Not out yet' : 'Not here';
}
/** The page opens where something is going on: a hole, a download, or the season that is running now. */
export const seasonFirst = (t: TitleView) => ((held(t) && real(t).find((s) => s.marks.some((m) => m === 'missing' || m === 'onTheWay' || m === 'soon'))) || real(t)[0] || t.seasons[0])?.number ?? 1;
/** "9 episodes, 2022" */
export function episodesSay(of: EpisodeView[]) { const years = [...new Set(of.map((e) => e.airs?.slice(0, 4)).filter(Boolean))]; return [many(of.length, 'episode'), years.length > 1 ? `${years[0]} to ${years.at(-1)}` : years[0]].filter(Boolean).join(', '); }
/** On air for less than eight days. */
export const isNew = (e: EpisodeView) => { const n = e.airs ? (Date.now() - Date.parse(e.airs)) / 86_400_000 : -1; return n >= 0 && n < 8; };

/** What stands under something that isn't here: "Season 2", "Out 28 January", "2021" */
export const under = ({ title: t, season, missing }: Want) => (season ? `Season ${season}` : missing ? `${many(missing, 'season')} missing` : t.comes ? comes(t.comes) : t.year ? String(t.year) : '');
