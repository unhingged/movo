import { useState } from 'react';
import { problem } from '../../api/client';
import type { TitleLanguage, TitleSubtitles } from '../../api/types';
import { Button, Icon, many, Note, Seg, Tag } from '../../kit';
import { useSeason } from '../catalogue/api';
import { useLook } from './api';
import { Others } from './All';
import { End } from './pieces';
import { useOpenWindow } from './window';
import { got, state, type Seen } from './words';

/** The episodes of a series in one language. Each one counts, because the service hands them out one at a time. */
export function Eps({ of: t, lang: { language: l, pieces }, seen: s }: { of: TitleSubtitles; lang: TitleLanguage; seen: Seen }) {
  const open = useOpenWindow(), look = useLook(t), seasons = [...new Set(pieces.map((p) => p.season!))], [picked, setPicked] = useState<number>(), at = picked ?? pieces.find((p) => !got(p) || p.state === 'wrong')?.season ?? seasons[0]!, names = useSeason(t.titleId, at).data;
  const list = pieces.filter((p) => p.season === at), gone = list.filter((p) => !got(p) && p.state !== 'notNeeded'), busy = list.some((p) => p.state === 'looking'), left = s.view.left, n = Math.min(gone.length, left ?? gone.length), go = gone.length > 0 && !s.viewer && ((s.view.service === 'fine' && n > 0) || busy);
  return (
    <>
      {problem(look.error) && <Note tone="fail" title={problem(look.error)} />}
      {seasons.length > 1 && <div className="sb-seasons"><Seg label="Season" items={seasons.map((x) => [String(x), seasons.length > 3 ? String(x) : `Season ${x}`])} value={String(at)} onChange={(x) => setPicked(Number(x))} /></div>}
      <div className="sb-sum">
        <p><b>{gone.length ? `${many(gone.length, 'episode')} without` : 'Every episode has them'}</b><span>{gone.length ? `${list.length - gone.length} of ${list.length} in season ${at} are here` : `Season ${at}, ${many(list.length, 'episode')}`}</span></p>
        {go && <Button icon={busy ? undefined : 'search'} busy={busy || look.isPending} onClick={() => look.mutate({ lang: l, season: at, episodes: null })}>{busy ? 'Looking' : n === 1 ? 'Get it' : n === 2 && gone.length === 2 ? 'Get both' : `Get ${n}`}</Button>}
      </div>
      <div className="rows sb-eps">
        {list.map((p) => {
          const y = state(p, l.name, s), fine = got(p) && p.state !== 'wrong';
          return (
            <button key={p.episode} type="button" className="row" data-k={`q-${p.season}-${p.episode}`} onClick={() => open({ on: 'one', lang: l.code, spot: { season: p.season!, episode: p.episode! } })}>
              <span className="sb-n" aria-hidden="true">{p.episode}</span><span className="body"><b>{names?.find((e) => e.number === p.episode)?.name ?? `Episode ${p.episode}`}</b>{!fine && <small>{y.sub}</small>}</span>
              <span className="trail">{fine ? <span className="sb-ok"><Icon name="check" label="Here" /></span> : <Tag tone={y.tone} icon={y.icon}>{y.word}</Tag>}</span>
            </button>
          );
        })}
      </div>
      {go && !busy && <End>Each episode counts as 1{left == null ? '' : ` of the ${left} left today`}.{gone.length > n && ' movo gets the rest on the next days.'}</End>}
      <Others of={t} />
    </>
  );
}
