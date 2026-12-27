import { useState } from 'react';
import { problem } from '../../api/client';
import type { AskSeason, Forecast, RequestPage, RequestWish, SeasonPick } from '../../api/types';
import { Button, Icon, list, many } from '../../kit';
import { useChange, useEpisodes, type Change } from './api';
import { Place, type View } from './view';
import { clock, day, effect, minutes, tonight } from './words';

// ---------- One choice, with what each answer gets under its name ----------

function Pills<T extends string>({ label, value, items, onChange }: { label: string; value: T; items: [value: T, name: string, sub?: string, none?: boolean][]; onChange: (v: T) => void }) {
  // When nothing fits whatever is pressed, saying so under each one is noise
  const dead = items.every((x) => x[3]);
  return (
    <div className="seg rb-seg" role="group" aria-label={label}>
      {items.map(([v, name, sub, none]) => <button key={v} type="button" aria-pressed={v === value} className={none && !dead ? 'none' : ''} onClick={() => onChange(v)}><b>{name}</b>{sub && !dead && <small className="num">{sub}</small>}</button>)}
    </div>
  );
}

const Line = ({ label, bad, children }: { label: string; bad?: string; children: React.ReactNode }) => (
  <div className={`rb-line ${bad ? 'bad' : ''}`} data-k={`l-${label}`}><span className="rb-name">{label}</span><div className="rb-ctl">{children}{bad && <p className="rb-bad"><Icon name="warn" /><span>{bad}</span></p>}</div></div>
);

const Menu = ({ label, value, items, onChange }: { label: string; value: string; items: [string, string][]; onChange: (v: string) => void }) => (
  <span className="rq-pick"><select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{items.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select><Icon name="updown" /></span>
);

const last = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

/** Somebody changed what was asked for. The folder is nothing the one who asked would notice. */
export const differs = (p: RequestPage) => p.request.state === 'asked' && !!p.was && JSON.stringify({ ...p.was, folderId: null }) !== JSON.stringify({ ...p.wish, folderId: null });

export function Choices(v: View) {
  const { p, admin, pick, changed, run, act } = v, r = p.request, w = p.wish, change = useChange(r.id), quality = w.qualityId ?? p.choices.default, name = (id: string) => p.choices.all.find((q) => q.id === id)?.name ?? id;
  const set = (k: string, c: Change) => { changed(k); change.mutate(c); };
  const says = (f?: Forecast): [string?, boolean?] => (f && p.look.found ? [effect(f, admin), !f.offer] : []);
  const nothing = !!p.gets && !p.gets.offer && p.gets.found > 0, first = fixes(v)[0], bad = !nothing ? '' : first && !first.qualityId ? 'sound' : 'quality';
  // English last: nearly every release has it, so the others are what somebody looks for
  const sounds = [...p.choices.languages].sort((a, b) => Number(a === 'English') - Number(b === 'English'));
  const why = `None of the ${p.look.found} found ${w.languages.length ? `has ${list(w.languages)} sound and fits` : 'fits'} "${name(quality)}".`;
  // When it would be ready, if it started then. movo knows that once it has seen how fast the internet here is
  const m = pick ? minutes(pick.size, p.speed) : p.gets?.minutes ?? null, by = (at: number, plain: string) => (m ? `ready by ${clock(at + m * 60_000)}` : plain);
  const night = r.holdUntil && w.start === 'tonight' ? Date.parse(r.holdUntil) : tonight();
  const start = (to: string) => { if (to === 'now' && r.holdUntil) run('start'); else set('when', { start: to as 'now' | 'tonight' }); };
  const wrong = problem(change.error) ?? problem(change.error, 'seasons') ?? problem(change.error, 'qualityId') ?? problem(change.error, 'languages') ?? problem(change.error, 'folderId');
  const differ = differs(p);

  return (
    <section className="rb-req">
      <header><h2>{admin ? 'The request' : 'Your request'}</h2>{differ && <Button plain icon="undo" busy={act.isPending && act.variables.act === 'reset'} onClick={() => { changed(''); run('reset'); }}>Back to what was asked</Button>}</header>
      {wrong && <p className="rb-bad" role="alert"><Icon name="warn" /><span>{wrong}</span></p>}
      <div className="rows">
        {r.kind === 'series' && <Line label="Seasons"><Seasons p={p} onChange={(...picks) => set('seasons', { picks })} /></Line>}
        <Line label="Quality" bad={bad === 'quality' ? why : undefined}>
          <Pills label="Quality" value={quality} items={p.choices.all.map((q) => [q.id, q.name, ...says(p.qualities.find((x) => x.qualityId === q.id)?.forecast)])} onChange={(q) => set('quality', { qualityId: q === p.choices.default ? '' : q })} />
        </Line>
        {p.choices.languages.length > 1 && (
          <Line label="Sound" bad={bad === 'sound' ? why : undefined}>
            {p.choices.languages.length > 3 ? <Menu label="Sound" value={w.languages[0] ?? ''} items={[['', 'Any you use'], ...sounds.map((l): [string, string] => [l, l])]} onChange={(l) => set('sound', { languages: l ? [l] : [] })} />
              : <Pills label="Sound" value={w.languages[0] ?? ''} items={['', ...sounds].map((l) => [l, l || 'Any', ...says(p.languages.find((x) => (x.language ?? '') === l)?.forecast)])} onChange={(l) => set('sound', { languages: l ? [l] : [] })} />}
          </Line>
        )}
        {admin && (
          <Line label="Start" bad={problem(change.error, 'startAt')}>
            <Pills label="Start" value={w.start} items={[['now', p.comes ? 'When it is out' : 'Right away', p.comes ? day(p.comes) : by(Date.now(), 'at once')], ['tonight', 'Tonight', by(night, 'at 1:00')]]} onChange={start} />
          </Line>
        )}
        {admin && p.folders.length > 0 && (
          <Line label="Folder">
            <div className="rb-into"><Menu label="Folder" value={w.folderId ?? ''} items={[['', 'movo chooses'], ...p.folders.map((f): [string, string] => [f.id, last(f.path)])]} onChange={(f) => set('folder', { folderId: f })} />{p.goes && <Place path={p.goes} />}</div>
          </Line>
        )}
      </div>
    </section>
  );
}

/** What to give up when nothing fits. The choice that was changed last comes first. */
export const fixes = ({ p, last: k }: View) => [...p.fixes].sort((a, b) => Number(k === 'sound' && !b.qualityId) - Number(k === 'sound' && !a.qualityId) || Number(k === 'quality' && !!b.qualityId) - Number(k === 'quality' && !!a.qualityId));

// ---------- Seasons and episodes ----------

export const whole = (s: AskSeason) => s.here > 0 && s.here >= s.episodes;

function Seasons({ p, onChange }: { p: RequestPage; onChange: (...picks: SeasonPick[]) => void }) {
  const [open, setOpen] = useState(false), w = p.wish, all = p.seasons.filter((s) => s.number > 0 || w.seasons.includes(0)), of = (n: number) => w.episodes.filter((e) => e.season === n), on = (n: number) => w.seasons.includes(n) || of(n).length > 0;
  const chosen = all.filter((s) => on(s.number)), count = chosen.reduce((n, s) => n + (of(s.number).length || s.episodes - s.here), 0), free = all.filter((s) => !whole(s) && !on(s.number) && s.number > 0);
  const flip = (s: AskSeason) => onChange({ season: s.number, episodes: on(s.number) ? [] : null });
  return (
    <>
      <div className="rb-seasons" role="group" aria-label="Seasons">
        {all.map((s) => {
          const some = of(s.number).length, eps = many(s.episodes, 'episode'), sub = some ? `${some} of ${s.episodes}` : !s.out && s.airs ? `Out ${day(s.airs)}` : eps;
          return whole(s) ? <span key={s.number} className="rb-s here"><Icon name="check" /><b className="num"><span>Season </span>{s.number}</b><small>Here already</small></span>
            // The last one stays: a request for nothing is a declined request
            : <button key={s.number} type="button" className="rb-s" aria-pressed={on(s.number)} disabled={on(s.number) && chosen.length === 1} aria-label={`Season ${s.number}, ${some ? `${some} of ` : ''}${eps}`} onClick={() => flip(s)}><i><Icon name="check" /></i><b className="num">{s.number || 'Specials'}</b><small className="num">{sub}</small></button>;
        })}
      </div>
      <div className="rb-more">
        <span className="num">{many(count, 'episode')}</span>
        <Button plain onClick={() => setOpen(!open)}>{open ? 'Close episodes' : 'Pick episodes'}</Button>
        {free.length > 0 && <Button plain onClick={() => onChange(...free.map((s) => ({ season: s.number, episodes: null })))}>All seasons</Button>}
      </div>
      {open && chosen.map((s) => <Episodes key={s.number} titleId={p.request.titleId} season={s.number} value={w} onChange={onChange} />)}
    </>
  );
}

/** Single episodes of one season, each a small button with its number. */
function Episodes({ titleId, season, value: w, onChange }: { titleId: string; season: number; value: RequestWish; onChange: (pick: SeasonPick) => void }) {
  const eps = useEpisodes(titleId, season), can = eps.data?.filter((e) => !e.here).map((e) => e.number) ?? [], some = w.episodes.filter((e) => e.season === season).map((e) => e.number), now = w.seasons.includes(season) ? can : some;
  const flip = (n: number) => {
    const next = now.includes(n) ? now.filter((x) => x !== n) : [...now, n].sort((a, b) => a - b);
    // Nothing left to ask for would be another thing than asking for less
    if (next.length || w.episodes.some((e) => e.season !== season) || w.seasons.some((s) => s !== season)) onChange({ season, episodes: next.length === can.length ? null : next });
  };
  return (
    <div className="rb-eps" data-k={`eps-${season}`} role="group" aria-label={`Episodes of season ${season}`}>
      <small>Season {season}</small>
      {eps.error ? <p className="rb-bad"><Icon name="warn" /><span>{problem(eps.error) ?? 'The episodes didn\'t load.'}</span></p> : (
        <div>{(eps.data ?? []).map((e) => { const says = `${e.name}${e.here ? ', here already' : !e.out && e.airs ? `, out ${day(e.airs)}` : ''}`; return <button key={e.number} type="button" className={`num ${e.here ? 'here' : ''}`} disabled={e.here} aria-pressed={now.includes(e.number)} title={says} aria-label={`Season ${season}, episode ${e.number}${says && `, ${says.replace(/^, /, '')}`}`} onClick={() => flip(e.number)}>{e.number}</button>; })}</div>
      )}
    </div>
  );
}

// ---------- Afterwards: the same lines, without the controls ----------

export function Summary({ p, admin }: View) {
  const r = p.request, w = p.wish, done = r.state === 'ready', count = p.seasons.filter((s) => w.seasons.includes(s.number)).reduce((n, s) => n + s.episodes, 0) + w.episodes.length;
  const partly = [...new Set(w.episodes.map((e) => e.season))], seasons = [...new Set([...w.seasons, ...partly])].sort((a, b) => a - b);
  return (
    <section className="rb-req">
      <header><h2>What was asked for</h2></header>
      <div className="rows">
        {r.kind === 'series' && <Line label="Seasons"><b>{list(seasons.map((n) => (n ? String(n) : 'Specials')))}</b><small>{partly.length ? `${count} chosen episodes` : many(count, 'episode')}</small></Line>}
        <Line label="Quality"><b>{p.choices.all.find((q) => q.id === (w.qualityId ?? p.choices.default))?.name ?? 'As in settings'}</b></Line>
        <Line label="Sound"><b>{list(w.languages.length ? w.languages : p.choices.languages).replace(' and ', ' or ')}</b></Line>
        {admin && p.goes && r.state !== 'declined' && <Line label={done ? 'It is in' : 'It goes to'}><Place path={p.goes} /></Line>}
        {p.followed && <Line label="Then"><b>Every new episode</b><small>movo gets each one when it's out</small></Line>}
      </div>
    </section>
  );
}
