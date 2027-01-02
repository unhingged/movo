/* What the page of a title says, as plain words, after prototype/title/page.js and people.js. The phone, the tablet and the TV each draw them after their own drawing. No React in here. */
import type { CarryOn, EpisodeView, PersonView, PlayTitle, SeasonView, TitleAsk, TitleView } from '@/api/types';
import type { IconName } from '@/look/Icon';
import { say } from '@/look/say';
import { ago, list, long, many } from '@/look/text';
import { answer, boss, count, held, real } from './answer';
import type { Line } from './subs/words';
import { sized } from './signs';
import { fresh, part, seen, stop } from './watch';
import { ageIn, date, length, when } from './words';

const runs = (p: PersonView) => p.role === 'owner' || p.role === 'admin';
export const dueOf = (t: TitleView, now = new Date()) => (t.released && t.released > now.toISOString().slice(0, 10) ? t.released : null);
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1), end = (s: string) => s.replace(/\.$/, '');

// ---------- One quiet line over the large button: how it stands ----------

/** head is strong and has its full stop already, when something follows it that begins anew. tone and icon only when something is going on. steps: the five frames belong under it. */
export interface Quietly { tone: 'need' | 'run' | 'fail' | null; icon: IconName | null; head: string; rest: string; steps: boolean }
/** In place of what movo would say about getting it, when that question failed. The TV says the same */
export const CANT = "movo couldn't check if you can ask for it.";
/** "Can I ask for it?", when that question has failed for a while and the last answer still said that movo is looking. Nobody knows that any more, so it isn't said. One failure isn't enough: most are over at once. */
export const asked = (q: { data?: TitleAsk; error: unknown; errorUpdatedAt: number; dataUpdatedAt: number }, far: boolean): TitleAsk | undefined => (q.data?.looking && !q.data.forecast?.offer && q.error && (far || q.errorUpdatedAt - q.dataUpdatedAt > 8000) ? { ...q.data, looking: false, forecast: null } : q.data);
export function lineOf(t: TitleView, me: PersonView, { ask, play, going }: { ask?: TitleAsk; play?: PlayTitle; going?: CarryOn } = {}, now?: number): Quietly {
  const here = held(t), p = here ? play : undefined, a = answer(t, me, ask), s = p && a.tone === 'ready' ? stop(p, going, now) : null;
  const says = (head: string, rest = '', more: Partial<Quietly> = {}): Quietly => ({ tone: null, icon: null, steps: false, head: !rest || /^(in|with) /.test(rest) || /[.!?]$/.test(head) ? head : `${head}.`, rest, ...more });
  if (t.goneAt && !t.request) return says('The file is gone', runs(me) ? `Somebody deleted or moved it ${low(ago(t.goneAt, now))}. If it comes back, movo sees it by itself.` : "It isn't on the disk any more. The people who run movo can see this.", { tone: 'need', icon: 'warn' });
  if (s && p) {
    if (p.at !== null) return says(`${s.head}${p.next ? ` in season ${p.next.season}, episode ${p.next.episode}` : ''}`);
    if (p.next && !fresh(p)) return says(`Season ${p.next.season}, episode ${p.next.episode}`, [p.next.name, p.next.length && long(p.next.length)].filter(Boolean).join(', '));
    return says(s.head, s.sub);
  }
  const tone = a.tone === 'need' || a.tone === 'run' || a.tone === 'fail' ? a.tone : null;
  // "Ready to watch in 1080p, with English and Hungarian sound" is one sentence. When its size is one of the small signs it isn't said again: "Ready to watch, with English sound"
  const one = here && t.kind === 'movie' && /^(In|With) /.test(a.sub), rest = one ? (sized(t) ? end(low(a.sub)).replace(/^in [^,]+, /, '') : end(low(a.sub))) : a.sub.trim();
  return says(one && /^with /.test(rest) ? `${a.head},` : a.head, rest, { tone, icon: tone && a.icon, steps: !!a.frames && !!t.request });
}

/** It is here and nothing is going on. A phone leaves the line out then: the button and the row of episodes say it already. */
export const calm = (t: TitleView, l: Quietly) => held(t) && !l.tone && !t.request;

// ---------- The copy, in one line and in rows ----------

/** What the server says about the copy, in cells: useSpecs in facts.ts. */
export type Specs = { head: string; cells: [name: string, value: string, about: string][] } | null;
export interface Copy { kind: 'have' | 'coming' | 'would'; head: string; /** "4K HDR", "English and Hungarian", "24 GB" */ bits: string[]; /** The sentence under it: about subtitles */ sub: string; tone: 'need' | 'run' | null; /** Picture, Sound, Size, each with a few small words */ rows: [name: string, value: string, about: string][]; /** What comes with it, when it isn't here yet */ gets: string }
/** Nothing for a title that isn't out yet: nobody knows a copy of it. */
export function copyOf(t: TitleView, specs: Specs, subs: Line | null, now?: Date): Copy | null {
  if (!specs || (dueOf(t, now) && !held(t) && !t.copy)) return null;
  const { head, cells } = specs, kind = head === 'Your copy' ? 'have' : head === 'What is coming' ? 'coming' : 'would', of = (k: string) => cells.find(([n]) => n === k)?.[1] ?? '', beside = of('Subtitles'), gets = /^(Not known|None)/.test(beside) ? '' : beside;
  return {
    kind, head, gets, bits: [of('Picture').replace(/^Not known(, )?/, '').replace(', HDR', ' HDR'), of('Sound'), of('Size')].filter(Boolean), rows: cells.filter(([k]) => k !== 'Subtitles'),
    sub: kind === 'have' && subs ? [subs.head, subs.sub].filter(Boolean).join('. ') : gets ? `${gets} subtitles` : kind === 'have' ? 'No subtitles beside it' : "Its subtitles aren't known yet",
    tone: kind === 'have' && subs && (subs.tone === 'need' || subs.tone === 'run') ? subs.tone : null,
  };
}

// ---------- Information ----------

const votes = (n: number) => `${n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : (n >= 1000 ? Math.round(n / 1000) * 1000 : n).toLocaleString('en-US')} vote${n === 1 ? '' : 's'}`;
/** The rows of Information. What movo doesn't know isn't there. */
export function infoOf(t: TitleView, now?: Date): [name: string, value: string][] {
  const series = t.kind === 'series', due = dueOf(t, now), set = t.collection, imdb = t.scores.find((s) => s.from === 'imdb');
  return ([
    [series ? 'First shown' : 'Released', due ? date(due) : t.year && String(t.year)], ['Length', t.minutes && (series ? `About ${t.minutes} min an episode` : length(t.minutes))], ['Age', t.age && ageIn(t.age)], ['Kind', t.genres.join(', ')],
    ['Original language', t.language], ['Original title', t.originalName !== t.name && t.originalName], ['Country', list(t.countries)], ['Made by', list(t.studios)], ['First shown on', list(t.networks)],
    ['How it stands', series && (t.running ? 'More is coming' : t.status === 'ended' || t.status === 'canceled' ? 'It has ended' : '')], ['Part of', set && `${set.name}${set.part && set.of ? `, part ${set.part} of ${set.of}` : ''}`],
    ['Awards', t.awards], ['At IMDb', imdb?.votes && votes(imdb.votes)], ['Streaming on', t.streaming && list(t.streaming.services.map((s) => s.name))],
  ] as const).flatMap(([k, v]): [string, string][] => (v ? [[k, String(v)]] : []));
}
/** For whoever runs movo, as long as nobody gave it a key for them. */
export const MORE_SCORES: [name: string, value: string] = ['More scores', 'Rotten Tomatoes and Metacritic can be added in a browser, under Settings, Scores.'];
/** Where all of it comes from. An address in brackets belongs to what stands before it. */
export const sourcesOf = (t: TitleView, /** What somebody presses for one */ press = 'Trailer') => [...t.scoreCredits, ...(t.trailers.length ? [`Trailers come from YouTube. Nothing is asked there until you press ${press}.`] : []), ...(t.streaming?.services.length ? [`Where it streams comes from ${t.streaming.credit}.`] : [])];

// ---------- Episodes in a row ----------

/** The specials have a name of their own. */
export const seasonTitle = (n: number) => (n ? `Season ${n}` : 'Specials');
/** What of a season is here, in two or three words. lack: "2 without Hungarian", from useMute. */
export function seasonHas(s: SeasonView, lack = '') { const gone = count(s, 'missing'); return gone ? `${gone} missing` : lack || holds(s); }
/** The same without what is wrong with it: "8 of 10 here". */
export function holds(s: SeasonView) {
  const here = count(s, 'here');
  return here === s.marks.length ? 'All here' : here ? `${here} of ${s.marks.length} here` : count(s, 'onTheWay') ? 'On its way' : count(s, 'soon') === s.marks.length ? 'Not out yet' : 'Not here';
}
/** "9 episodes, 2022. All here" */
export function seasonLine(s: SeasonView, eps: EpisodeView[] | undefined) {
  const years = [...new Set(eps?.map((e) => e.airs?.slice(0, 4)).filter(Boolean))];
  return `${[many(eps?.length ?? s.marks.length, 'episode'), years.length > 1 ? `${years[0]} to ${years.at(-1)}` : years[0]].filter(Boolean).join(', ')}. ${holds(s)}`;
}
/** Where the row begins: with the episode somebody watches next, else with the first one that is missing or on its way. 0: at its start. */
export function beginsAt(season: number, eps: EpisodeView[], p: PlayTitle | undefined) {
  const n = p?.next && !fresh(p) && p.next.season === season ? p.next.episode : eps.find((e) => e.mark === 'missing' || e.mark === 'onTheWay')?.number ?? 0, i = eps.findIndex((e) => e.number === n);
  return Math.max(0, i);
}
const isNew = (e: EpisodeView) => { const n = e.airs ? (Date.now() - Date.parse(e.airs)) / 86_400_000 : -1; return n >= 0 && n < 8; };
/** One episode, as a card says it. lack: the language it has no subtitles in, from useMute. */
export function cardOf(e: EpisodeView, t: TitleView, p: PlayTitle | undefined, lack = '') {
  const s = seen(p, e), r = t.request, w = r && say(r), can = e.mark === 'here' && s.known;
  const [how, tone] = e.mark === 'here' ? [s.left || (e.minutes ? `${e.minutes} min` : ''), null] as const : e.mark === 'soon' ? [e.airs ? `Comes ${when(e.airs)}` : 'No date yet', null] as const
    : e.mark === 'onTheWay' ? [r?.state === 'downloading' && !r.stuck ? `Downloading, ${Math.round(r.percent)}%` : r?.state === 'asked' ? 'Asked for' : r?.stuck ? 'Delayed' : 'On its way', w && w.tone !== 'off' && w.tone !== 'ready' ? w.tone : null] as const
      : e.mark === 'missing' ? ['Missing', 'need'] as const : [[e.airs && date(e.airs), e.minutes && `${e.minutes} min`].filter(Boolean).join(', '), null] as const;
  const mute = e.mark === 'here' && lack ? `No ${lack} subtitles yet` : '';
  return { can, how, tone, mute, at: can ? s.at : 0, left: s.left, watched: s.watched, fresh: can && !s.watched && isNew(e), gap: e.mark === 'missing', text: e.overview ?? '', aloud: `${can ? `${s.left ? 'Carry on with' : 'Watch'} episode` : 'Episode'} ${e.number}, ${e.name}. ${[how, mute].filter(Boolean).join('. ')}${s.watched ? '. Watched' : ''}` };
}

/** The last line of a card on a phone: what it says, with which sign, and what colour that has on a dark ground. bar: how far somebody is in it. */
export function footOf(x: ReturnType<typeof cardOf>): { text: string; more: string; icon: 'play' | 'check' | 'warn' | null; bar: number; ink: 'need' | 'run' | 'fail' | null } {
  const ink = x.tone === 'need' || x.tone === 'run' || x.tone === 'fail' ? x.tone : null;
  if (!x.can) return { text: x.how, more: '', icon: x.gap ? 'warn' : null, bar: 0, ink };
  if (x.left) return { text: x.left, more: '', icon: 'play', bar: x.at, ink: null };
  return { text: x.watched ? 'Watched' : x.how, more: x.mute.replace(/^No (.*) yet$/, 'no $1'), icon: x.watched ? 'check' : 'play', bar: 0, ink: null };
}

// ---------- Taking a mark back ----------

interface Marks { on: boolean; season: number | null; episode: number | null }
/** Which marks bring back what was there before: a whole season at once where none of it was seen. */
export function backTo(before: PlayTitle | undefined, on: boolean, season: number | null, episode: number | null): Marks[] {
  if (!on || !before || episode !== null || !before.episodes.length) return [{ on: !on, season, episode }];
  const all = before.episodes.filter((e) => e.here && (season === null || e.season === season)), seasons = [...new Set(all.map((e) => e.season))];
  if (!all.some((e) => e.watched)) return [{ on: false, season, episode }];
  return seasons.flatMap((s): Marks[] => { const of = all.filter((e) => e.season === s), no = of.filter((e) => !e.watched); return no.length === of.length ? [{ on: false, season: s, episode: null }] : no.map((e) => ({ on: false, season: s, episode: e.episode })); });
}

