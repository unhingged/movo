import { usePerson } from '../../api/me';
import type { RequestLine } from '../../api/types';
import { ago, Button, Empty, Frames, Go, Group, list, Load, Page, Row, Status, Tag } from '../../kit';
import { useDo, useLists, useMoving, useUndoable } from './api';
import { Fault, Small } from './lines';
import { asksLeft, cap, pieces } from './words';

export default function Mine() {
  const all = useLists('', 50);
  return (
    <Page title="My requests" light={all.data?.newest ? [all.data.newest, 0.42] : null}>
      <Load of={all}>
        {(l) => l.waiting.count + l.moving.count + l.ready.count + l.declined.count ? (
          <>
            {l.waiting.count > 0 && <Group head="Waiting for approval">{[...l.waiting.lines].reverse().map((r) => <Wait key={r.id} of={r} />)}</Group>}
            <Way lines={l.moving.lines} />
            {l.ready.count > 0 && <Group head="Ready">{l.ready.lines.map((r) => <Mine1 key={r.id} of={r} trail={<Tag tone="ready" icon="play">Ready to watch</Tag>} />)}</Group>}
            {l.declined.count > 0 && <Group head="Declined">{l.declined.lines.map((r) => <Mine1 key={r.id} of={r} sub={r.declinedBecause ? `${l.boss}: ${r.declinedBecause}` : 'No reason was given'} trail={<Tag tone="fail" icon="close">Declined</Tag>} />)}</Group>}
            {asksLeft(l.left) && <p className="rq-text">{asksLeft(l.left)}</p>}
          </>
        ) : <Empty look="room" icon="requests" title="Nothing asked for yet" action={<Button main to="/discover">Find something</Button>}>Find a movie or a series and ask for it. It shows up here, with how far it is.</Empty>}
      </Load>
    </Page>
  );
}

function Way({ lines }: { lines: RequestLine[] }) {
  const now = useMoving(lines);
  return now.length ? <Group head="On its way">{now.map((r) => <Mine1 key={r.id} of={r} trail={<><Frames of={r} /><Status of={r} /></>} />)}</Group> : null;
}

/** "Seasons 1 and 2, with Lili, 3 h ago" */
function useSub(r: RequestLine) {
  const me = usePerson(), others = r.by.filter((p) => p.id !== me.id).map((p) => p.name);
  return cap([pieces(r.seasons, r.episodes), others.length && `with ${list(others)}`, ago(r.askedAt).toLowerCase()].filter(Boolean).join(', '));
}

function Mine1({ of: r, sub, trail }: { of: RequestLine; sub?: string; trail: React.ReactNode }) {
  const usual = useSub(r);
  return <Row className="rq-mine" to={`/title/${r.titleId}`} img={<Small id={r.titleId} title={r.titleName} />} title={r.titleName} sub={sub ?? usual} trail={trail} />;
}

function Wait({ of: r }: { of: RequestLine }) {
  const act = useDo(r.id), say = useUndoable(), sub = useSub(r);
  const back = () => act.mutate({ act: 'cancel', done: () => say(r.by.length > 1 ? `You left the request for ${r.titleName}` : `${r.titleName} was withdrawn`, r.id) });
  return (
    <div className="row rq-mine" data-k={r.id}>
      <Go className="rq-go" to={`/title/${r.titleId}`}><Small id={r.titleId} title={r.titleName} /><span className="body"><b>{r.titleName}</b><small>{act.error ? <Fault of={act.error} /> : sub}</small></span></Go>
      <span className="trail"><Frames of={r} /><Button busy={act.isPending} label={`Withdraw ${r.titleName}`} onClick={back}>Withdraw</Button></span>
    </div>
  );
}
