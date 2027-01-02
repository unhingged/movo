/* A copy of web/src/slices/catalogue/near.ts: how much what somebody typed is like a name. The server and the prototype have it too, so what is shown at once and what follows agree. Change all of them. */

/** From here on it's what somebody meant. From MAYBE on too, but only when nothing else fits. Below FAIR it has nothing to do with it. */
export const GOOD = 0.78, MAYBE = 0.68, FAIR = 0.62;

const SMALL = new Set(['the', 'a', 'an', 'and', 'of', 'az', 'egy', 'es', 'le', 'la', 'les', 'der', 'die', 'das', 'el', 'il', 'movie', 'film', 'series', 'sorozat']);
const PLAIN: Record<string, string> = {
  two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13', ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9',
  mister: 'mr', doctor: 'dr', saint: 'st',
};
const LETTERS: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', ł: 'l', ı: 'i', '&': ' and ', '+': ' and ' };

/** Small letters without accents or signs. */
export const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/['’‘`]|\p{Mn}/gu, '').replace(/[ßæœøđðłı&+]/g, (c) => LETTERS[c]!).replace(/[^\p{L}\p{Nd}]+/gu, ' ').trim();

const sound = (w: string) => w.replaceAll('ph', 'f').replaceAll('ck', 'k').replaceAll('y', 'i').replaceAll('w', 'v').replace(/(\D)\1/g, '$1');
const digits = (w: string) => w.replace(/\D/g, '');

/** A name taken apart once, because hundreds are compared with every letter. */
export interface Name { text: string; all: string[]; main: string[]; sounds: string[]; joined: string }

export function name(text: string): Name {
  const words = fold(text).split(' ').filter(Boolean), some = words.filter((w) => !SMALL.has(w)), main = (some.length ? some : words).map((w) => PLAIN[w] ?? w);
  return { text, all: words.map((w) => PLAIN[w] ?? w), main, sounds: main.map(sound), joined: main.join('') };
}

const slips = (w: string) => (w.length < 4 ? 0 : w.length < 8 ? 1 : w.length < 13 ? 2 : 3);

/** How many letters are wrong, missing, too many or swapped. -1 when that is more than this. */
function far(p: string, q: string, most: number) {
  if (Math.abs(p.length - q.length) > most) return -1;
  let old: number[] = [], row = Array.from({ length: q.length + 1 }, (_, j) => j);
  for (let i = 1; i <= p.length; i++) {
    const next = [i];
    for (let j = 1; j <= q.length; j++) {
      next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (p[i - 1] === q[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && p[i - 1] === q[j - 2] && p[i - 2] === q[j - 1]) next[j] = Math.min(next[j]!, old[j - 2]! + 1);
    }
    if (Math.min(...next) > most) return -1;
    [old, row] = [row, next];
  }
  return row[q.length]! <= most ? row[q.length]! : -1;
}

function one(p: string, heardP: string, q: string, heardQ: string) {
  if (p === q) return 1;
  if (q.startsWith(p)) return 0.9 + (0.09 * p.length) / q.length;
  if (p.length < 4 || q.length < 3 || /\d/.test(p + q)) return 0;
  if (heardP === heardQ) return 0.93;
  const most = slips(p), other = p[0] === q[0] ? 0 : 0.06, d = far(heardP, heardQ, most);
  if (d > 0) return 1 - (1.2 * d) / Math.max(p.length, q.length) - other;
  const e = heardP.length > 4 && heardQ.length > heardP.length ? far(heardP, heardQ.slice(0, heardP.length), most) : -1;
  return e > 0 ? 0.88 - (1.2 * e) / p.length - other : 0;
}

/** Slip: it only fits because movo looked past a mistake. */
export function like(typed: Name, to: Name): [like: number, slip: boolean] {
  if (!typed.all.length || !to.all.length) return [0, false];
  if (typed.all.join(' ') === to.all.join(' ')) return [1, false];
  const p = typed.joined, q = to.joined;
  if (p === q) return [0.98, false];
  const used = new Set<number>();
  let all = 0, got = 0, covered = 0, last = -1, turned = 0, slip = false;
  typed.main.forEach((w, i) => {
    let best = 0, at = -1;
    to.main.forEach((x, j) => { const s = used.has(j) ? 0 : one(w, typed.sounds[i]!, x, to.sounds[j]!); if (s > best) [best, at] = [s, j]; });
    if (at < 0 || !to.main[at]!.startsWith(w)) slip = true;
    const much = /\d/.test(w) ? Math.max(4, w.length) : w.length * (at < 0 && w.length < 4 ? 0.4 : 1);
    all += much;
    got += best * much;
    if (at < 0) return;
    used.add(at);
    covered += to.main[at]!.length;
    if (at < last) turned = 1;
    last = at;
  });
  const by = (got / all) * (0.72 + (0.26 * covered) / q.length) - 0.02 * turned;
  if (p.length < 4 || (to.main.length === 1 && typed.main.length === 1)) return [by, slip];
  const d = digits(p) === digits(q) ? far(p, q, slips(p)) : -1, whole = q.startsWith(p) ? 0.8 + (0.15 * p.length) / q.length : d > 0 ? 0.97 - (1.1 * d) / Math.max(p.length, q.length) : 0;
  return whole > by ? [whole, !q.startsWith(p)] : [by, slip];
}

// ---------- What was typed ----------

export interface Typed { text: string; words: Name; whole: Name; year?: number; season?: number; link: boolean }

/** "dune 2021", "severance s2". Links and numbers only the server can look up. */
export function read(typed: string, now = new Date().getFullYear()): Typed {
  const text = typed.trim().split(/\s+/).join(' '), whole = name(text);
  if (/\btt\d{7,9}\b/i.test(text) || /(?:themoviedb\.org\/|^)(movie|tv|tmdb)[/:] ?\d{1,8}\b/i.test(text) || /^\d{3,8}$/.test(text)) return { text, words: whole, whole, link: true };
  let words = text, year: number | undefined, season: number | undefined;
  const s = words.match(/\bs(\d{1,2})(?: ?e\d{1,3})?$|\bseason (\d{1,2})$|(?<!\d)(\d{1,2})\. ?évad$|(?<!\p{L})évad (\d{1,2})$/iu);
  if (s?.index) { words = words.slice(0, s.index).trim(); season = Number(s.slice(1).find(Boolean)); }
  const y = [...words.matchAll(/\(?\b((?:18[7-9]|19\d|20[0-4])\d)\b\)?/g)].filter((m) => Number(m[1]) <= now + 2).at(-1), rest = y && (words.slice(0, y.index) + words.slice(y.index + y[0].length)).replace(/^[ ,]+|[ ,]+$/g, '');
  if (y && rest) { words = rest; year = Number(y[1]); }
  return { text, words: name(words), whole, year, season, link: false };
}

/** How well the best of these names fits, and which one that is. */
export function fits(typed: Typed, names: Name[], when: number | null | undefined) {
  let best = { like: 0, name: '', slip: false };
  for (const n of names) {
    let [by, slip] = like(typed.words, n);
    if (typed.year) {
      const off = when == null ? 9 : Math.abs(when - typed.year);
      by *= when == null ? 0.9 : off === 0 ? 1 : off === 1 ? 0.97 : 0.8;
      const [all, also] = like(typed.whole, n);
      if (all > by) [by, slip] = [all, also];
    }
    if (by > best.like) best = { like: by, name: n.text, slip };
  }
  return best;
}
