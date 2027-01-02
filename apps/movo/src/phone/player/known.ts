import type { AskEpisode, PlayStart, PlayTitle } from '@/api/types';
import type { What } from '@/player';

/** What this device knows about a film without having opened it. */
export interface Known { /** In the shape of an opened film, so the same parts can show it. What isn't known is empty */ film: PlayStart; at: number; /** Its episodes are known */ list: boolean; /** The languages of its sound and subtitles are known */ tongues: boolean; /** It has a wide picture, as far as anybody said */ backdrop: boolean }

/** Which episode it is. A series that was opened without one goes on with its next */
export const episodeOf = (first: What, mine?: PlayTitle) => (first.season != null ? { season: first.season, episode: first.episode ?? null } : { season: mine?.next?.season ?? null, episode: mine?.next?.episode ?? null });

/**
 * A film that can't be opened still has a name, a picture, a place and its lists: the page somebody came from has them already. So the message about what is wrong
 * doesn't stand on black. Only an opened film knows its chapters, which subtitles are on and why movo converts it. That is left out, and never guessed.
 */
export function knownOf(first: What, name: string | undefined, title?: { name: string; hasBackdrop: boolean }, mine?: PlayTitle, names?: AskEpisode[]): Known | null {
  const called = title?.name ?? name, { season, episode } = episodeOf(first, mine);
  if (!called) return null;
  const e = episode === null ? null : mine?.episodes.find((x) => x.season === season && x.episode === episode), length = (episode === null ? mine?.length : e?.length) ?? 0, at = Math.min(first.from ?? (episode === null ? mine?.at : e?.at) ?? 0, length);
  // For a series movo names the languages of the next episode, and only of that one
  const same = episode === null || (mine?.next?.season === season && mine.next.episode === episode), sound = (same && mine?.sound) || [], words = (same && mine?.subtitles) || [];
  const film: PlayStart = {
    id: '', how: 'asIs', why: [], url: '', hls: false, from: at, length, titleId: first.titleId, name: called, season, episode, episodeName: names?.find((x) => x.number === episode)?.name || null, facts: [],
    sounds: sound.map((x) => ({ id: x, language: null, name: x, codec: '', channels: 0, on: false })), subtitles: words.map((x) => ({ id: x, language: null, name: x, forced: false, sounds: false, picture: false, url: null, fresh: false })),
    chapters: [], next: null, subtitle: null, rate: 0, intro: null, credits: null, waits: null, strip: null, finds: null,
  };
  return { film, at, list: !!mine?.episodes.some((x) => x.season === season && x.here), tongues: sound.length + words.length > 0, backdrop: title?.hasBackdrop !== false };
}
