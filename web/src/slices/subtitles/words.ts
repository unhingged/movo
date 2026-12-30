import type { SubtitleLanguage, SubtitlePiece, SubtitlesView, TitleKind, TitleLanguage, TitleSubtitles } from '../../api/types';
import { ago, list, many, type IconName, type Tone } from '../../kit';

export const SERVICE = 'OpenSubtitles';
/** The part of the address that opens the guide once more, for somebody who has to sign in again. */
export const AGAIN = 'sign-in';
export const film = (kind: TitleKind) => (kind === 'series' ? 'episode' : 'film');
export const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const waits = (n: number) => (n === 1 ? 'waits' : 'wait');

// ---------- Time ----------

const midnight = (d: Date) => new Date(d).setHours(0, 0, 0, 0), away = (d: Date) => Math.round((midnight(d) - midnight(new Date())) / 86_400_000);
export const clock = (at: string) => new Date(at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
/** "today", "tomorrow", "on Wednesday", "on 3 January" */
export function day(at: string | null): string {
  if (!at) return 'soon';
  const d = new Date(at), n = away(d);
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `on ${d.toLocaleDateString('en-GB', n < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`;
}
/** The service says itself when its day starts anew, so there is a time and never "midnight". */
export const goesOn = (at: string | null, alone = false) => (at ? `movo goes on ${alone ? 'by itself ' : ''}${day(at)} at ${clock(at)}` : 'movo goes on by itself soon');
/** "18:20", "yesterday, 18:20", "24 December, 18:20" */
export function since(at: string): string {
  const d = new Date(at), n = away(d);
  return n >= 0 ? clock(at) : `${n === -1 ? 'yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, ${clock(at)}`;
}
/** "tonight", "tomorrow", "on Wednesday" */
function soonAt(at: string | null): string {
  if (!at) return 'soon';
  const d = new Date(at), n = away(d);
  return n <= 0 ? (d.getHours() >= 18 ? 'tonight' : 'today') : n === 1 && d.getHours() < 6 ? 'tonight' : day(at);
}
/** Where somebody is in a film: "0:12:04", or "12:04" in an episode. */
export function moment(seconds: number, kind: TitleKind): string {
  const s = Math.floor(seconds), h = Math.floor(s / 3600), two = (n: number) => String(n).padStart(2, '0'), rest = `${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  return kind === 'movie' || h ? `${h}:${rest}` : rest;
}

// ---------- Languages ----------

/* Ten that many people read, and what this browser speaks. The rest comes with More languages */
const FEW = ['hu', 'en', 'de', 'fr', 'es', 'it', 'ro', 'sk', 'ko', 'ja'];
const known = (c: string) => FEW.includes(c) || navigator.languages.some((l) => l.split('-')[0] === c), rank = (c: string) => (FEW.includes(c) ? FEW.indexOf(c) : 99);
export const inOrder = (all: SubtitleLanguage[]) => [...all].sort((a, b) => rank(a.code) - rank(b.code) || a.name.localeCompare(b.name));
export const few = (all: SubtitleLanguage[], chosen: string[]) => inOrder(all).filter((l) => known(l.code) || chosen.includes(l.code));
export const names = (of: SubtitleLanguage[]) => list(of.map((l) => l.name));

// ---------- One sentence for every state ----------

/** Who looks, and what movo can do right now. */
export interface Seen { view: SubtitlesView; kind: TitleKind; admin: boolean; viewer: boolean }
export interface Said { tone: Tone; icon: IconName; word: string; sub: string }

export const got = (p?: SubtitlePiece) => !!p && (p.state === 'inside' || p.state === 'here' || p.state === 'wrong');
export const fine = (p?: SubtitlePiece) => got(p) && p!.state !== 'wrong';
/** Missing, and somebody would want it. */
export const gone = (p?: SubtitlePiece) => !!p && !got(p) && p.state !== 'notNeeded';
export const WAY = { service: 'movo found them', film: 'They came with the film', hand: 'Chosen by hand', file: 'Put in from a file', copy: 'movo made a corrected copy' } as const;
export const seconds = (n: number) => `${Math.abs(n).toFixed(1)} seconds`;

export function fits(p: SubtitlePiece, kind: TitleKind): string {
  if (p.state === 'inside') return 'Yes. They are part of the video file';
  if (p.state === 'wrong') return 'No. The words come too early or too late';
  if (p.movedBy !== null) return `${p.fit === 'likely' ? 'They were moved' : 'Yes. movo moved them'} by ${seconds(p.movedBy)}`;
  if (p.fit === 'likely') return `Probably. They were made for another copy of this ${film(kind)}`;
  return p.from === 'film' ? 'Yes. They came with this copy' : p.from === 'file' ? 'Yes. movo checked the file' : p.from === 'copy' ? 'Yes. movo put them right' : 'Yes. They were made for exactly this copy';
}

export function state(p: SubtitlePiece, name: string, { view: v, kind, admin, viewer }: Seen): Said {
  const of = film(kind);
  switch (p.state) {
    case 'inside': return { tone: 'ready', icon: 'check', word: 'Here', sub: `Inside the ${of}, so they fit` };
    case 'here': return { tone: 'ready', icon: 'check', word: 'Here', sub: p.movedBy !== null ? (p.fit === 'sure' ? 'movo moved them, and now they fit' : `Moved by ${seconds(p.movedBy)}`) : p.fit === 'likely' && p.from === 'service' ? 'They probably fit. movo looks for better ones' : p.from === 'service' ? 'Made for exactly this copy' : p.from ? WAY[p.from] : `Next to the ${of}` };
    case 'wrong': return { tone: 'need', icon: 'warn', word: 'Out of step', sub: p.mine ? `You said so.${admin ? '' : ` ${v.boss} knows`}` : `${p.saidBy?.name ?? 'Somebody'} says so. movo couldn't fix it alone` };
    case 'looking': return { tone: 'run', icon: 'search', word: 'Looking', sub: { asking: `Asking ${SERVICE}`, comparing: 'Comparing them with this copy', saving: `Putting them next to the ${of}` }[p.step ?? 'asking'] };
    case 'notNeeded': return { tone: 'off', icon: 'minus', word: 'Not needed', sub: `The ${of} speaks ${name}` };
    case 'notSaved': return { tone: 'need', icon: 'folder', word: 'Not saved', sub: admin ? "Found, but movo can't write in the folder" : `Found, but not saved yet. ${v.boss} knows` };
    case 'noneYet': return { tone: 'off', icon: 'clock', word: 'None yet', sub: `Nobody has made good ones. movo looks again ${day(p.nextAt)}` };
    case 'older': return { tone: 'off', icon: 'minus', word: 'Not here', sub: viewer ? "movo hasn't looked for them" : 'movo looks when you ask' };
    case 'off': return { tone: 'off', icon: 'minus', word: 'Not here', sub: admin ? 'movo has nowhere to look yet' : "movo doesn't look for subtitles here" };
    case 'usedUp': return { tone: 'off', icon: 'clock', word: !v.goesOnAt || day(v.goesOnAt) !== 'today' ? 'Tomorrow' : 'Later today', sub: `${usedUp(v)}. ${goesOn(v.goesOnAt)}` };
    case 'away': return { tone: 'off', icon: 'clock', word: 'Waiting', sub: `${SERVICE} doesn't answer. movo tries again by itself` };
    case 'refused': return { tone: 'need', icon: 'warn', word: 'Missing', sub: admin ? `${SERVICE} doesn't let movo in` : `${v.boss} has to sign in to ${SERVICE} again` };
    case 'waiting': return { tone: 'off', icon: 'clock', word: cap(soonAt(p.nextAt)).replace(/^On /, ''), sub: `movo looks for them ${soonAt(p.nextAt)}` };
  }
}
/** The server says the same, and shows a key this way too. */
export const isKey = (key: string) => /^[!-~]{1,200}$/.test(key);
export const masked = (key: string) => `••••••••${key.length < 12 ? '' : key.slice(-4)}`;
export const usedUp = (v: { most: number | null }) => (v.most ? `Today's ${v.most} are used up` : "Today's are used up");

/** What movo does about one that is missing, in half a sentence. */
function soon(p: SubtitlePiece, s: Seen): string {
  const { view: v, admin } = s;
  switch (p.state) {
    case 'notSaved': return admin ? "Found, but movo can't save them" : `Found, but not saved. ${v.boss} knows`;
    case 'off': return 'movo can find them for you';
    case 'refused': return admin ? `${SERVICE} doesn't let movo in` : `${v.boss} knows, and has to sign in again`;
    case 'away': return `${SERVICE} doesn't answer. movo keeps trying`;
    case 'noneYet': return `movo looks again ${day(p.nextAt)}`;
    case 'usedUp': return goesOn(v.goesOnAt);
    case 'waiting': return `movo looks for them ${soonAt(p.nextAt)}`;
    default: return state(p, '', s).sub;
  }
}

// ---------- The line right under "Ready to watch" ----------

export type Leads = { on: 'all' } | { on: 'one' | 'eps'; lang: string };
export interface Line { tone: 'run' | 'need' | 'off' | 'fine'; icon: IconName; head: string; sub?: string; to: Leads }

const runs = (n: number[]) => (n.length > 2 && n.every((x, i) => !i || x === n[i - 1]! + 1) ? `${n[0]} to ${n.at(-1)}` : list(n.map(String)));
function which(of: SubtitlePiece[]) {
  const all = [...new Set(of.map((p) => p.season))];
  return all.length === 1 ? `Episode${of.length > 1 ? 's' : ''} ${runs(of.map((p) => p.episode!))} of season ${all[0]}` : `In seasons ${list(all.map(String))}`;
}

/** Answers for whoever is looking: the languages they read. Quiet when all is well, and the colour of trouble only for people who can do something. */
export function line(t: TitleSubtitles, s: Seen): Line {
  const ser = t.kind === 'series', any = t.languages.filter((l) => l.pieces.some(got)), mine = t.languages.filter((l) => l.mine && !l.pieces.every((p) => p.state === 'notNeeded'));
  const to = (l: TitleLanguage): Leads => ({ on: ser ? 'eps' : 'one', lang: l.language.code }), has = (l: TitleLanguage, is: string) => l.pieces.filter((p) => p.state === is);
  const busy = mine.find((l) => has(l, 'looking').length), bad = mine.find((l) => has(l, 'wrong').length), lost = mine.find((l) => l.pieces.some(gone) && (s.view.service !== 'off' || s.admin)), fine = mine.filter((l) => !l.pieces.some(gone) && !has(l, 'wrong').length);
  if (busy) { const n = has(busy, 'looking'); return { tone: 'run', icon: 'search', head: `Looking for ${busy.language.name} subtitles`, sub: ser ? `${many(n.length, 'episode')} to go` : state(n[0]!, busy.language.name, s).sub, to: to(busy) }; }
  if (bad) { const n = has(bad, 'wrong'); return { tone: 'need', icon: 'warn', head: ser ? `${many(n.length, 'episode')} out of step in ${bad.language.name}` : `${bad.language.name} subtitles are out of step`, sub: state(n[0]!, bad.language.name, s).sub, to: to(bad) }; }
  if (lost) {
    const no = lost.pieces.filter(gone), p = no[0]!, some = ser && no.length < lost.pieces.length, hot = s.admin && (p.state === 'notSaved' || p.state === 'refused');
    return { tone: hot ? 'need' : 'off', icon: hot ? 'warn' : 'captions', head: some ? `${many(no.length, 'episode')} without ${lost.language.name} subtitles` : `No ${lost.language.name} subtitles yet`, sub: `${some ? `${which(no)}. ` : fine.length && p.state !== 'notSaved' ? `There are ${names(fine.map((l) => l.language))} ones. ` : ''}${soon(p, s)}`, to: to(lost) };
  }
  const l = fine.length ? fine : any;
  return { tone: 'fine', icon: 'captions', head: l.length ? `${names(l.map((x) => x.language))} subtitles` : mine.length ? 'No subtitles' : 'No subtitles needed', to: { on: 'all' } };
}
export const when = (at: string) => lower(ago(at));
