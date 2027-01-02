/* A copy of web/src/slices/requests/words.ts: the same request is the same sentence everywhere. Change both. */
import type { AsksLeft, EpisodeRef, Forecast, OfferView, ReleaseFacts, RequestView, TitleKind, WrongKind } from '@/api/types';
import { gb, list, many } from '@/look/text';

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "2", "1 and 2", "1 to 4", "1, 3 and 5" */
export function span(of: number[]): string {
  const n = [...of].sort((a, b) => a - b);
  return n.length > 2 && n.at(-1)! - n[0]! === n.length - 1 ? `${n[0]} to ${n.at(-1)}` : list(n.map(String));
}
export const season = (n: number) => (n ? `season ${n}` : 'the specials');
const seasons = (n: number[]) => (n.length === 1 ? season(n[0]!) : `seasons ${span(n)}`);

/** "Seasons 1 to 4", "Episodes 3 and 4 of season 2", "Movie, 2023" */
export function what(r: { kind: TitleKind; year: number | null; seasons: number[]; episodes: EpisodeRef[] }): string {
  if (r.kind === 'movie') return ['Movie', r.year].filter(Boolean).join(', ');
  return cap(pieces(r.seasons, r.episodes)) || 'Whole series';
}
export function pieces(whole: number[], single: EpisodeRef[]): string {
  const by = [...new Set(single.map((e) => e.season))].map((s) => { const n = single.filter((e) => e.season === s).map((e) => e.number); return `${n.length > 1 ? 'episodes' : 'episode'} ${span(n)} of ${season(s)}`; });
  return list([...(whole.length ? [seasons(whole)] : []), ...by]);
}
export const names = (by: { name: string }[]) => list(by.map((p) => p.name)) || 'Added by hand';

// ---------- A release in plain words ----------

const PICTURE: Record<number, string> = { 2160: '4K', 1080: 'Full HD', 720: 'HD', 480: 'SD' };
const FROM: Record<string, string> = { 'WEB-DL': 'from a streaming service', WEBRip: 'from a streaming service', BluRay: 'from disc', Remux: 'an exact copy of the disc', HDTV: 'recorded from TV', DVD: 'from DVD', CAM: 'filmed in a cinema' };
export const picture = (f: ReleaseFacts) => `${PICTURE[f.resolution ?? 0] ?? 'Picture not known'}${f.dolbyVision ? ' with Dolby Vision' : f.hdr ? ' with HDR' : ''}`;
export const from = (f: ReleaseFacts) => FROM[f.source ?? ''] ?? 'the name doesn\'t say from where';
export const sound = (f: ReleaseFacts) => (f.languages.length ? `${list(f.languages)} sound` : 'Its name doesn\'t say the language');
export const about = (o: OfferView) => `${cap(from(o.facts))}. ${sound(o.facts)}${o.facts.subtitles.length ? `, subtitles in ${list(o.facts.subtitles)}` : ''}.`;
/** "4K", "1080p" */
export const res = (p: number | null | undefined) => (p === 2160 ? '4K' : p ? `${p}p` : '');
/** "4K, HDR, from disc": shorter than label, for a list of copies. */
export const tag = (o: OfferView) => [res(o.facts.resolution) || 'Picture not known', (o.facts.hdr || o.facts.dolbyVision) && 'HDR', o.facts.source === 'Remux' ? 'untouched disc copy' : FROM[o.facts.source ?? '']].filter(Boolean).join(', ');
/** "4K, from disc, HDR": the same, in the list of every release. */
export const row = (o: OfferView) => [res(o.facts.resolution) || 'Picture not known', o.facts.source === 'Remux' ? 'untouched disc copy' : FROM[o.facts.source ?? ''], (o.facts.hdr || o.facts.dolbyVision) && 'HDR'].filter(Boolean).join(', ');
export const label = (o: OfferView) => `${picture(o.facts)}, ${from(o.facts)}`;
/** Names a release for the movement, which stays the same when movo asks the indexers again. Members don't hear what it is called. */
export const named = (o: OfferView) => `${o.indexerId} ${o.name || o.size}`;
/** The same release, also after movo asked the indexers again and the ids are new. */
export const same = (a: OfferView | null | undefined, b: OfferView | null | undefined) => !!a && !!b && a.name === b.name && a.indexerId === b.indexerId;

/** "Season 4. " when a request wants more than that one brings. */
export function part(o: OfferView, wish: { seasons: number[]; episodes: EpisodeRef[] }): string {
  const { seasons: s, episodes: e } = o.facts, wants = new Set([...wish.seasons, ...wish.episodes.map((x) => x.season)]);
  if (!s.length || (wants.size < 2 && !e.length)) return '';
  // All of it, and nothing else: what every other line has too
  if (!e.length && !wish.episodes.length && s.length === wants.size && s.every((n) => wants.has(n))) return '';
  return `${cap(e.length && s.length === 1 ? pieces([], e.map((number) => ({ season: s[0]!, number }))) : pieces(s, []))}. `;
}
/** Brings all that the other one brings, so it can take its place. */
export const covers = (o: OfferView, x: OfferView) => x.facts.seasons.every((s) => o.facts.seasons.includes(s)) && (!o.facts.episodes.length || (x.facts.episodes.length > 0 && x.facts.episodes.every((e) => o.facts.episodes.includes(e))));

/** How one release differs from another, without its size. */
export function unlike(x: OfferView, y: OfferView): string {
  const d = (x.facts.resolution ?? 0) - (y.facts.resolution ?? 0), a = x.facts.languages, b = y.facts.languages, more = a.filter((l) => !b.includes(l)), less = b.filter((l) => !a.includes(l));
  const out = [d > 0 ? 'sharper' : d < 0 ? 'less sharp' : x.facts.source === 'Remux' && y.facts.source !== 'Remux' ? 'the finest picture there is' : '', more.length ? `${list(more)} sound too` : '', less.length ? `no ${list(less)} sound` : ''].filter(Boolean);
  return out.length ? cap(out.join(', ')) : `Much the same, from ${x.indexerName}`;
}

/** Why movo wouldn't take it, shorter than in the list of every release. */
export const refused = (o: OfferView) => o.whyNot.map((w) => w.replace(/^.* is over the limit$/, 'Larger than your limit').replace(/^\d+p isn't in (.*)$/, 'Not sharp enough for $1')).join('. ');

/** Size, where it is from, how old, how many share it. */
export const facts = (o: OfferView) => [o.size > 0 && gb(o.size), o.indexerName, o.publishedAt && `${many(Math.max(0, Math.floor((Date.now() - Date.parse(o.publishedAt)) / 86_400_000)), 'day')} old`, o.protocol === 'usenet' ? 'Usenet' : o.seeds != null && `${many(o.seeds, 'person', 'people')} ${o.seeds === 1 ? 'shares' : 'share'} it`].filter(Boolean).join(' · ');

/** "1.79 TB". Two decimals, so a film makes a difference. */
export const room = (bytes: number) => (bytes >= 1e12 ? `${(bytes / 1e12).toFixed(2)} TB` : gb(bytes));

// ---------- Time ----------

/** "about 12 min", "about 2 h 15 min" */
export const mins = (n: number) => (n < 60 ? `about ${n} min` : n >= 2880 ? `about ${Math.round(n / 1440)} days` : `about ${Math.floor(n / 60)} h${n % 60 >= 5 ? ` ${Math.round((n % 60) / 5) * 5} min` : ''}`);
export const minutes = (size: number, speed: number | null) => (speed ? Math.max(1, Math.round(size / speed / 60)) : null);
const midnight = (at: Date) => new Date(at).setHours(0, 0, 0, 0);
/** "21:40", "tomorrow at 1:20", "Sunday at 14:00", "3 March at 14:00" */
export function clock(at: number): string {
  const d = new Date(at), time = d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' }), days = Math.round((midnight(d) - midnight(new Date())) / 86_400_000);
  // One at night belongs to the evening before it
  if (days <= 0 || (days === 1 && d.getHours() < 6)) return time;
  return `${days === 1 ? 'tomorrow' : days < 7 ? d.toLocaleDateString('en-GB', { weekday: 'long' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} at ${time}`;
}
/** The next one o'clock at night. */
export function tonight(): number {
  const d = new Date();
  if (d.getHours() >= 1) d.setDate(d.getDate() + 1);
  return d.setHours(1, 0, 0, 0);
}
/** A day such as 2027-03-05: "tomorrow", "Sunday", "5 March", "5 March 2028" */
export function day(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T12:00`), n = Math.round((midnight(d) - midnight(new Date())) / 86_400_000);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n > 1 && n < 7) return d.toLocaleDateString('en-GB', { weekday: 'long' });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
}
export const on = (date: string) => (/^(today|tomorrow)$/.test(day(date)) ? day(date) : `on ${day(date)}`);
export const left = (n: number) => (n < 2 ? 'Less than 2 min left' : `${cap(mins(n))} left`);

/** What a choice gets, in a word: how long it takes, or how big it is while movo doesn't know how fast the internet here is. */
export const effect = (f: Forecast, bySize: boolean) => (!f.offer ? 'nothing fits' : bySize || f.minutes == null ? gb(f.size) : mins(f.minutes));

// ---------- Limits ----------

export const freesUp = (l: AsksLeft) => (l.freesAt ? ` The next one frees up ${on(l.freesAt)}.` : '');
export function asksLeft(l: AsksLeft): string {
  if (!l.limit || l.count == null) return '';
  return l.count ? `You have ${l.count} of ${l.limit.count} requests left this ${l.limit.per}.` : `No requests left this ${l.limit.per}.${freesUp(l)}`;
}

export const onItsWay = (s: RequestView['state']) => !['asked', 'ready', 'declined'].includes(s);

/** What can be wrong with a title, and what that means. */
export const WRONG: Record<WrongKind, [string, string]> = {
  language: ['The language is wrong', "It isn't in a language I understand"],
  subtitles: ['Subtitles are missing', 'Or they are out of step'],
  picture: ['Bad picture or sound', 'It stutters, is blurry or too quiet'],
  other: ["It's something else", 'Another film or episode'],
};
