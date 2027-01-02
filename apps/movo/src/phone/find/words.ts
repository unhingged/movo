/* Words about titles, after web/src/slices/catalogue/words.ts and pieces.tsx: the same title is the same sentence everywhere. Change both. */
import type { AgeRating, Score, ScoreFrom, Standing, TitleCard, TitleKind, TitleView } from '@/api/types';
import { list, many } from '@/look/text';
import { say, type Said } from '@/look/say';
import { named } from './countries';

/** "1 to 4", "1 and 3" */
export const span = (n: number[]) => (n.length > 2 && n.every((x, i) => !i || x === n[i - 1]! + 1) ? `${n[0]} to ${n.at(-1)}` : list(n.map(String)));
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "season 1", "seasons 1 to 4" */
export const seasons = (n: number[]) => `season${n.length > 1 ? 's' : ''} ${span(n)}`;
export const res = (p: number | null | undefined) => (p === 2160 ? '4K' : p ? `${p}p` : '');
export const length = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`);
/** When a film came out and how long it runs: "2019, 2 h 13 min". An older movo doesn't say how long. */
export const dated = (t: Pick<TitleCard, 'year' | 'minutes'>) => [t.year && String(t.year), t.minutes && length(t.minutes)].filter(Boolean).join(', ');
/** Something of it can be watched now. Of a series that is only partly here, movo counts the seasons that are whole. With a few episodes of one season it has none of those, and is here all the same. */
export const here = (t: TitleCard) => t.standing.seasonsHere > 0 || t.standing.kind === 'here' || t.standing.kind === 'part';
export const kindOf = (kind: TitleKind) => (kind === 'series' ? 'Series' : 'Movie');

// ---------- Days ----------

const DAY = 86_400_000;
const today = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
const show = (day: string, o: Intl.DateTimeFormatOptions) => new Date(day).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
/** "4 March", with the year when it is another one. A day from the server has no hour, so no time zone may move it. */
export const date = (day: string) => show(day, { day: 'numeric', month: 'long', ...(day.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: 'numeric' }) });
/** "today", "tomorrow", "on Friday", "on 4 March" */
export function when(day: string) {
  const n = Math.round((Date.parse(day) - today()) / DAY);
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n < 7 ? `on ${show(day, { weekday: 'long' })}` : `on ${date(day)}`;
}
/** "In cinemas 14 January" in the row Coming soon, where all are films for the cinema, and "Out 14 January" anywhere else: that one may go straight to a service. */
export const comes = (day: string, cinema?: boolean) => `${cinema ? 'In cinemas' : 'Out'} ${show(day, { day: 'numeric', month: 'long', ...(Date.parse(day) - Date.now() > 300 * DAY && { year: 'numeric' }) })}`;

/** A day that is over, in this person's own time: "today", "yesterday", "on Friday", "on 4 March". */
export function ago(at: string, now = new Date()) {
  const d = new Date(at), n = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / DAY);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `on ${d.toLocaleDateString('en-GB', n < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })}`;
}

// ---------- Where a title stands ----------

export function where(s: Standing): Said {
  if (s.kind === 'onTheWay' && s.state) return say({ ...s, state: s.state });
  if (s.kind === 'part' && s.seasonsMissing && s.seasonsHere) return { tone: 'ready', icon: 'play', text: `${many(s.seasonsHere, 'season')} here` };
  if (s.kind !== 'none') return { tone: 'ready', icon: 'play', text: 'In the library' };
  return { tone: 'off', icon: 'plus', text: 'Not here yet' };
}
/** Under a cover there is only room for a word: "Here". */
export function short(s: Standing): Said { const w = where(s); return w.text === 'In the library' ? { ...w, text: 'Here' } : w; }
/** Under a cover, where a tablet has room for all of it. */
export const stands = (s: Standing, whole: boolean): Said | null => way(s) ?? (s.kind === 'none' || s.kind === 'onTheWay' ? null : whole ? where(s) : short(s));
/** The same in whole words, for a line of its own: "Downloading, 41%". Null: nothing is on its way. */
export const coming = (s: Standing): Said | null => (s.kind === 'onTheWay' && s.state ? say({ ...s, state: s.state }) : null);
/** In one or two words, for under a cover: "41%", "Asked". */
export function way(s: Standing): Said | null {
  if (s.kind !== 'onTheWay' || !s.state) return null;
  const all = say({ ...s, state: s.state });
  return { ...all, text: s.stuck ? 'Delayed' : s.state === 'downloading' ? `${Math.round(s.percent)}%` : s.state === 'asked' ? 'Asked' : 'On its way' };
}

// ---------- Facts ----------

/** "2021", "Since 2016", "2016 to 2018" */
export function years(t: TitleView) {
  if (t.kind === 'movie' || !t.year) return t.year && String(t.year);
  return t.running ? `Since ${t.year}` : !t.lastYear || t.lastYear === t.year ? String(t.year) : `${t.year} to ${t.lastYear}`;
}
/** The name of a country. inside: as it stands after "in". */
export function country(code: string, inside = true) {
  const name = named(code);
  return inside && /^(United|Netherlands|Philippines|Czech Republic|Bahamas|Maldives|Dominican Rep|Central Afr|Cayman)/.test(name) ? `the ${name}` : name;
}
/* What is printed on a film: a number in most countries, letters in some. A number is an age, and letters like "PG-13" stay what they are */
const ALL = /^(0\+?|G|U|KN|AL|TP|TV-G|TV-Y|L|T|S|A|ALL|Btl)$/i;
const from = (a: AgeRating) => (ALL.test(a.label) ? 0 : Number(/^(?:M\/|K-?)?(\d{1,2})\+?$/.exec(a.label)?.[1] ?? Number.NaN));
/** "16+", "All ages", "PG-13", and what is read out when that isn't a word. */
export const age = (a: AgeRating): [text: string, aloud?: string] => { const n = from(a); return n ? [`${n}+`, `From ${n} years`] : n === 0 ? ['All ages'] : [a.label]; };
/** "From 16, in Hungary" */
export const ageIn = (a: AgeRating) => { const n = from(a); return `${n ? `From ${n}` : n === 0 ? 'For everybody' : a.label}, in ${country(a.country)}`; };

const NAME: Record<ScoreFrom, string> = { imdb: 'IMDb', rottenTomatoes: 'Rotten Tomatoes', metacritic: 'Metacritic', tmdb: 'TMDB' };
const votes = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M votes` : n >= 1000 ? `${Math.round(n / 1000)}K votes` : many(n, 'vote'));
/** A number is never made into another one, so "8.7 of 10", "73% of critics" and "74 of 100" stay what they are. */
export function score(s: Score) {
  const name = NAME[s.from], [value, of] = s.from === 'rottenTomatoes' ? [`${s.value}%`, 'of critics'] : [s.outOf === 10 ? s.value.toFixed(1) : String(s.value), `of ${s.outOf}`], by = s.from === 'imdb' && s.votes ? votes(s.votes) : '';
  return { name, value: value!, of: of!, by, aloud: `${name}: ${value} ${of}${by && `, ${by}`}` };
}

/** The last six searches, the newest first. A long one would fill the device's safe, which takes two kilobytes. */
export const added = (before: string[], text: string) => { const q = text.trim().slice(0, 80); return q ? [q, ...before.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6) : before; };
