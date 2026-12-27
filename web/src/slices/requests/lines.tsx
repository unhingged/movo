import { useState, type ReactNode } from 'react';
import type { RequestLine } from '../../api/types';
import { ago, Button, Frames, Go, Icon, list, Poster, Row, Status } from '../../kit';
import { failed, requestPath, useDo, useUndoable } from './api';
import { Decline } from './Decline';
import { cap, names, pieces, what } from './words';
import './requests.css';

/** A row that has buttons, so it can't be one itself. */
export const Line = ({ k, img, title, sub, to, acts }: { k: string; img: ReactNode; title: string; sub: ReactNode; to?: string; acts?: ReactNode }) => (
  <div className="row rq-line" data-k={k}>
    {img}
    <span className="body">{to ? <Go className="rq-open" to={to}>{title}</Go> : <b>{title}</b>}<small>{sub}</small></span>
    {acts && <span className="rq-acts">{acts}</span>}
  </div>
);
/** In a row, in the place of its second line. */
export const Fault = ({ of }: { of: unknown }) => <span className="rq-fault" role="alert">{failed(of)}</span>;
export const Small = ({ id, title }: { id: string; title: string }) => <Poster id={id} title={title} size="s" quiet />;

/** Somebody waits for a yes: for all of it, or for more of a series that is on its way. */
export function Asking({ of: r }: { of: RequestLine }) {
  const act = useDo(r.id), say = useUndoable(), [no, setNo] = useState(false), more = r.state === 'asked' ? null : r.more, by = more?.by ?? r.by, part = more ? cap(pieces(more.seasons, more.episodes)) : what(r);
  const yes = () => act.mutate({ act: 'approve', done: () => say(`Approved. ${list(by.map((p) => p.name)) || 'Everybody'} will hear about it.`, r.id) });
  return (
    <>
      <Line k={more ? `${r.id}-more` : r.id} img={<Small id={r.titleId} title={r.titleName} />} title={r.titleName} to={requestPath(r.id)} sub={act.error ? <Fault of={act.error} /> : `${names(by)}, ${ago(more?.at ?? r.askedAt).toLowerCase()}. ${more ? `${part} too` : part}`}
        acts={<><Button label={`Decline ${r.titleName}`} onClick={() => setNo(true)}>Decline</Button><Button icon="check" label={`Approve ${r.titleName}`} tick busy={act.isPending} onClick={yes}>Approve</Button></>} />
      {no && <Decline id={r.id} title={r.titleName} by={by} onClose={() => setNo(false)} />}
    </>
  );
}

/** A request on its way, or done. */
export const Moving = ({ of: r }: { of: RequestLine }) => (
  <Row k={r.id} className="rq-move" to={requestPath(r.id)} img={<Small id={r.titleId} title={r.titleName} />} title={r.titleName}
    sub={[names(r.by), r.kind === 'series' && what(r).toLowerCase()].filter(Boolean).join(', ')} trail={<><Frames of={r} /><Status of={r} /></>} />
);

export const Calm = ({ title, children }: { title: string; children: ReactNode }) => <div className="rq-calm"><Icon name="checkcircle" /><div><b>{title}</b><p>{children}</p></div></div>;

/** One of several, as in a list of radio buttons. */
export const Choice = ({ on, title, sub, tick, onClick }: { on: boolean; title: ReactNode; sub?: ReactNode; tick?: boolean; onClick: () => void }) => (
  <button type="button" className={`row rq-radio ${tick ? 'rq-thick' : ''}`} role="radio" aria-checked={on} onClick={onClick}><span className="body"><b>{title}</b>{sub && <small>{sub}</small>}</span><Icon name="check" /></button>
);
