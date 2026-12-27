import { useState } from 'react';
import type { EpisodeView, SeasonView, TitleView } from '../../api/types';
import { usePerson } from '../../api/me';
import { Button, Icon, many, say, Slot, Tag } from '../../kit';
import { count, held, real } from './answer';
import { usePlay, useSeason } from './api';
import { date, FromDatabase, when } from './pieces';

const CLASS = { here: 'here', onTheWay: 'way', soon: 'soon', missing: 'gap', none: 'none' } as const;
const name = (s: SeasonView) => (s.number ? `Season ${s.number}` : 'Specials');

function short(s: SeasonView) {
  const here = count(s, 'here');
  return here === s.marks.length ? 'All here' : here ? `${here} of ${s.marks.length} here` : count(s, 'onTheWay') ? 'On its way' : count(s, 'soon') === s.marks.length ? 'Not out yet' : 'Not here';
}

/** Opens where something is going on: a hole, a download, or the season that is running now. */
export const start = (t: TitleView) => ((held(t) && real(t).find((s) => s.marks.some((m) => m === 'missing' || m === 'onTheWay' || m === 'soon'))) || real(t)[0] || t.seasons[0])?.number ?? 1;

const Ticks = ({ of: s, percent }: { of: SeasonView; percent: number }) => (
  <span className={`ti-ticks ${s.marks.length > 24 ? 'many' : ''}`} aria-hidden="true">
    {s.marks.map((m, i) => <i key={i} className={CLASS[m]} style={{ '--i': Math.min(i, 24), '--p': `${m === 'onTheWay' ? percent : 0}%` } as React.CSSProperties} />)}
  </span>
);

export function Seasons({ of: t, season, onSeason }: { of: TitleView; season: number; onSeason: (season: number) => void }) {
  const s = t.seasons.find((x) => x.number === season) ?? t.seasons[0], [all, setAll] = useState(false);
  if (!s) return null;
  const strip = t.seasons.length > 1, choose = (n: number, whole: boolean) => { onSeason(n); setAll(whole); };
  return (
    <section className="group ti-eps" data-k="eps">
      <h2 className="ti-h">{strip ? 'Seasons' : 'Episodes'}</h2>
      {strip && (
        <div className="ti-strip" data-shelf="seasons" role="group" aria-label="Seasons">
          {t.seasons.map((x) => {
            const gone = count(x, 'missing');
            return (
              <button key={x.number} type="button" className="ti-season" data-k={`se-${x.number}`} aria-pressed={x === s} aria-label={`${name(x)}, ${gone ? `${gone} missing` : short(x)}`} onClick={() => choose(x.number, false)} ref={x === s ? show : undefined}>
                <b>{name(x)}</b><Ticks of={x} percent={t.request?.percent ?? 0} /><small className={gone ? 'need' : ''}>{gone ? `${gone} missing` : short(x)}</small>
              </button>
            );
          })}
        </div>
      )}
      <Episodes of={t} season={s} alone={!strip} all={all} onAll={() => choose(s.number, !all)} />
    </section>
  );
}

/** Brings the chosen season into view in the strip, and leaves the page where it is. */
const show = (e: HTMLElement | null) => {
  const strip = e?.parentElement;
  if (e && strip && (e.offsetLeft < strip.scrollLeft || e.offsetLeft + e.offsetWidth > strip.scrollLeft + strip.clientWidth)) strip.scrollLeft = e.offsetLeft - 32;
};

function Episodes({ of: t, season: s, alone, all, onAll }: { of: TitleView; season: SeasonView; alone: boolean; all: boolean; onAll: () => void }) {
  const eps = useSeason(t.id, s.number);
  return (
    <FromDatabase of={eps}>
      {(list) => {
        const years = [...new Set(list.map((e) => e.airs?.slice(0, 4)).filter(Boolean))], long = list.length > 14;
        return (
          <>
            <header><p>{[many(list.length, 'episode'), years.length > 1 ? `${years[0]} to ${years.at(-1)}` : years[0]].filter(Boolean).join(', ')}{alone ? `. ${short(s)}` : ''}</p><Slot name="title-season" titleId={t.id} season={s.number} /></header>
            <div className="rows" key={list[0]?.season} data-k={`list-${list[0]?.season ?? s.number}`}>{(long && !all ? list.slice(0, 12) : list).map((e) => <Episode key={`${e.season}-${e.number}`} of={e} title={t} />)}</div>
            {long && <Button className="ti-all" onClick={onAll}>{all ? 'Show fewer' : `Show all ${list.length} episodes`}</Button>}
          </>
        );
      }}
    </FromDatabase>
  );
}

function Episode({ of: e, title: t }: { of: EpisodeView; title: TitleView }) {
  const [broken, setBroken] = useState(false), me = usePerson(), link = usePlay(t.id, held(t)).data?.link, r = t.request, s = r && say(r), can = e.mark === 'here' && link, k = `e-${e.season}-${e.number}`;
  const time = e.mark === 'soon' ? (e.airs ? `Comes ${when(e.airs)}` : 'No date yet') : [e.airs && date(e.airs), e.minutes && `${e.minutes} min`].filter(Boolean).join(', ');
  const inner = (
    <>
      <span className="ti-still">
        {e.picture && !broken && <img src={`/api/art/${encodeURIComponent(t.id)}/${e.season}/${e.number}`} alt="" loading="lazy" onError={() => setBroken(true)} />}
        <em>{e.number}</em>
        {can && <span className="ti-play"><Icon name="play" /></span>}
      </span>
      <span className="body"><b>{e.name}</b>{time && <small>{time}</small>}</span>
      {e.mark === 'onTheWay' && r && s ? <span className="trail"><Tag tone={s.tone} icon={s.icon}>{r.state === 'downloading' && !r.stuck ? `${Math.round(r.percent)}%` : r.state === 'asked' ? 'Asked' : r.stuck ? 'Delayed' : 'On its way'}</Tag></span>
        : e.mark === 'missing' ? <span className="trail">{me.role === 'viewer' || r ? <Tag tone="need" icon="warn">Missing</Tag> : <Slot name="title-episode" titleId={t.id} season={e.season} number={e.number} />}</span>
        : null}
    </>
  );
  // Jellyfin opens the series. Which episode comes next is something it knows better
  if (can) return <a className="row ti-ep here" data-k={k} href={link} target="_blank" rel="noopener noreferrer" aria-label={`Watch episode ${e.number}, ${e.name}. ${time}`}>{inner}</a>;
  return <div className={`row ti-ep ${CLASS[e.mark]}`} data-k={k}><span className="ti-sr">{`Episode ${e.number}, ${{ here: 'Here', onTheWay: s?.text ?? 'On its way', soon: 'Not out yet', missing: 'Missing', none: 'Not here' }[e.mark]}. `}</span>{inner}</div>;
}
