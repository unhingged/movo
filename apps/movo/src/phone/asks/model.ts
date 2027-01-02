/* A copy of web/src/slices/asks/model.ts: the same file is the same question everywhere. Change both. */
import type { AskView, CheckView, TitleCard, TitleKind, TitleRef } from '@/api/types';
import { gb, list, many, type IconName } from '@/look';

/* What movo asks, whether it is about files in the library or about a download: the same shape for both, so there is one page and one way to answer. After prototype/demo/sure.js. */

export interface One { id: string; name: string; year: number | null; kind: TitleKind; none: boolean; here: boolean }
export interface Fact { icon: IconName; tone?: 'ok' | 'odd'; text: string; path?: string; after?: string }
/** is: one good guess. which: several. what: none, or the good one was wrong. film, rule: which of these. add: it's clear what it is, and not whether it should go in. more: the rest of something. no: nothing in it can go into the library. */
export type Mode = 'is' | 'which' | 'what' | 'film' | 'rule' | 'add' | 'more' | 'no';

export interface Ask {
  id: string;
  mode: Mode;
  h: string;
  sub?: string;
  why: string;
  title?: One;
  titles: One[];
  /** The only one that runs as long as the file. */
  best?: string;
  clear: boolean;
  file: string;
  files: number;
  read: { name: string; year: number | null; season: number | null };
  facts: Fact[];
  /** One of the two. */
  f?: AskView;
  c?: CheckView;
}

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const last = (path: string) => path.split(/[/\\]/).at(-1)!;
export const hours = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
const kind = (k: TitleKind) => (k === 'series' ? 'Series' : 'Movie');
const quality = (n: number | null) => (n === 2160 ? '4K' : n ? `${n}p` : '');
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(3, Math.floor(b / 20));

export const card = (t: TitleCard): One => ({ id: t.id, name: t.name, year: t.year, kind: t.kind, none: !t.hasPoster, here: t.standing.kind === 'here' || t.standing.kind === 'part' });
const ref = (t: TitleRef): One => ({ id: t.id, name: t.name, year: t.year, kind: t.kind, none: !t.id, here: false });

export function ofFiles(f: AskView): Ask {
  const titles = f.guesses.map(card), n = f.files, title = f.was ? titles[0] : titles.find((t) => t.id === f.lead), series = f.kind === 'series', best = titles.find((t) => t.id === f.same);
  const mode = f.was ? 'what' : title ? 'is' : titles.length ? 'which' : 'what', same = new Set(titles.map((t) => fold(t.name))).size === 1, next = [...f.near, ...(f.nearMore ? [`${f.nearMore} more`] : [])];
  const facts: Fact[] = [];
  if (f.minutes && !f.was) {
    if (title && f.runs) facts.push(near(f.minutes, f.runs) ? { icon: 'check', tone: 'ok', text: `It runs ${hours(f.minutes)}, as long as the film` } : { icon: 'warn', tone: 'odd', text: `It runs ${hours(f.minutes)}. The film runs ${hours(f.runs)}` });
    else facts.push(best ? { icon: 'check', tone: 'ok', text: `It runs ${hours(f.minutes)}, as long as ${best.name}` } : { icon: 'clock', text: `It runs ${hours(f.minutes)}` });
  }
  if (mode === 'is' && f.year && f.year === title!.year) facts.push({ icon: 'check', tone: 'ok', text: `The year fits: ${f.year}` });
  facts.push({ icon: n > 1 ? 'list' : 'disk', text: [n > 1 && many(n, 'file'), gb(f.size), quality(f.resolution)].filter(Boolean).join(', ') }, { icon: 'folder', text: 'In ', path: f.folder, after: next.length && !f.was ? `, next to ${list(next)}` : '' });
  return {
    id: f.id, mode, title, titles, best: best?.id, clear: false, why: f.why, file: f.file, files: n, read: { name: f.read, year: f.year, season: f.season }, facts, f,
    h: f.was ? `What is it, if not ${title?.name ?? 'this one'}?` : mode === 'is' ? `Is this ${title!.name}?` : mode === 'which' ? `Which ${same ? titles[0]!.name : 'one'} is it?` : n > 1 ? 'What are these?' : 'What is this?',
    sub: mode !== 'is' ? undefined : [[kind(title!.kind), title!.year].filter(Boolean).join(', '), series ? f.season && `Season ${f.season}, ${many(n, 'file')}` : f.runs && hours(f.runs)].filter(Boolean).join('. '),
  };
}

const EMPTY = ['program', 'archive', 'broken', 'empty'], ADD = ['missing', 'extra', 'lang', 'always', 'rules'];

export function ofDownload(c: CheckView): Ask {
  const title = c.title.id ? ref(c.title) : undefined, name = c.title.name, films = filmsOf(c), rule = c.rules.length > 1, size = c.files.reduce((n, f) => n + f.size, 0);
  const mode: Mode = c.code === 'more' ? 'more' : EMPTY.includes(c.code) || (!c.canFile && title) ? 'no' : !title ? 'what' : films.length > 1 ? 'film' : rule ? 'rule' : ADD.includes(c.code) || (c.code === 'hand' && c.sure) ? 'add' : 'is', way = [c.howTitle, c.howText].filter(Boolean) as string[];
  const facts: Fact[] = c.clues.filter((x) => `${x.text}.` !== c.why && (x.ok || !rule)).map((x) => ({ icon: x.ok ? 'check' : 'warn', tone: x.ok ? 'ok' : 'odd', text: x.text }));
  if (size) facts.push({ icon: 'disk', text: [gb(size), c.tags.find((t) => t.on && /^(4k|\d{3,4}p)$/i.test(t.tag))?.name].filter(Boolean).join(', ') });
  if (c.goes && c.canFile && !rule) facts.push({ icon: 'folder', text: 'It goes to ', path: c.goes, after: way.length ? `. ${way[0]}${way[1] ? `: ${way[1][0]!.toLowerCase()}${way[1].slice(1)}` : ''}` : '' });
  return {
    id: c.id, mode, title, titles: title ? [title] : [], clear: c.sure && c.canFile && !rule && mode !== 'film' && mode !== 'more', why: c.why, file: c.release, files: 1, read: { name: c.asked.name || name, year: c.asked.year, season: null }, facts, c,
    h: mode === 'more' ? `Keep the rest of ${name} too?` : mode === 'no' ? `movo can't add ${name || 'this one'}` : mode === 'film' ? `Which film is ${name}?` : mode === 'rule' ? `Where does ${name} go?` : mode === 'add' ? `Add ${name} to the library?` : mode === 'what' ? 'What is this?' : `Is this ${name}?`,
    sub: [c.title.kind === 'series' ? c.what : [kind(c.title.kind), c.title.year].filter(Boolean).join(', '), c.byHand ? `Added in ${c.app ?? 'the download app'}` : c.by.length > 0 && `For ${list(c.by.map((p) => p.name))}`].filter(Boolean).join('. '),
  };
}

export const filmsOf = (c: CheckView) => (c.code === 'two' && c.title.kind === 'movie' ? c.files.filter((f) => f.kind === 'video') : []);

/** The name of a file, with the parts movo read in it: what the title is called, the year and the season. */
export function parts(file: string, read: Ask['read']): [text: string, read: boolean][] {
  const words = read.name.split(/[^\p{L}\p{N}]+/u).filter(Boolean), found: [from: number, to: number][] = [];
  const mark = (re: RegExp, after = 0) => { const m = [...file.matchAll(re)].filter((x) => x.index >= after).at(-1); if (m) found.push([m.index, m.index + m[0].length]); return m ? m.index + m[0].length : after; };
  let end = words.length ? mark(new RegExp(`(?<![\\p{L}\\p{N}])${words.join('[^\\p{L}\\p{N}/\\\\]+')}(?![\\p{L}\\p{N}])`, 'giu')) : 0;
  if (read.year) end = mark(new RegExp(`(?<!\\d)${read.year}(?![\\dp])`, 'g'), end);
  if (read.season !== null) mark(new RegExp(`\\b(?:s0?${read.season}(?:e\\d+)?|season ${read.season})\\b`, 'gi'), Math.min(end, file.length));
  const out: [string, boolean][] = []; let at = 0;
  for (const [a, b] of found.sort((x, y) => x[0] - y[0])) { if (a < at) continue; if (a > at) out.push([file.slice(at, a), false]); out.push([file.slice(a, b), true]); at = b; }
  if (at < file.length) out.push([file.slice(at), false]);
  return out;
}

export const which = (q: Ask) => ({ id: q.id, load: !!q.c });
