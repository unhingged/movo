/* Who made a title and who is in it: only words and order, no questions to movo. Those are in titles.ts. */
import type { Credit, Everybody, TitleView } from './types';

/** The row "Cast and crew": who directed or created it first, then who is in it, everybody once. An older movo knows only names and parts, so there it is put together here. */
export function peopleOf(t: Pick<TitleView, 'kind' | 'by' | 'cast' | 'people'>): Credit[] {
  if (t.people) return t.people;
  const [job, too] = t.kind === 'series' ? ['Created by', 'Creator'] : ['Director', 'Director'], also = new Map(t.cast.map((p) => [p.id, p]));
  // Somebody who made it and also plays in it: "Creator, Charles"
  const by = t.by.map((p) => { const part = also.get(p.id)?.as; also.delete(p.id); return { ...p, as: part ? `${too}, ${part}` : job }; });
  return [...by, ...t.cast.filter((p) => also.has(p.id))];
}
/** movo knows everybody, so the heading leads to them. */
export const knowsAll = (t: Pick<TitleView, 'everybody'>) => (t.everybody ?? 0) > 0;
/** The groups of that page. An empty one has no heading. */
export const groupsOf = (e: Everybody): [head: string, people: Credit[]][] => ([['Cast', e.cast], ['Crew', e.crew]] as [string, Credit[]][]).filter(([, l]) => l.length > 0);
