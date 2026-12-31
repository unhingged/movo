import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import type { EpisodeView, PlayStart } from '../../api/types';
import { Button, Icon } from '../../kit';
import { titleQuery } from '../catalogue/api';
import { scoreOf } from '../catalogue/Scores';
import { age } from '../catalogue/words';
import { useMore, usePlayTitle } from './api';
import { Cut } from './Cut';
import { mins, time } from './words';

/* What comes from below: the chapters of a film or the episodes of a season in a row, or what this is. */
export type LowName = 'info' | 'eps';
export const wordsOf = (now: PlayStart): [name: LowName | 'next', says: string, key: string][] => [['info', 'Info', 'I'], ...(now.season !== null ? [['eps', 'Episodes', 'E'] as const] : now.chapters.length > 1 ? [['eps', 'Chapters', 'E'] as const] : []), ...(now.next ? [['next', 'Next episode', 'N'] as const] : [])] as [LowName | 'next', string, string][];

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'less';

/** The row begins at the one that is on. The arrows at its ends are for a mouse. */
export function Shelf({ open, children }: { open: boolean; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null), placed = useRef(0), stood = useRef<Element | null>(null), [ends, setEnds] = useState({ left: false, right: false });
  const look = () => { const r = row.current; if (!r) return; const left = r.scrollLeft >= 8, right = r.scrollLeft <= r.scrollWidth - r.clientWidth - 8; setEnds((e) => (e.left === left && e.right === right ? e : { left, right })); };
  useEffect(() => {
    if (!open) return;
    const r = row.current!, eye = new ResizeObserver(look);
    placed.current = 0;
    eye.observe(r); eye.observe(r.firstElementChild!);
    return () => eye.disconnect();
  }, [open]);
  // Once more when the others have come too
  useEffect(() => {
    const r = row.current!, all = r.querySelectorAll<HTMLElement>('.wp-ep'), on = [...all].find((n) => n.hasAttribute('aria-current')) ?? all[0];
    if (!open || !on) return;
    // Asked for the next season: the button is gone, and whoever uses the keys stands at the last episode
    if (stood.current && !stood.current.isConnected && document.activeElement === document.body) all[all.length - 1]!.focus({ preventScroll: true });
    if (placed.current === all.length) return;
    placed.current = all.length;
    r.scrollLeft = Math.max(0, on.offsetLeft - on.offsetWidth - 40);
    on.focus({ preventScroll: true });
  });
  const go = (by: number) => row.current!.scrollBy({ left: by * row.current!.clientWidth * 0.8, behavior: calm() ? 'auto' : 'smooth' });
  return (
    <div className="ww-shelf">
      <div ref={row} className="ww-row" onScroll={look} onFocus={(e) => { stood.current = e.target; }}>{children}</div>
      <button type="button" className="ww-go wn-glass" data-by="-1" aria-label="Earlier ones" tabIndex={-1} hidden={!ends.left} onClick={() => go(-1)}><Icon name="back" /></button>
      <button type="button" className="ww-go wn-glass" data-by="1" aria-label="Later ones" tabIndex={-1} hidden={!ends.right} onClick={() => go(1)}><Icon name="next" /></button>
    </div>
  );
}

export function Chapters({ of: now, at, onPart }: { of: PlayStart; at: number; onPart: (at: number) => void }) {
  const all = now.chapters, here = Math.max(0, all.findLastIndex((c) => c.at <= at));
  return (
    <div className="wp-eps">{all.map((c, i) => (
      <button key={c.at} type="button" className="wp-ep part" aria-current={i === here || undefined} aria-label={`${c.name}, at ${time(c.at)}${i === here ? ', playing' : ''}`} onClick={() => onPart(c.at)}>
        <span className="wp-shot">{now.strip ? <Cut of={now.strip} at={c.at + 30} /> : <i className="ww-nr" aria-hidden="true">{i + 1}</i>}</span><span><b>{c.name}</b><small>{time(c.at)}</small></span>
      </button>
    ))}</div>
  );
}

const Far = ({ part }: { part: number }) => <span className="wa-far" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, part).toFixed(4)})` }} /></span>;

/** The episodes of this season that are here. After them stands the next season, when it isn't here and somebody may ask for it. */
export function Episodes({ of: now, at, onEpisode }: { of: PlayStart; at: number; onEpisode: (e: { season: number; episode: number }) => void }) {
  const id = now.titleId, season = now.season!, mine = usePlayTitle(id, true).data, more = useMore(id, season + 1), later = more.season(season + 1);
  const names = useQuery({ queryKey: ['titles', 'one', id, 'season', season], queryFn: () => api<EpisodeView[]>('GET', `/titles/${encodeURIComponent(id)}/seasons/${season}`) }).data;
  const list = mine?.episodes.filter((e) => e.season === season && e.here) ?? [], all = list.some((e) => e.episode === now.episode) ? list : [{ season, episode: now.episode!, here: true, at: null, length: now.length, watched: false }];
  const asked = !!later?.asked || more.ask.isSuccess, shows = later && later.here === 0 && later.out > 0 && (asked || more.may);
  return (
    <>
      <div className="wp-eps">{all.map((e) => {
        const on = e.episode === now.episode, known = names?.find((x) => x.number === e.episode), name = known?.name || (on && now.episodeName) || `Episode ${e.episode}`, length = on ? now.length : e.length ?? (known?.minutes ?? 0) * 60, is = on ? at : e.at ?? 0, seen = e.watched && !on;
        const says = `Episode ${e.episode}${!length ? '' : is ? `, ${mins(length - is)} left` : `, ${mins(length)}`}`;
        return (
          <button key={e.episode} type="button" className="wp-ep" aria-current={on || undefined} aria-label={`${name}, ${says}${on ? ', playing' : seen ? ', watched' : ''}`} onClick={() => { if (!on) onEpisode(e); }}>
            <span className="wp-shot"><Still id={id} season={season} episode={e.episode} />{is > 0 && !seen && length > 0 && <Far part={is / length} />}</span><span><b>{name}</b><small>{says}</small></span>{seen && <Icon name="check" />}
          </button>
        );
      })}</div>
      {shows && (
        <div className="wp-later"><p><b>{`Season ${season + 1} isn't here yet.`}</b> {asked ? 'You asked for it.' : more.ask.error?.message ?? 'Ask now, and it may be here when you get there.'}</p>{!asked && <Button icon="plus" busy={more.ask.isPending} onClick={() => more.ask.mutate()}>{`Ask for season ${season + 1}`}</Button>}</div>
      )}
    </>
  );
}

/** A picture of the episode, or the wide one of the whole series. */
function Still({ id, season, episode }: { id: string; season: number | null; episode: number | null }) {
  const own = season !== null && episode !== null ? `${season}/${episode}` : null, [broken, setBroken] = useState<string | null>(null), from = own && broken !== own ? own : 'backdrop';
  return <img src={`/api/art/${encodeURIComponent(id)}/${from}`} alt="" loading="lazy" onError={() => { if (own) setBroken(own); }} />;
}

/** What this is: its year, how long it runs, for whom, and what others think of it. And the way back to the beginning. */
export function About({ of: now, open, onFirst }: { of: PlayStart; open: boolean; onFirst: () => void }) {
  const box = useRef<HTMLDivElement>(null), t = useQuery(titleQuery(now.titleId)).data, printed = t?.age && age(t.age);
  const facts = [t?.year && String(t.year), now.length > 0 && mins(now.length), printed && printed[0], t?.genres.join(', ')].filter((x): x is string => !!x), scores = (t?.scores ?? []).filter((s) => s.from !== 'tmdb' || t!.scores.length === 1).slice(0, 3).map(scoreOf);
  useEffect(() => { if (open) box.current!.querySelector('button')?.focus({ preventScroll: true }); }, [open]);
  return (
    <div ref={box} className="wn-about">
      <span className="wp-shot"><Still id={now.titleId} season={now.season} episode={now.episode} /></span>
      <div className="wn-what">
        <p className="wn-facts">{facts.map((f) => <span key={f}>{f}</span>)}</p>
        {t && <p className="wn-say">{t.overview || 'The movie database has no description yet.'}</p>}
        {scores.length > 0 && <p className="wn-scores">{scores.map((s) => <span key={s.name}><b>{s.value}</b> {s.of}<small>{s.name}</small></span>)}</p>}
      </div>
      <Button icon="undo" onClick={onFirst}>From the beginning</Button>
    </div>
  );
}
