import { Navigate, useSearchParams } from 'react-router';
import { useState } from 'react';
import { runs, usePerson } from '../../api/me';
import type { RequestGroup, RequestLists } from '../../api/types';
import { Button, Empty, Group, Icon, Load, Page, Seg } from '../../kit';
import { useAsking, useLists, useMoving } from './api';
import { Asking, Moving } from './lines';

type Show = 'all' | 'waiting' | 'moving' | 'done';
const SHOW: [Show, string][] = [['all', 'All'], ['waiting', 'Waiting'], ['moving', 'On its way'], ['done', 'Finished']];
const STEP = 50;

export default function Requests() {
  const me = usePerson();
  // Other pages lead everybody here
  if (!runs(me)) return <Navigate to={me.role === 'member' ? '/mine' : '/discover'} replace />;
  return <Everybody />;
}

function Everybody() {
  const [at, go] = useSearchParams(), who = at.get('who') ?? '', show = (SHOW.find(([k]) => k === at.get('show'))?.[0] ?? 'all'), [take, setTake] = useState(STEP), lists = useLists(who, take), people = useAsking().data?.filter((p) => p.role !== 'viewer') ?? [];
  const set = (k: string, v: string) => go((p) => { if (v && v !== 'all') p.set(k, v); else p.delete(k); return p; }, { replace: true });
  return (
    <Page title="Requests" light={lists.data?.newest ? [lists.data.newest, 0.42] : null}>
      <Load of={lists}>
        {(l) => {
          const none = !(l.waiting.count + l.moving.count + l.ready.count + l.declined.count), any = show === 'all' ? !none : show === 'waiting' ? l.waiting.count + l.moving.lines.filter((r) => r.more).length > 0 : show === 'moving' ? l.moving.count > 0 : l.ready.count + l.declined.count > 0;
          if (none && !who) return <Empty look="room" icon="requests" title="No requests yet" action={<Button main to="/people">Invite someone</Button>}>When somebody in the household asks for a title, it shows up here.</Empty>;
          return (
            <>
              <div className="rq-filter">
                <Seg label="Which requests" items={SHOW} value={show} onChange={(v) => set('show', v)} />
                {people.length > 1 && <span className="rq-pick"><select aria-label="Whose requests" value={who} onChange={(e) => set('who', e.target.value)}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><Icon name="updown" /></span>}
              </div>
              {any ? <Lists of={l} show={show} more={() => setTake(take + STEP * 2)} busy={lists.isPlaceholderData} /> : <Empty look="strip" icon="filter" title="Nothing here" action={<Button onClick={() => go({}, { replace: true })}>Show all</Button>}>No request fits this filter.</Empty>}
            </>
          );
        }}
      </Load>
    </Page>
  );
}

function Lists({ of: l, show, more, busy }: { of: RequestLists; show: Show; more: () => void; busy: boolean }) {
  const moving = useMoving(l.moving.lines), over = { count: l.ready.count + l.declined.count, lines: [...l.ready.lines, ...l.declined.lines].sort((a, b) => b.askedAt.localeCompare(a.askedAt)) }, added = l.moving.lines.filter((r) => r.more), on = (k: Show) => show === 'all' || show === k;
  // Of a long list there is only a part here
  const rest = (g: RequestGroup) => g.count > g.lines.length && <div className="rq-rest"><Button busy={busy} onClick={more}>Show more</Button><span className="soft">{g.lines.length} of {g.count.toLocaleString('en-US')}</span></div>;
  return (
    <>
      {on('waiting') && l.waiting.count + added.length > 0 && <><Group head="Waiting for you" foot="They hear back as soon as you decide.">{l.waiting.lines.map((r) => <Asking key={r.id} of={r} />)}{added.map((r) => <Asking key={r.id} of={r} />)}</Group>{rest(l.waiting)}</>}
      {on('moving') && l.moving.count > 0 && <><Group head="On its way">{moving.map((r) => <Moving key={r.id} of={r} />)}</Group>{rest(l.moving)}</>}
      {on('done') && over.count > 0 && <><Group head="Finished">{over.lines.map((r) => <Moving key={r.id} of={r} />)}</Group>{rest(over)}</>}
    </>
  );
}
