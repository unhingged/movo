import { usePlayTitle } from '@/api/play';
import { useEpisodes, useTitleAsk } from '@/api/requests';
import type { PlayStart } from '@/api/types';

/** An episode as a list in the player shows it. far: how much of it was watched, 0 to 1 */
export interface Told { n: number; name: string; says: string; label: string; now: boolean; seen: boolean; far: number }

/** The episodes of this season that are here, and the next season when it could be asked for. */
export function useSeason(f: PlayStart, at: number): { list: Told[]; after: { season: number; asked: boolean; may: boolean } | null } {
  const season = f.season!, { data: names } = useEpisodes(f.titleId, season), { data: mine } = usePlayTitle(f.titleId), ask = useTitleAsk(f.titleId).data, next = ask?.seasons.find((s) => s.number === season + 1);
  const list = (mine?.episodes ?? []).filter((e) => e.season === season && e.here).map((e): Told => {
    const n = e.episode, now = n === f.episode, name = names?.find((x) => x.number === n)?.name || `Episode ${n}`, length = now ? f.length : e.length, left = length ? Math.max(1, Math.round((length - (now ? at : 0)) / 60)) : null, seen = e.watched && !now, says = `Episode ${n}${left === null ? '' : `, ${left} min${now ? ' left' : ''}`}`;
    return { n, name, says, label: `${name}, ${says}${now ? ', playing' : seen ? ', watched' : ''}`, now, seen, far: now ? at / Math.max(1, f.length) : e.at && e.length ? e.at / e.length : 0 };
  });
  return { list, after: next && next.here === 0 && next.out > 0 && ask && (next.asked || ask.mayAsk) ? { season: next.number, asked: next.asked, may: ask.mayAsk } : null };
}
