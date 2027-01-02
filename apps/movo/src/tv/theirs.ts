import type { TitleCard } from '@/api/types';
import { coming, here } from '@/phone/find/words';

/** The rows of somebody's page: one for each kind, and in each of them first what is here, then what is on its way. Otherwise in the order movo sends them. */
export interface Theirs { key: TitleCard['kind']; head: string; titles: TitleCard[] }
export const theirs = (all: TitleCard[]): Theirs[] => ([['movie', 'Movies'], ['series', 'Series']] as const).map(([key, head]) => {
  const own = all.filter((t) => t.kind === key), way = (t: TitleCard) => !here(t) && !!coming(t.standing);
  return { key, head, titles: [...own.filter(here), ...own.filter(way), ...own.filter((t) => !here(t) && !way(t))] };
}).filter((r) => r.titles.length > 0);

/** So many letters have room in the line of a chosen cover. */
const ROOM = 23;
/** The line in a cover on somebody's page: who they play in it or what they did, and whether it is here. Where both don't fit, the second one counts. */
export const partOf = (as: string, state: string) => { const both = [as, state].filter(Boolean).join(' · '); return [...both].length <= ROOM ? both : state; };
