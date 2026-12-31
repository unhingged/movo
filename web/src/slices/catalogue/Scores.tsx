import { Fragment } from 'react';
import type { Score, ScoreFrom, TitleView } from '../../api/types';
import { many } from '../../kit';

/* What others think of it. The names are words, in no colours of their own, and each score leads to its own page. A number is never made into another
   one, so "8.7 of 10", "73% of critics" and "74 of 100" stay what they are. */
const NAME: Record<ScoreFrom, string> = { imdb: 'IMDb', rottenTomatoes: 'Rotten Tomatoes', metacritic: 'Metacritic', tmdb: 'TMDB' };
const votes = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M votes` : n >= 1000 ? `${Math.round(n / 1000)}K votes` : many(n, 'vote'));

/** "8.7", "of 10", "IMDb" */
export const scoreOf = (s: Score) => ({ name: NAME[s.from], ...(s.from === 'rottenTomatoes' ? { value: `${s.value}%`, of: 'of critics' } : { value: s.outOf === 10 ? s.value.toFixed(1) : String(s.value), of: `of ${s.outOf}` }) });

function One({ of: s }: { of: Score }) {
  const { name, value, of } = scoreOf(s), by = s.from === 'imdb' && s.votes ? votes(s.votes) : '';
  const inner = <><b>{value}<i>{of}</i></b><small>{name}{by && <span>, {by}</span>}</small></>, aloud = `${name}: ${value} ${of}${by && `, ${by}`}`;
  return s.url ? <a className="ti-score" data-k={`sc-${name}`} href={s.url} target="_blank" rel="noopener noreferrer" aria-label={`${aloud}. Opens its page in a new tab`}>{inner}</a> : <span className="ti-score" data-k={`sc-${name}`}>{inner}</span>;
}

export const Scores = ({ of: all }: { of: Score[] }) => (all.length
  ? <div className="ti-scores" role="group" aria-label="Scores"><div>{all.map((s) => <One key={s.from} of={s} />)}</div></div>
  : <p className="ti-scores none">No scores yet</p>);

const Out = ({ to, children }: { to: string; children: string }) => <a href={to} target="_blank" rel="noopener noreferrer">{children}</a>;

/** The words IMDb and OMDb ask for come from the server, with an address in brackets after what it belongs to. */
function Words({ of: text }: { of: string }) {
  const parts = [...text.matchAll(/(^|[.,] )([^(]+?) \((https:\/\/[^)\s]+)\)/g)], last = parts.at(-1);
  return <>{parts.map((m) => <Fragment key={m.index}>{m[1]}<Out to={m[3]!}>{m[2]!}</Out></Fragment>)}{text.slice(last ? last.index + last[0].length : 0)}</>;
}

export function Credits({ of: t }: { of: TitleView }) {
  const all = [...t.scoreCredits.map((c) => <Words key={c} of={c} />), ...(t.trailers.length ? ['Trailers come from YouTube. Nothing is asked there until you press Trailer.'] : [])];
  return all.length > 0 && <p className="ti-credit">{all.map((x, i) => <Fragment key={i}>{i > 0 && ' '}{x}</Fragment>)}</p>;
}
