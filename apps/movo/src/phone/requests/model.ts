import { useState } from 'react';
import { problem } from '@/api/client';
import { leave, numbers, useChange, useDo, useUndoable, type Change } from '@/api/requests';
import type { AskSeason, Forecast, OfferView, RequestFix, RequestLine, RequestPage, RequestProgress, SeasonPick, TakeRelease } from '@/api/types';
import { ago, gb, list, many } from '@/look/text';
import { replaceOld } from './old';
import { about, cap, clock, covers, day, effect, facts, label, mins, minutes, on as when, onItsWay, part as partOf, picture, pieces, refused, res, row, same, sound, tonight, unlike, what } from './words';

/* A request without its drawing: what can be chosen, what that gets, what else there is, and what each press does. The TV draws it its own way (tv/request.tsx). */

export type AskIt = (q: { title: string; text: string; ok: string; cancel?: string; danger?: boolean }) => Promise<boolean>;
/** What somebody sees, and what they are trying out. The same as View in view.tsx, without its sheets. */
export interface Sees { p: RequestPage; admin: boolean; me: string; away: boolean; open: boolean; now: OfferView | null; pick: OfferView | null; choose: (o: OfferView | null) => void; last?: string; changed: (what: string) => void; act: ReturnType<typeof useDo>; run: (act: string, said?: string, body?: unknown) => void }
/** A button: what it says and what it does. */
export interface Does { label: string; press: () => void; busy?: boolean; /** Somebody said yes to something. A phone answers that in the hand */ yes?: boolean }

export const comesOn = (p: RequestPage) => p.comes && `It comes out ${when(p.comes)}. movo gets it then.`;
export const REASONS = ["It's on a streaming service you already have", "There isn't enough space right now", "It isn't out in good quality yet", "It isn't right for your age"];
export const reasonFor = (p: RequestPage) => `${list((p.request.state === 'asked' ? p.request.by : p.more?.by ?? p.request.by).map((x) => x.name)) || 'Nobody'} will see the reason you choose.`;

/** Everything about this page that is not asked for on it: the release somebody tries out, what was changed last, and whether anything can be changed. */
export function useSees(page: RequestPage, me: string, admin: boolean, away: boolean, moves?: RequestProgress | null): Sees {
  const undoable = useUndoable(), id = page.request.id, act = useDo(id), [picked, setPicked] = useState<OfferView | null>(null), [last, setLast] = useState<string>();
  const p = moves ? { ...page, request: { ...page.request, ...numbers(page.request.state, moves) }, parts: page.parts.map((x) => ({ ...x, percent: moves.parts[x.id] ?? x.percent })) } : page, r = p.request;
  const held = r.state === 'approved' && !!r.holdUntil, open = !away && p.mayChange && (r.state === 'asked' || (admin && (held || (r.state === 'nothing' && p.look.found > 0))));
  const now = open ? p.gets?.offer ?? null : r.release, pick = admin && !away && picked && !same(picked, now) ? p.offers.find((o) => same(o, picked)) ?? null : null;
  return { p, admin, me, away, open, now, pick, choose: setPicked, last, changed: (k) => { setLast(k); if (k !== 'when') setPicked(null); }, act, run: (name, said, body) => act.mutate({ act: name, body, done: () => { setPicked(null); if (said) undoable(said, id); } }) };
}

/** Who asked, when, and how many they have left. */
export function whoSays({ p, me }: Pick<Sees, 'p' | 'me'>): [string, string] {
  const r = p.request, mine = r.by[0]?.id === me, names = list(r.by.map((x) => (x.id === me ? 'you' : x.name))), l = p.askerLeft;
  return [names ? `${cap(names)} asked for it` : 'Added by hand', `${ago(r.askedAt)}. ${l?.limit && l.count != null ? `${mine ? 'You have' : `${r.by[0]!.name} has`} ${l.count} of ${l.limit.count} requests left this ${l.limit.per}` : r.kind === 'series' ? many(p.seasons.filter((s) => s.number > 0).length, 'season') : what(r)}`];
}

/** "Lili and you, seasons 1 and 2, 1 h ago". Somebody who asked alone knows that. */
export function lineSays(r: Pick<RequestLine, 'by' | 'seasons' | 'episodes' | 'askedAt'>, me: string, admin: boolean, at = r.askedAt) {
  const by = r.by.map((p) => (p.id === me ? 'you' : p.name));
  return cap([(admin || r.by.length > 1) && (list(by) || 'Added by hand'), pieces(r.seasons, r.episodes), ago(at).toLowerCase()].filter(Boolean).join(', '));
}

// ---------- What can be chosen ----------

const differs = (p: RequestPage) => p.request.state === 'asked' && !!p.was && JSON.stringify({ ...p.was, folderId: null }) !== JSON.stringify({ ...p.wish, folderId: null });
/** What to give up when nothing fits. The choice that was changed last comes first. */
const fixes = ({ p, last: k }: Sees) => [...p.fixes].sort((a, b) => Number(k === 'sound' && !b.qualityId) - Number(k === 'sound' && !a.qualityId) || Number(k === 'quality' && !!b.qualityId) - Number(k === 'quality' && !!a.qualityId));
export interface Choice { key: 'quality' | 'sound' | 'start'; label: string; value: string; items: { value: string; name: string; sub?: string; none?: boolean }[]; set: (v: string) => void; bad?: string }

export function useChoices(v: Sees) {
  const { p, admin, pick, changed, run, act } = v, r = p.request, w = p.wish, change = useChange(r.id), quality = w.qualityId ?? p.choices.default, name = (id: string) => p.choices.all.find((q) => q.id === id)?.name ?? id;
  const set = (k: string, c: Change) => { changed(k); change.mutate(c); }, says = (f?: Forecast) => (f && p.look.found ? { sub: effect(f, admin), none: !f.offer } : {});
  const nothing = !!p.gets && !p.gets.offer && p.gets.found > 0, first = fixes(v)[0], bad = !nothing ? '' : first && !first.qualityId ? 'sound' : 'quality';
  // English last: nearly every release has it, so the others are what somebody looks for
  const sounds = [...p.choices.languages].sort((a, b) => Number(a === 'English') - Number(b === 'English')), why = `None of the ${p.look.found} found ${w.languages.length ? `has ${list(w.languages)} sound and fits` : 'fits'} "${name(quality)}".`;
  // When it would be ready, if it started then. movo knows that once it has seen how fast the internet here is
  const m = pick ? minutes(pick.size, p.speed) : p.gets?.minutes ?? null, by = (at: number, plain: string) => (m ? `ready by ${clock(at + m * 60_000)}` : plain), night = r.holdUntil && w.start === 'tonight' ? Date.parse(r.holdUntil) : tonight();
  const lines: Choice[] = [
    { key: 'quality', label: 'Quality', value: quality, bad: bad === 'quality' ? why : undefined, items: p.choices.all.map((q) => ({ value: q.id, name: q.name, ...says(p.qualities.find((x) => x.qualityId === q.id)?.forecast) })), set: (q) => set('quality', { qualityId: q === p.choices.default ? '' : q }) },
    ...(p.choices.languages.length > 1 ? [{ key: 'sound' as const, label: 'Sound', value: w.languages[0] ?? '', bad: bad === 'sound' ? why : undefined, items: ['', ...sounds].map((l) => ({ value: l, name: l || (sounds.length > 3 ? 'Any you use' : 'Any'), ...says(p.languages.find((x) => (x.language ?? '') === l)?.forecast) })), set: (l: string) => set('sound', { languages: l ? [l] : [] }) }] : []),
    ...(admin ? [{ key: 'start' as const, label: 'Start', value: w.start, bad: problem(change.error, 'startAt') ?? undefined, items: [{ value: 'now', name: p.comes ? 'When it is out' : 'Right away', sub: p.comes ? day(p.comes) : by(Date.now(), 'at once') }, { value: 'tonight', name: 'Tonight', sub: by(night, 'at 1:00') }], set: (to: string) => { if (to === 'now' && r.holdUntil) run('start'); else set('when', { start: to as 'now' | 'tonight' }); } }] : []),
  ];
  return { head: admin ? 'The request' : 'Your request', lines, seasons: (...picks: SeasonPick[]) => set('seasons', { picks }), wrong: problem(change.error) ?? problem(change.error, 'seasons') ?? problem(change.error, 'qualityId') ?? problem(change.error, 'languages'), reset: differs(p) ? { label: 'Back to what was asked', busy: act.isPending && act.variables.act === 'reset', press: () => { changed(''); run('reset'); } } : null };
}

const whole = (s: AskSeason) => s.here > 0 && s.here >= s.episodes;
export interface SeasonCell { season: AskSeason; name: string; sub: string; label: string; here: boolean; on: boolean; /** The last one stays: a request for nothing is a declined request */ alone: boolean; flip: () => void }
export function seasonsOf(p: RequestPage, set: (...picks: SeasonPick[]) => void) {
  const w = p.wish, all = p.seasons.filter((s) => s.number > 0 || w.seasons.includes(0)), of = (n: number) => w.episodes.filter((e) => e.season === n), on = (n: number) => w.seasons.includes(n) || of(n).length > 0;
  const chosen = all.filter((s) => on(s.number)), free = all.filter((s) => !whole(s) && !on(s.number) && s.number > 0);
  return {
    chosen, count: chosen.reduce((n, s) => n + (of(s.number).length || s.episodes - s.here), 0), all: free.length ? () => set(...free.map((s) => ({ season: s.number, episodes: null }))) : null,
    cells: all.map((s): SeasonCell => { const some = of(s.number).length, eps = many(s.episodes, 'episode'), is = on(s.number), here = whole(s); return { season: s, name: s.number ? String(s.number) : 'Specials', sub: here ? 'Here already' : some ? `${some} of ${s.episodes}` : !s.out && s.airs ? `Out ${day(s.airs)}` : eps, label: here ? `Season ${s.number}, here already` : `${s.number ? `Season ${s.number}` : 'Specials'}, ${some ? `${some} of ` : ''}${eps}`, here, on: is, alone: is && chosen.length === 1, flip: () => set({ season: s.number, episodes: is ? [] : null }) }; }),
  };
}

/** What was asked for, once nothing can be changed any more. path: how a folder is written. */
export function asked({ p, admin }: Sees): { key: string; label: string; value: string; more?: string; path?: boolean }[] {
  const r = p.request, w = p.wish, count = p.seasons.filter((s) => w.seasons.includes(s.number)).reduce((n, s) => n + s.episodes, 0) + w.episodes.length, partly = [...new Set(w.episodes.map((e) => e.season))], seasons = [...new Set([...w.seasons, ...partly])].sort((a, b) => a - b);
  return [
    ...(r.kind === 'series' ? [{ key: 's', label: 'Seasons', value: list(seasons.map((n) => (n ? String(n) : 'Specials'))), more: partly.length ? `${count} chosen episodes` : many(count, 'episode') }] : []),
    { key: 'q', label: 'Quality', value: p.choices.all.find((q) => q.id === (w.qualityId ?? p.choices.default))?.name ?? 'As in settings' }, { key: 'l', label: 'Sound', value: list(w.languages.length ? w.languages : p.choices.languages).replace(' and ', ' or ') },
    ...(admin && p.goes && r.state !== 'declined' ? [{ key: 'g', label: r.state === 'ready' ? 'It is in' : 'It goes to', value: p.goes, path: true }] : []), ...(p.followed ? [{ key: 'f', label: 'Then', value: 'Every new episode', more: "movo gets each one when it's out" }] : []),
  ];
}

// ---------- What that gets ----------

const ALLOW: Record<string, string> = { small: 'Allow a small file', tv: 'Allow TV quality', best: 'Allow a very large file' };
const allow = (f: RequestFix, p: RequestPage) => (!f.qualityId ? 'Allow any sound' : `${ALLOW[f.qualityId] ?? `Allow ${p.choices.all.find((q) => q.id === f.qualityId)?.name ?? 'another quality'}`}${f.anyLanguage ? ' and any sound' : ''}`);
export interface Gets { head: string; /** Nothing fits, or nothing is known yet. need: that is a trouble */ none?: { title: string; text: string; need: boolean }; title?: string; text?: string; bill: [key: string, name: string, value: string][]; small: string[]; /** How much of the free space it takes */ disk?: { size: number; free: number }; main: Does | null; others: Does[] }

export function useGets(v: Sees, ask: AskIt): Gets {
  const { p, admin, open, pick, choose, changed, run, act } = v, r = p.request, wait = r.state === 'asked', change = useChange(r.id), g = p.gets, x = pick ?? (open ? g?.offer : r.release) ?? null, busy = act.isPending;
  const people = list(r.by.filter((b) => b.id !== v.me).map((b) => b.name)), approve = () => run('approve', people ? `Approved. ${people} will hear about it.` : 'Approved'), keep: Does[] = pick && !open ? [{ label: 'Keep it', press: () => choose(null) }] : [];
  if (!x) {
    const l = fixes(v), loosen = (f: RequestFix) => { changed(f.qualityId ? 'quality' : 'sound'); change.mutate({ ...(f.qualityId ? { qualityId: f.qualityId === p.choices.default ? '' : f.qualityId } : {}), ...(f.anyLanguage ? { languages: [] } : {}) }); }, does = (f: RequestFix): Does => ({ label: `${allow(f, p)}, ${effect(f.forecast, admin)}`, busy: change.isPending, press: () => loosen(f) });
    const found = g?.found ?? p.look.found, waits = !p.comes && (p.look.looking || (!g && !p.look.at && !p.look.noIndexer));
    const [title, text] = p.comes ? ['Not out yet', comesOn(p) as string] : p.look.looking ? ['Looking', 'movo asks the indexers what there is. This takes a few seconds.'] : !g ? ['No answer', admin ? (p.look.noIndexer ? `There is no indexer for ${r.kind === 'movie' ? 'movies' : 'series'} yet, so movo can't look for it.` : "None of the indexers answers, so movo can't look yet. It tries again by itself.") : "movo can't say yet what there is. You can still ask."]
      : !found ? ['Nothing out there', 'No indexer has a release of it now. movo looks again by itself.'] : l.length ? ['Nothing fits', `${many(found, 'release')} found, and none of them fits. This would get one:`] : ['Nothing fits', `${many(found, 'release')} found, and none is any good yet. movo looks again every few hours.`];
    const main: Does | null = l[0] ? does(l[0]) : !admin ? null : wait ? { label: p.comes ? 'Approve' : 'Approve and keep looking', busy, yes: true, press: approve } : r.holdUntil && r.state !== 'nothing' && !p.comes ? { label: 'Start now', busy, press: () => run('start') } : p.comes ? null : { label: 'Look again now', busy, press: () => run('again') };
    return { head: admin ? 'What that gets' : "What you'd get", none: { title: title!, text: text!, need: !p.comes && !waits }, bill: [], small: [], main, others: l.slice(1).map(does) };
  }
  const size = pick ? pick.size : g?.size ?? x.size, m = pick ? minutes(pick.size, p.speed) : g?.minutes ?? null, w = p.wish, night = w.start === 'tonight', begins = night ? (r.holdUntil ? Date.parse(r.holdUntil) : tonight()) : Date.now(), over = admin && p.free != null && size > p.free;
  const other = differs(p) && !!p.asAsked, d = size - ((differs(p) ? p.asAsked?.size : null) ?? g?.size ?? size), eps = g?.episodes ?? 0, held = r.state === 'approved' && !!r.holdUntil, bring = pick && r.kind === 'series' ? pick.facts.seasons.filter((s) => w.seasons.includes(s)) : [], part = pick && w.seasons.length > 1 && bring.length > 0 && bring.length < w.seasons.length, old = p.old;
  const take = async () => {
    const no = x.fits ? '' : `movo wouldn't take this one by itself: ${refused(x) || 'it fits worse than the others'}.`;
    if ((old || no) && !await ask(old ? replaceOld(old, no && `${no} `) : { title: 'Take it anyway?', text: no, ok: 'Take it' })) return;
    run('take', `${wait ? 'Approved' : 'Done'}. movo gets the ${gb(size)} one${night ? ' tonight' : ''}.`, { offerId: x.id, anyway: !x.fits, old } satisfies TakeRelease);
  };
  const text = !open ? (r.state === 'ready' ? 'Replace it with this' : 'Switch to this one') : wait ? (over ? 'Approve, wait for room' : pick ? `Approve this${night ? ' for tonight' : ' release'}` : night ? 'Approve for tonight' : 'Approve and start now') : night ? 'Get this one tonight' : 'Get this one now';
  return {
    head: pick && !open ? "What you'd get instead" : admin ? 'What that gets' : "What you'd get", title: picture(x.facts), text: `${about(x)}${!pick && g && g.downloads > 1 ? ` It comes in ${g.downloads} downloads.` : ''}${part ? ` It brings ${pieces(bring, [])}. movo looks for the rest itself.` : ''}`,
    bill: ([admin && ['size', r.kind === 'series' && !pick ? many(eps, 'episode') : 'Size', size > 0 ? gb(size) : 'Not known'], m != null && ['time', 'Download', mins(m)], m != null && admin ? ['by', 'Ready by', cap(clock(begins + m * 60_000))] : !admin && ['by', 'Starts', `when ${p.boss} says yes`]] as (Gets['bill'][number] | false)[]).filter((l) => !!l),
    small: [
      !pick && !!g?.short && `${many(g.short, 'episode')} of these ${g.short === 1 ? "isn't" : "aren't"} out there yet. movo keeps looking for ${g.short === 1 ? 'it' : 'them'}.`,
      admin && (pick || open) && (old ? `You had this film before movo. Once the new one is in its place, movo deletes ${old.path}, ${gb(old.size)}. This can't be undone.` : p.stays && 'You had this film before movo. It stays where it is, beside the new one.'),
      admin && wait && (pick || other ? (Math.abs(d) < 1e8 ? `The same size ${other ? 'as asked for' : "as movo's choice"}` : `${gb(Math.abs(d))} ${d < 0 ? 'less' : 'more'} ${other ? 'than asked for' : "than movo's choice"}`) : 'Just as it was asked for'),
      !admin && `Changes count at once. ${p.boss} sees them.`,
    ].filter((s) => typeof s === 'string'),
    disk: admin && p.free != null ? { size, free: p.free } : undefined,
    main: !admin ? null : open && held && !pick ? { label: 'Start now', busy, press: () => run('start') } : { label: text, busy, yes: true, press: () => (wait && !pick ? approve() : void take()) }, others: keep,
  };
}

// ---------- Another release ----------

/** Worth showing next to the one there is: not from a cinema, sharp enough, and in a language this house uses. */
const good = (o: OfferView, house: string[]) => o.facts.source !== 'CAM' && (o.facts.resolution ?? 0) > 720 && (!o.facts.languages.length || o.facts.languages.some((l) => house.includes(l)));
export interface Offered { of: OfferView; name: string; says: string; on: boolean; press: () => void }
export const waysHead = (state: RequestPage['request']['state'], open: boolean) => (state === 'ready' ? 'Get a better one' : open ? 'Or get it another way' : 'Get another one instead');
/** The releases worth a line. Null: nothing about that can be changed. */
export function otherWays({ p, admin, away, open, now, pick, choose }: Sees): { head: string; all: number; offers: Offered[] } | null {
  const r = p.request, all = p.offers, ready = r.state === 'ready';
  if (!admin || away || r.state === 'declined' || r.state === 'importing' || p.comes || !all.length) return null;
  const others = now ? all.filter((o) => covers(o, now)) : all, fits = others.filter((o) => o.fits), mine = now && (all.find((o) => same(o, now)) ?? now);
  // Before: what movo would take and the next best. Later: what is better, or better in another way, than the one there is
  const l = open ? (fits.length > 1 ? fits.slice(0, 3) : [...fits, ...others.filter((o) => !o.fits)].slice(0, 3)) : [...(mine ? [mine] : []), ...others.filter((o) => !same(o, now) && good(o, p.choices.languages)).sort((a, b) => b.size - a.size).slice(0, 3)];
  if (pick && !l.some((o) => same(o, pick))) l.push(pick);
  return { head: waysHead(r.state, open), all: all.length, offers: l.map((o): Offered => { const its = same(o, now); return { of: o, name: label(o), says: `${partOf(o, p.wish)}${its ? (open ? "movo's choice" : ready ? 'The one you have' : 'The one on its way') : now ? unlike(o, now) : sound(o.facts)}${!o.fits && !its && o.whyNot.length > 0 ? `. ${refused(o)}` : ''}`, on: pick ? same(o, pick) : its, press: () => choose(its ? null : o) }; }) };
}

/** Takes the whole request back. Null: this person can't. away: where the page goes when it is gone. */
export function useCancel({ p, admin, me, away: off, act }: Sees, ask: AskIt, gone: () => void): Does | null {
  const undoable = useUndoable(), r = p.request, others = r.by.filter((x) => x.id !== me).map((x) => x.name), shared = !admin && others.length > 0;
  if (!p.mayCancel || off) return null;
  return { label: admin ? 'Cancel request' : 'Take it back', busy: act.isPending && act.variables.act === 'cancel', press: () => void (async () => {
    if (!await ask(shared ? { title: `Leave the request for ${r.titleName}?`, text: `It goes on for ${list(others)}.`, ok: 'Leave it', cancel: 'Stay', danger: true } : { title: `Cancel ${r.titleName}?`, text: onItsWay(r.state) ? 'movo stops looking for it and removes the unfinished download.' : 'You can ask for it again later.', ok: 'Cancel request', cancel: 'Keep it', danger: true })) return;
    leave(r.id);
    act.mutate({ act: 'cancel', done: () => { gone(); undoable(shared ? `You left the request for ${r.titleName}` : `${r.titleName} cancelled`, r.id); } }, { onError: () => leave('') });
  })() };
}

// ---------- Every release ----------

/** A release in the words of the long list: what it is, where it is from, and why movo would take it or not. */
export const releaseSays = (o: OfferView, p: RequestPage) => ({ name: row(o), facts: `${partOf(o, p.wish)}${facts(o)}`, why: o.fits ? o.why.map((w, i) => (i && !/^(HDR|4K)/.test(w) ? w.charAt(0).toLowerCase() + w.slice(1) : w)).join(', ') || 'Fits' : o.whyNot.join('. '), chosen: same(o, p.request.release) });
export function useReleases(p: RequestPage, ask: AskIt, done: () => void) {
  const id = p.request.id, act = useDo(id), undoable = useUndoable(), quality = p.choices.all.find((q) => q.id === (p.wish.qualityId ?? p.choices.default))?.name, fits = p.offers.filter((o) => o.fits);
  return {
    fits, refused: p.offers.filter((o) => !o.fits), says: `What the indexers offer, judged by "${quality}". ${fits.length ? 'movo would take the first one.' : 'None of them fits.'}`, wrong: problem(act.error), busy: act.isPending ? (act.variables.body as TakeRelease).offerId : null,
    take: async (o: OfferView) => {
      const old = p.old, why = o.fits ? '' : `movo refused it: ${o.whyNot.join('. ')}.`;
      if ((old || why) && !await ask(old ? replaceOld(old, why && `${why} `) : { title: 'Take it anyway?', text: why, ok: 'Take it' })) return;
      act.mutate({ act: 'take', body: { offerId: o.id, anyway: !o.fits, old } satisfies TakeRelease, done: () => { done(); undoable(`Taking the ${[res(o.facts.resolution), 'one'].filter(Boolean).join(' ')}, ${gb(o.size)}${p.wish.start === 'tonight' ? ', tonight at 1:00' : ''}`, id); } });
    },
  };
}
