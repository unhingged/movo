import type { LibraryTitle, TitleCard } from '@/api/types';
import type { Shown } from '@/api/library';
import { here } from './words';

/** Something that isn't here. season: a series is here, and this season of it isn't. missing: how many seasons, when it can't be said which. */
export interface Want { title: TitleCard; season: number | null; missing: number }

/** The first season of which nothing is here. Some series count their seasons in years, and there the one before 2019 needn't be 2018. */
export function firstMissing(seasons: number[]): number | null {
  if (seasons.some((n) => n > 99)) return null;
  let n = 1;
  while (seasons.includes(n)) n++;
  return n;
}

/** What stands under the library: first the series with whole seasons missing, then what is popular and isn't here. */
export function wanted(gaps: LibraryTitle[], popular: TitleCard[], kind: Shown['kind'], most: number): Want[] {
  const more = gaps.filter((g) => g.title.kind === 'series' && !g.goneAt && g.title.standing.seasonsMissing > 0).map((g): Want => ({ title: g.title, season: firstMissing(g.seasons), missing: g.title.standing.seasonsMissing }));
  const known = new Set(more.map((w) => w.title.id)), rest = popular.filter((t) => !here(t) && t.standing.kind !== 'part' && !known.has(t.id) && known.add(t.id)).map((title): Want => ({ title, season: null, missing: 0 }));
  return [...more, ...rest].filter((w) => kind === 'all' || w.title.kind === kind).slice(0, most);
}
