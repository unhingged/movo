import { useState } from 'react';
import { problem } from '../../api/client';
import { runs, usePerson } from '../../api/me';
import type { TitleAsk } from '../../api/types';
import { Button, Field, Icon, list, many, Note, Poster, say as saying, Sheet, Tag } from '../../kit';
import { useTitleView } from '../catalogue/api';
import { length, Rating } from '../catalogue/pieces';
import { useAskFor, useUndoable } from './api';
import { asksLeft, cap, freesUp, on } from './words';

/** Asking for a movie or for seasons. Whoever runs movo just gets it. */
export function AskFor({ t, chosen, onClose }: { t: TitleAsk; chosen?: number[]; onClose: () => void }) {
  const admin = runs(usePerson()), r = t.request, join = !!r && !t.mine, series = t.kind === 'series', all = t.seasons.filter((s) => s.number > 0), has = (n: number) => !!r && (r.seasons.includes(n) || r.episodes.some((e) => e.season === n));
  const can = all.filter((s) => !s.here && !has(s.number) && !s.asked).map((s) => s.number);
  const [want, setWant] = useState(chosen?.filter((n) => can.includes(n)) ?? can), [quality, setQuality] = useState(t.choices?.default ?? ''), ask = useAskFor(), say = useUndoable();
  const some = can.filter((n) => want.includes(n)), full = some.length === can.length, wrong = ['seasons', 'qualityId', undefined].map((f) => problem(ask.error, f)).find(Boolean);
  const none = !r && t.left.count === 0 && !admin, mine = !!r && t.mine, every = series && !can.length && !join, stop = none || mine || every;
  const send = () => ask.mutate({ ask: { titleId: t.titleId, seasons: series ? [...new Set([...(join ? r!.seasons : []), ...some])] : null, episodes: series && join ? r!.episodes : null, qualityId: admin && !r && quality !== t.choices?.default ? quality : null },
    done: (a) => { onClose(); say(join ? `You joined the request for ${t.titleName}` : a.outcome === 'started' ? `movo ${t.comes ? 'waits' : 'is looking'} for ${t.titleName}` : a.outcome === 'already' ? 'This was asked for already' : `${t.boss} hears about ${t.titleName}`, a.requestId); } });

  const text = join ? `${list(r!.by.map((p) => p.name)) || 'Somebody'} already asked for ${series ? 'some of this' : 'this'}. Join, and you both hear when it's ready.${t.left.limit ? " Joining doesn't use up a request." : ''}`
    : t.comes ? `It comes out ${on(t.comes)}. ${t.needsYes ? `${t.boss} decides, and movo gets it then.` : 'movo gets it then and tells you.'}`
      : t.needsYes ? `${t.boss} gets a message and decides. You hear back either way.` : "No approval needed. movo starts looking right away and tells you when it's ready.";
  const left = !join && !admin && t.left.count != null ? ` ${series ? 'This counts as one request, however many seasons. ' : ''}${asksLeft(t.left)}` : '';
  return (
    <Sheet title={admin ? 'Get it' : 'Ask for it'} onClose={onClose} main={stop ? undefined : { label: join ? 'Join' : admin ? 'Get it' : 'Ask', busy: ask.isPending, disabled: series && !join && !some.length, onClick: send }}>
      <div className="rq-ask"><Poster id={t.titleId} title={t.titleName} size="m" quiet /><div><b>{t.titleName}</b><Facts t={t} /></div></div>
      {wrong && <Note tone="fail" title={wrong} />}
      {mine ? <Note tone={saying(r!).tone} title="You already asked for this">{saying(r!).text}. You hear when it's ready.</Note>
        : every ? <Note tone="ready" title="Every season is here">There is nothing left to ask for.</Note>
          : none ? <Note tone="need" title={`No requests left this ${t.left.limit?.per}`}>You can ask for {many(t.left.limit?.count ?? 0, 'title')} a {t.left.limit?.per}.{freesUp(t.left)} You can still join a request somebody else made.</Note>
            : <p className="rq-text">{text}{left}</p>}
      {series && !stop && (
        <section className="group rq-seasons">
          <header><h2>Seasons</h2>{can.length > 1 && <Button plain onClick={() => setWant(full ? [] : can)}>{full ? 'Choose none' : 'Choose all'}</Button>}</header>
          <div className="rows">
            {all.map(({ number: n, ...s }) => {
              const here = s.here > 0, off = here || has(n) || s.asked, tick = off || want.includes(n);
              return (
                <button key={n} type="button" className="row" data-k={`s${n}`} role="checkbox" aria-checked={tick} disabled={off} onClick={() => setWant(tick ? want.filter((x) => x !== n) : [...want, n])}>
                  <span className={`me-tick rq-tick ${tick ? 'on' : ''}`}>{tick && <Icon name="check" />}</span>
                  <span className="body"><b>Season {n}</b><small>{many(s.episodes, 'episode')}</small></span>
                  {here ? <Tag tone="ready">Already here</Tag> : off ? <Tag>Asked for</Tag> : null}
                </button>
              );
            })}
          </div>
        </section>
      )}
      {admin && !join && !stop && t.choices && t.choices.all.length > 1 && <Field label="Quality" value={quality} onChange={setQuality} options={t.choices.all.map((q) => [q.id, q.name])} help={cap(t.choices.all.find((q) => q.id === quality)?.text ?? '')} />}
    </Sheet>
  );
}

function Facts({ t }: { t: TitleAsk }) {
  const v = useTitleView(t.titleId).data, n = t.seasons.filter((s) => s.number > 0).length;
  return (
    <p className="me-facts">
      {t.year && <span>{t.year}</span>}
      {(n > 0 || v?.minutes) && <span>{n ? many(n, 'season') : length(v!.minutes!)}</span>}
      {!!v?.genres.length && <span>{v.genres.join(', ')}</span>}
      {v?.rating != null && <Rating of={v.rating} />}
    </p>
  );
}
