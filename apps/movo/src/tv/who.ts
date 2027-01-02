/* A prize, and who is in it, as the TV says them at the top of a title. Words only, nothing is drawn here. */
import type { TitleCard, TitleView } from '@/api/types';
import { list } from '@/look/text';

/** Only a prize with a name is worth a sign: "Won 4 Oscars", "Nominated for 7 Oscars". "3 wins and 5 nominations" says too little there, and stands further down with everything else. */
export function prizeOf(awards: string | null | undefined): string | null {
  const first = awards?.split('. ')[0]!.replace(/\.$/, '');
  return first && /^(Won|Nominated for) (\d+|an?|one) (?!wins?\b|nominations?\b)\p{L}/u.test(first) ? first : null;
}

/** So many letters have room in two lines. A name that would be cut off is left out, unless it is the only one. */
const ROOM = 58;
function names(all: { name: string }[], most: number): string {
  let n = Math.min(most, all.length), said = '';
  do said = list(all.slice(0, n).map((p) => p.name)); while (said.length > ROOM && --n > 0);
  return said;
}
/** Who is in it, and of a movie also who directed it. Two lines at the right, as on an Apple TV. A movie that movo knows nobody of has none. */
export function folkOf(t: Pick<TitleView, 'kind' | 'cast' | 'by'>): { head: string; names: string }[] {
  return [{ head: 'With', names: names(t.cast, 3) }, { head: 'Directed by', names: t.kind === 'movie' ? names(t.by, 2) : '' }].filter((x) => x.names);
}

/** Why a title stands in the row with the large pictures: a prize, or some news about it, or how good others say it is. One of them, and nothing when movo knows none. An older movo only knows the last one. */
export function reasonOf(t: Pick<TitleCard, 'rating' | 'news'> & { awards?: string | null }): { text: string; aloud: string; star?: boolean } | null {
  const said = prizeOf(t.awards) ?? t.news;
  if (said) return { text: said.replace(/\.$/, ''), aloud: said };
  return t.rating ? { text: t.rating.toFixed(1), aloud: `${t.rating.toFixed(1)} out of 10`, star: true } : null;
}
