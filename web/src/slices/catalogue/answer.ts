import type { EpisodeMark, PersonView, SeasonView, TitleAsk, TitleView } from '../../api/types';
import { runs } from '../../api/me';
import { gb, list, many, say, type Said } from '../../kit';
import type { Place } from './api';
import { cap, res, seasons, span, when } from './pieces';

export const count = (s: SeasonView, mark: EpisodeMark) => s.marks.filter((m) => m === mark).length;
/** Its files are in the library now. */
export const held = (t: TitleView) => !!t.addedAt && !t.goneAt;
/** The specials don't count: nobody misses them. */
export const real = (t: TitleView) => t.seasons.filter((s) => s.number > 0);
/** Seasons that are out, at least in part, and not here at all. */
const absent = (t: TitleView) => real(t).filter((s) => !count(s, 'here') && count(s, 'none') > 0).map((s) => s.number);
const those = (t: TitleView, mark: EpisodeMark) => t.seasons.flatMap((s) => s.marks.flatMap((m, i) => (m === mark ? [{ s: s.number, n: i + 1 }] : [])));
const boss = (t: TitleView) => list(t.owners) || 'the person who runs movo';
/** "about 12 min", "about 1 h 25 min" */
const mins = (n: number) => { const m = Math.round((n % 60) / 5) * 5; return n < 60 ? `about ${Math.max(1, n)} min` : `about ${Math.floor(n / 60) + (m === 60 ? 1 : 0)} h${m && m < 60 ? ` ${m} min` : ''}`; };

export interface Answer extends Omit<Said, 'text'> { head: string; sub: string; frames?: boolean }

/** The first thing the page says: can I watch it? One sentence, and one more when it helps. place: where this person is in a series. */
export function answer(t: TitleView, me: PersonView, ask?: TitleAsk, place?: Place | null): Answer {
  const r = t.request, s = r && say(r), mine = !!r?.by.some((p) => p.id === me.id), others = r?.by.filter((p) => p.id !== me.id).map((p) => p.name) ?? [];
  if (t.goneAt && !r) return { tone: 'need', icon: 'warn', head: 'The file is gone', sub: `It was in the library, but it isn't on the disk any more.${runs(me) ? '' : ` ${boss(t)} can see this.`}` };

  if (held(t) && t.kind === 'series') {
    const gone = those(t, 'missing'), no = absent(t), here = real(t).filter((x) => count(x, 'here')).map((x) => x.number), all = real(t).reduce((n, x) => n + count(x, 'here'), 0);
    const soon = t.next?.airs ? `Episode ${t.next.number} of season ${t.next.season} comes ${when(t.next.airs)}.` : '';
    const way = r && s ? `${r.seasons.length ? cap(seasons(r.seasons)) : r.episodes.length ? many(r.episodes.length, 'episode') : cap(seasons(real(t).map((x) => x.number)))}: ${s.text.toLowerCase()}.` : '';
    if (!here.length) return { tone: 'need', icon: 'warn', head: "movo can't tell which episodes these are", sub: runs(me) ? 'Their names say nothing about a season or an episode. Look at the files below.' : `${boss(t)} can see the files.` };
    const rest = no.length ? `${cap(seasons(no))} ${no.length > 1 ? "aren't" : "isn't"} here.` : 'The rest is here.';
    if (gone.length) return { tone: 'need', icon: 'warn', head: `${many(gone.length, 'episode')} ${gone.length === 1 ? 'is' : 'are'} missing`, sub: way || `${gone.every((e) => e.s === gone[0]!.s) ? `Episode${gone.length > 1 ? 's' : ''} ${span(gone.map((e) => e.n))} of season ${gone[0]!.s}` : `In ${seasons([...new Set(gone.map((e) => e.s))])}`}. ${rest}` };
    const part = those(t, 'onTheWay').filter((e) => here.includes(e.s));
    if (r && s && part.length) return { tone: s.tone, icon: s.icon, head: `${many(part.length, 'missing episode')} ${r.state === 'asked' ? 'asked for' : 'on the way'}`, sub: `${[...new Set(part.map((e) => e.s))].map((x) => { const n = part.filter((e) => e.s === x).map((e) => e.n); return `Episode${n.length > 1 ? 's' : ''} ${span(n)} of season ${x}`; }).join(', ')}: ${s.text.toLowerCase()}. ${rest}` };
    if (no.length || r) return { tone: 'ready', icon: 'checkcircle', head: `${cap(seasons(here))} ${here.length > 1 ? 'are' : 'is'} here`, sub: way || `${cap(seasons(no))} ${no.length > 1 ? "aren't" : "isn't"}. ${soon}` };
    return { tone: 'ready', icon: 'checkcircle', head: t.next ? 'Every episode so far is here' : `All ${all} episodes are here`, sub: place?.next ? `You're at episode ${place.next.number} of season ${place.next.season}. ${t.next?.airs && t.next.season === place.next.season ? `Episode ${t.next.number} comes ${when(t.next.airs)}.` : soon}` : soon };
  }

  // The copy somebody asked for is here a moment before its request is over
  const arrived = r && t.addedAt && new Date(t.addedAt) >= new Date(r.askedAt);
  if (held(t)) return { tone: 'ready', icon: 'checkcircle', head: 'Ready to watch', sub: r && s && !arrived ? `A better copy is on its way. ${s.text}.` : t.copy ? `${t.copy.resolution ? `In ${res(t.copy.resolution)}, with` : 'With'} ${list(t.copy.sound)} sound.` : '' };

  if (r && s) {
    const by = !r.by.length ? '' : mine ? (others.length ? `You and ${list(others)} asked for it.` : 'You asked for it.') : `${list(others)} asked for it.`;
    return { tone: s.tone, icon: s.icon, head: s.text, frames: true, sub: `${by}${r.state === 'asked' ? ` ${runs(me) ? 'You decide.' : `${boss(t)} decides.`}` : r.state === 'downloading' && !r.stuck && r.minutesLeft != null ? ` Ready in ${mins(r.minutesLeft)}.` : ''}` };
  }

  const out = t.released && t.released > new Date().toISOString().slice(0, 10) ? `It comes out ${when(t.released)}. ` : '';
  if (me.role === 'viewer') return { tone: 'off', icon: 'library', head: 'Not in the library', sub: `${out}You can look around and watch. ${boss(t)} can let you ask for titles.` };
  if (out) return { tone: 'off', icon: 'calendar', head: 'Not out yet', sub: `${out}${runs(me) ? 'movo can get it then.' : 'You can ask for it now, and movo gets it then.'}` };
  return { tone: 'off', icon: 'library', head: 'Not in the library yet', sub: found(t, ask) };
}

/** What the indexers have, before anybody asks for it. */
function found(t: TitleView, ask?: TitleAsk) {
  const f = ask?.forecast, n = real(t).length;
  if (!ask || (!f?.offer && ask.looking)) return 'movo is looking at what is out there.';
  if (!f) return ask.needsYes ? 'Ask for it, and movo looks for a copy.' : 'movo can look for a copy.';
  if (!f.offer) return 'No good copy is out there right now. Ask, and movo keeps looking.';
  const p = res(f.offer.facts.resolution), what = t.kind === 'movie' ? `movo found it${p ? ` in ${p}` : ''}, ${gb(f.size)}` : f.short ? `${f.episodes - f.short} of ${many(f.episodes, 'episode')} would take ${gb(f.size)}` : `${n > 1 ? `All ${many(n, 'season')}` : 'It'} would take ${gb(f.size)}`, yes = ask.needsYes ? `, once ${boss(t)} says yes` : '';
  return `${what}.${f.minutes != null ? ` Ready in ${mins(f.minutes)}${yes}.` : ''}`;
}
