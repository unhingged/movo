/* What stands where on the page of a title, as words only. No React in here. */
import type { Credit, EpisodeView, PlayTitle, TitleView } from '@/api/types';
import { clipsOf, isTrailer, type Clip } from '@/phone/find/extras';
import { meanOf, signsOf, soundSign, WORDS, type SmallSign } from '@/phone/find/signs';

/** Sentences one after the other, for a screen reader: each ends once. */
export const aloud = (all: (string | false | null | undefined)[]) => all.filter((x): x is string => !!x).map((x) => (/[.!?…]$/.test(x) ? x : `${x}.`)).join(' ');

/** In the picture of an episode: how long it is, or how much of it is left. how: what `cardOf` says about it, can: it can be watched. */
export const longOf = (e: Pick<EpisodeView, 'minutes'>, x: { can: boolean; how: string }) => (x.can ? x.how : e.minutes ? `${e.minutes} min` : '');
/** Under its words: the day it came out, or when it comes. */
export const dayOf = (e: Pick<EpisodeView, 'mark' | 'airs'>, x: { how: string }, date: (day: string) => string) => (e.mark === 'soon' ? x.how : e.airs ? date(e.airs) : '');

/** What holding OK on a season does, in the words of its menu. */
export const holdSays = (x: { done: boolean; label: string }) => (x.done ? `${x.label}. Hold OK to change that` : `Hold OK to ${x.label[0]!.toLowerCase()}${x.label.slice(1)}`);
/** The line in that menu says what OK does now, in the words an episode has for it. */
export const turnSays = (x: { done: boolean; label: string }) => (x.done ? `I haven't watched ${x.label[0]!.toLowerCase()}${x.label.slice(1).replace(/ (is|are) watched$/, '')}` : x.label);

type Fact = [name: string, value: string];
const COLUMNS: [head: string, of: string[]][] = [['Information', []], ["Where it's from", ['Made by', 'First shown on', 'Country', 'Original language', 'Original title']], ['Elsewhere', ['Awards', 'At IMDb', 'Streaming on', 'More scores']]];
/** Information in three columns. What none of them names stands in the first one, so nothing gets lost. A column without anything isn't there. */
export const columnsOf = (all: Fact[]): [head: string, facts: Fact[]][] => COLUMNS.map(([head, of], i): [string, Fact[]] => [head, all.filter(([k]) => (i ? of.includes(k) : !COLUMNS.some(([, x]) => x.includes(k))))]).filter(([, x]) => x.length > 0);

// ---------- Trailers and extras ----------

/** A series has two rows on a TV, the trailers first. A movie has one for both, so what comes next stands where it stands in the Apple TV app. Their pictures and their order are those of the phone. */
export function clipRows(t: TitleView): { trailers: { head: string; clips: Clip[] } | null; extras: { head: string; clips: Clip[] } | null } {
  const all = clipsOf(t)?.clips ?? [], row = (clips: Clip[], one: string) => (clips.length ? { head: clips.length > 1 ? `${one}s` : one, clips } : null);
  const trailers = all.filter((c) => isTrailer(c.video)), extras = all.filter((c) => !isTrailer(c.video));
  if (t.kind === 'movie' && trailers.length && extras.length) return { trailers: { head: 'Trailers and extras', clips: all }, extras: null };
  return { trailers: row(trailers, 'Trailer'), extras: row(extras, 'Extra') };
}

// ---------- All sounds and subtitles, and what the signs mean ----------

/** What the file has, one by one. A server up to 0.4.0 only names the languages. */
export type Tracked = Pick<PlayTitle, 'sound' | 'subtitles' | 'next' | 'tracks'>;
const NOT = 'Language not named', SPEAKERS: Record<number, string> = { 1: 'mono', 2: 'stereo', 6: '5.1', 7: '6.1', 8: '7.1' };
/** Each language once, in the order of the file, with what there is of it in brackets. */
function grouped<X extends { language: string | null }>(all: X[], what: (x: X[]) => string[]) {
  const by = new Map<string, X[]>();
  for (const x of all) by.set(x.language ?? NOT, [...(by.get(x.language ?? NOT) ?? []), x]);
  return [...by].map(([name, l]) => { const more = [...new Set(what(l))]; return more.length ? `${name} (${more.join(', ')})` : name; }).join(', ');
}
/** "English (Dolby Atmos, 5.1, AD), Hungarian (stereo)" and "English (also SDH), Hungarian". */
export function languagesOf(p: Tracked | undefined): Fact[] {
  if (!p) return [];
  const k = p.tracks, sound = k ? grouped(k.sounds, (l) => [...l.filter((x) => !x.describes && !x.comment).map((x) => (x.atmos ? 'Dolby Atmos' : SPEAKERS[x.channels] ?? (x.channels ? `${x.channels} channels` : ''))), l.some((x) => x.describes) && 'AD', l.some((x) => x.comment) && 'commentary'].filter((x): x is string => !!x)) : p.sound.join(', ');
  const words = k ? grouped(k.subtitles, (l) => (l.every((x) => x.forced) ? ['only foreign words'] : l.some((x) => x.sounds) ? [l.some((x) => !x.sounds && !x.forced) ? 'also SDH' : 'SDH'] : [])) || 'None' : p.subtitles.join(', ');
  const all = ([['Sound', sound], ['Subtitles', words]] as Fact[]).filter(([, v]) => v && !(v === 'None' && !sound));
  // What one episode has, another one may not have
  return all.length && p.next ? [...all, ['Read from', `Season ${p.next.season}, episode ${p.next.episode}. Others can be different.`]] : all;
}
/** One line for each sign at the top of the page, and for each one in the list of languages. */
export function meansHere(t: TitleView, languages: Fact[]): { sign: SmallSign; text: string }[] {
  const top = signsOf(t), said = languages.map(([, v]) => v).join(' '), here = (x: string) => top.some((s) => s.text === x), says = (x: string) => new RegExp(`\\b${x}\\b`).test(said), atmos = soundSign(null, true)!;
  return [...top.filter((s) => s.of !== 'words'), ...(!here(atmos.text) && says(atmos.text) ? [atmos] : []), ...WORDS.filter((s) => here(s.text) || (s.text !== 'CC' && says(s.text)))].flatMap((sign) => { const text = meanOf(sign); return text ? [{ sign, text }] : []; });
}

// ---------- What movo answered ----------

/** Whether an answer came, also when it was a no. Somebody else who asks the same later sets a failed one back to waiting, so that isn't looked at: what came on the screen after it would go away, come back, and ask each time. */
export const answered = (q: { data: unknown; errorUpdateCount: number }) => q.data !== undefined || q.errorUpdateCount > 0;

// ---------- People ----------

/** On a TV the row begins with who plays in it, as Apple has it, and who made it comes after them. most: so many have room. Whoever made it is among them, even when many play in it. */
export function playFirst(all: Credit[], cast: Pick<Credit, 'id'>[], most: number): Credit[] {
  const at = new Map(cast.map((p, i) => [p.id, i])), play = all.filter((p) => at.has(p.id)).sort((a, b) => at.get(a.id)! - at.get(b.id)!), made = all.filter((p) => !at.has(p.id)).slice(0, most);
  return [...play.slice(0, Math.max(0, most - made.length)), ...made];
}
