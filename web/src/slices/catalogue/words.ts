import type { AgeRating, TitleView } from '../../api/types';

/** "2021", "Since 2016", "2016 to 2018" */
export function years(t: TitleView) {
  if (t.kind === 'movie' || !t.year) return t.year && String(t.year);
  return t.running ? `Since ${t.year}` : !t.lastYear || t.lastYear === t.year ? String(t.year) : `${t.year} to ${t.lastYear}`;
}

/** The name of a country as it stands after "in". */
export const country = (code: string) => {
  const name = new Intl.DisplayNames('en', { type: 'region' }).of(code) ?? code;
  return /^(United|Netherlands|Philippines|Czech Republic)/.test(name) ? `the ${name}` : name;
};

/* What is printed on a film: a number in most countries, letters in some. A number is an age, and letters like "PG-13" stay what they are */
const ALL = /^(0\+?|G|U|KN|AL|TP|TV-G|TV-Y|L|T|S|A|ALL|Btl)$/i;
const from = (a: AgeRating) => (ALL.test(a.label) ? 0 : Number(/^(?:M\/|K-?)?(\d{1,2})\+?$/.exec(a.label)?.[1] ?? Number.NaN));
/** "16+", "All ages", "PG-13", and what is read out when that isn't a word. */
export const age = (a: AgeRating): [text: string, aloud?: string] => { const n = from(a); return n ? [`${n}+`, `From ${n} years`] : n === 0 ? ['All ages'] : [a.label]; };
/** "From 16, in Hungary" */
export const ageIn = (a: AgeRating) => { const n = from(a); return `${n ? `From ${n}` : n === 0 ? 'For everybody' : a.label}, in ${country(a.country)}`; };
