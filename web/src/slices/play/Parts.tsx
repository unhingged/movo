import { useRef, useState, type ReactNode } from 'react';
import { ago, Button, Go, Icon, many } from '../../kit';
import { calm } from '../../theme';
import { useCarryOn, useMark, useOff, usePlayTitle } from './api';
import { prime } from './film';
import type { CarryOn, EpisodeRef, PlayTitle, TitleKind } from '../../api/types';
import { mins, time, watch } from './words';
import './play.css';

/* What watching adds to other pages: the row on Discover, the buttons and the line on the page of a title, and the ticks on its episodes. */
interface Title { id: string; name: string; kind: TitleKind }

const Far = ({ of }: { of: number }) => <span className="wa-far" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, of).toFixed(4)})` }} /></span>;
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

// ---------- Discover ----------

const rest = (c: CarryOn) => [c.season !== null && `Season ${c.season}, episode ${c.episode}`, c.length ? (c.at ? `${mins(c.length - c.at)} left` : mins(c.length)) : ''].filter(Boolean).join('. ');

/** What somebody has half-watched, right under the large picture. Nothing at all for everybody else. */
export function CarryRow() {
  const all = useCarryOn().data ?? [], shelf = useRef<HTMLDivElement>(null), head = 'Carry on watching';
  const slide = (way: 1 | -1) => {
    const s = shelf.current!, end = s.scrollWidth - s.clientWidth, x = s.scrollLeft;
    s.scrollTo({ left: way < 0 ? (x < 4 ? end : x - s.clientWidth * 0.8) : x > end - 4 ? 0 : x + s.clientWidth * 0.8, behavior: calm() ? 'auto' : 'smooth' });
  };
  if (!all.length) return null;
  return (
    <section className="me-sec wa-gos" data-k="wa-go">
      <header><h2>{head}</h2><span className="me-arrows"><Button round icon="back" label={`${head}, back`} onClick={() => slide(-1)} /><Button round icon="next" label={`${head}, more`} onClick={() => slide(1)} /></span></header>
      <div className="me-shelf" data-shelf="carry" ref={shelf}>{all.map((c) => <One key={c.titleId} of={c} />)}</div>
    </section>
  );
}

function One({ of: c }: { of: CarryOn }) {
  const at = `/api/art/${encodeURIComponent(c.titleId)}`, pictures = [`${at}/backdrop`, ...(c.hasStill ? [`${at}/${c.season}/${c.episode}`] : []), `${at}/poster`], [n, setN] = useState(0), off = useOff(), says = rest(c);
  return (
    <div className="wa-go" data-k={`go-${c.titleId}`}>
      <Go className="wa-watch" to={watch(c.titleId, c)} onClick={prime} aria-label={`${c.at ? 'Carry on with' : 'Watch'} ${c.name}. ${says}`}>
        <span className="wa-shot">{pictures[n] && <img src={pictures[n]} alt="" loading="lazy" onError={() => setN(n + 1)} />}</span><span className="ti-play"><Icon name="play" /></span>{c.at > 0 && !!c.length && <Far of={c.at / c.length} />}
      </Go>
      <Go className="wa-name" to={`/title/${encodeURIComponent(c.titleId)}`} state={{ name: c.name }} aria-label={`About ${c.name}`}><b>{c.name}</b><small>{says}</small></Go>
      <button type="button" className="wa-off" aria-label={`Take ${c.name} off this row`} title="Take it off this row" onClick={() => off.mutate(c)}><span><Icon name="close" /></span></button>
    </div>
  );
}

// ---------- The page of a title ----------

/** Nobody has seen anything of it yet. */
const fresh = (p: PlayTitle) => p.at === null && !p.watched && !p.episodes.some((e) => e.watched);
/** The first one that is here, for somebody who begins again. */
const first = (p: PlayTitle) => p.episodes.find((e) => e.here && e.season > 0) ?? p.episodes.find((e) => e.here);
const over = (p: PlayTitle) => p.at === null && !p.next && (p.watched || p.episodes.some((e) => e.watched));

const verb = (p: PlayTitle | undefined) => (!p ? 'Watch' : p.at !== null && p.length ? `Carry on, ${mins(p.length - p.at)} left` : p.at !== null ? 'Carry on' : over(p) ? 'Watch again' : p.next && !fresh(p) ? `Watch episode ${p.next.episode}` : 'Watch');

/** The first button of a title that is here, for a place where there is room for one only.
 *  from: the episode somebody is at in another app, as long as they have watched nothing of this here. */
export function WatchButton({ of: t, from }: { of: Title; from?: EpisodeRef | null }) {
  const p = usePlayTitle(t.id, true).data, there = p && from && fresh(p) ? p.episodes.find((e) => e.here && e.season === from.season && e.episode === from.number) : undefined;
  const one = there ?? (p && (p.next ?? (over(p) ? first(p) : null))), says = there ? `Watch episode ${there.episode}` : verb(p);
  return <Button main icon="play" to={watch(t.id, one, p && over(p) ? 0 : undefined)} onClick={prime} label={`${says}. ${t.name}${one ? `, season ${one.season}, episode ${one.episode}` : ''}`}>{says}</Button>;
}

/** All of them, for the page of a title: go on, begin again, what children there are, and the tick. Draw it inside <div className="acts ti-acts wa-acts">. */
export function WatchActs({ of: t, from, children }: { of: Title; from?: EpisodeRef | null; children?: ReactNode }) {
  const p = usePlayTitle(t.id, true).data, mark = useMark(t.id), series = t.kind === 'series', here = p?.episodes.filter((e) => e.here) ?? [], all = !!p && (series ? here.length > 0 && here.every((e) => e.watched) : p.watched), name = series ? 'Mark all as watched' : 'Mark as watched';
  return (
    <>
      <div className="wa-main"><WatchButton of={t} from={from} />{!!p?.at && !!p.length && <Far of={p.at / p.length} />}</div>
      {!!p?.at && <Button to={watch(t.id, p.next, 0)} onClick={prime}>From the start</Button>}
      {children}
      {p && <button type="button" className={`b round wa-seen ${mark.isPending ? 'busy' : ''}`} aria-pressed={all} aria-label={name} title={all ? 'Watched' : name} disabled={mark.isPending} onClick={() => mark.mutate({ mark: { on: !all }, what: t.name })}>{mark.isPending ? <i className="spin" /> : <Icon name="check" />}</button>}
    </>
  );
}

/** What the page says first, for somebody who has begun with it: { head, sub }, or null when there is nothing to say. */
export function useStop(id: string, here: boolean): { head: string; sub: string } | null {
  const p = usePlayTitle(id, here).data, c = useCarryOn().data?.find((x) => x.titleId === id);
  if (!here || !p) return null;
  const of = p.length ? ` of ${time(p.length)}` : '';
  if (p.at !== null) return { head: c ? `You stopped ${low(ago(c.watchedAt))}` : 'You stopped in the middle', sub: `${p.next ? `Season ${p.next.season}, episode ${p.next.episode}, at` : 'At'} ${time(p.at)}${of}.` };
  if (over(p)) return p.waits ? { head: 'You have watched all that is here', sub: `Season ${p.waits.season}, episode ${p.waits.number} comes next.` } : { head: 'You have watched it', sub: '' };
  return p.next && !fresh(p) ? { head: `Next is episode ${p.next.episode}`, sub: [p.next.name, p.next.length && mins(p.next.length)].filter(Boolean).join(', ') + (p.next.name || p.next.length ? '.' : '') } : null;
}

/** Where somebody is in one episode. next: this is the one they would watch now. */
export function useEpisode(id: string, here: boolean, season: number, episode: number) {
  const p = usePlayTitle(id, here).data, e = p?.episodes.find((x) => x.season === season && x.episode === episode), next = !!p?.next && !fresh(p) && p.next.season === season && p.next.episode === episode, left = e?.at && e.length ? `${mins(e.length - e.at)} left` : '';
  return { known: !!e?.here, seen: !!e?.watched, next, percent: e?.at && e.length ? Math.round((e.at / e.length) * 100) : 0, left };
}

/** Lies over the row of an episode, so the whole row plays it. The tick stands beside it. */
export function EpisodePlay({ id, season, episode, name, says, left, seen, onMark }: { id: string; season: number; episode: number; name: string; says: string; left: string; seen: boolean; onMark?: () => void }) {
  const mark = useMark(id);
  return (
    <>
      <Go className="wa-over" to={watch(id, { season, episode })} onClick={prime} aria-label={`${left ? 'Carry on with' : 'Watch'} episode ${episode}, ${name}. ${left || says}${seen ? '. Watched' : ''}`} />
      <button type="button" className="wa-tick" aria-pressed={seen} aria-label={`Episode ${episode} is watched`} title={seen ? 'Watched' : 'Mark as watched'} disabled={mark.isPending} onClick={() => { onMark?.(); mark.mutate({ mark: { on: !seen, season, episode }, what: `Episode ${episode}` }); }}><span><Icon name="check" /></span></button>
    </>
  );
}

/** For the head of a season. */
export function SeasonTick({ id, here, season, onMark }: { id: string; here: boolean; season: number; onMark?: () => void }) {
  const p = usePlayTitle(id, here).data, mark = useMark(id), all = p?.episodes.filter((e) => e.here && e.season === season) ?? [], done = all.every((e) => e.watched);
  if (!all.length) return null;
  return <button type="button" className={`b wa-all wa-seen ${mark.isPending ? 'busy' : ''}`} aria-pressed={done} disabled={mark.isPending} onClick={() => { onMark?.(); mark.mutate({ mark: { on: !done, season }, what: season ? `Season ${season}` : many(all.length, 'special') }); }}>{mark.isPending ? <i className="spin" /> : <Icon name="check" />}<span>{done ? `Season ${season} is watched` : `Mark season ${season} as watched`}</span></button>;
}
