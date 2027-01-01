import { useState } from 'react';
import { queries } from '../../api/client';
import type { IndexerView } from '../../api/types';
import { Group, Icon, Row, Tag, toast, Toggle, useAsk, wrongHere } from '../../kit';
import { AddSheet } from './AddSheet';
import { iconOf, kindOf, num, remove, secs, triesAgain, TROUBLE, useChange, useIndexers, useNow } from './api';
import { EditSheet } from './EditSheet';
import { ProxySheet } from './ProxySheet';
import { ReportSheet } from './ReportSheet';
import { TrySheet } from './TrySheet';

const TURN = { first: 'Asked first. ', normal: '', last: 'Asked last. ' };

const about = (x: IndexerView) => {
  const t = x.trouble, limit = x.cap ?? x.siteCap;
  if (!x.on) return "movo doesn't ask it";
  if (t) return t.note;
  if (x.site.notReady) return "Signed in, but movo can't search there yet";
  if (x.site.how === 'feed') return `New things only, read every ${x.everyMinutes === 60 ? 'hour' : `${x.everyMinutes} minutes`}`;
  return `${TURN[x.when]}${num(x.askedToday)}${limit ? ` of ${num(limit)}` : ''} ${!limit && x.askedToday === 1 ? 'search' : 'searches'} today${x.milliseconds == null ? '' : `, answers in ${secs(x.milliseconds)}`}`;
};

export function StateTag({ of: x }: { of: IndexerView }) {
  if (!x.on) return <Tag tone="off" icon="pause">Off</Tag>;
  if (x.trouble) return <Tag tone={TROUBLE[x.trouble.kind].tone} icon={TROUBLE[x.trouble.kind].icon}>{TROUBLE[x.trouble.kind].tag}</Tag>;
  if (x.site.notReady) return <Tag tone="need" icon="clock">Not ready</Tag>;
  return x.slow ? <Tag tone="need" icon="clock">Slow</Tag> : <Tag tone="ready" icon="check">Working</Tag>;
}

/** One indexer in a list, with its switch. */
function Line({ of, open }: { of: IndexerView; open: () => void }) {
  const x = useNow(of), change = useChange(x.id);
  return (
    <div className="row co-line" data-k={`i-${x.id}`}>
      <button type="button" onClick={open}>
        <span className="glyph"><Icon name={iconOf(x.site, true)} /></span>
        <span className="body"><b>{x.name}</b><small>{`${kindOf(x.site)}. ${about(x)}`}</small></span>
        <StateTag of={x} />
      </button>
      <Toggle on={x.on} onChange={(on) => change.mutate({ on })} label={`Ask ${x.name}`} />
    </div>
  );
}

/** Every indexer. The setup step has no buttons at the top of its page, so there add and tryIt are rows too. */
export const Lines = ({ of: all, open, add, tryIt }: { of: IndexerView[]; open: (x: IndexerView) => void; add?: () => void; tryIt?: () => void }) => (
  <Group foot={all.length ? 'movo asks every indexer that is on, puts the answers in one list, and takes the best release for the quality you chose.' : 'movo needs at least one to find anything by itself. More indexers find more.'}>
    {all.map((x) => <Line key={x.id} of={x} open={() => open(x)} />)}
    {add && <Row icon="plus" title="Add an indexer" sub={all.length ? '' : 'A site that knows where releases are'} onClick={add} />}
    {tryIt && all.length > 0 && <Row icon="search" title="Try a search" sub="See what they find and what movo would take" onClick={tryIt} />}
  </Group>
);

export type Open = { is: 'add' } | { is: 'try'; id?: string } | { is: 'edit'; id: string; now?: boolean; to?: string } | { is: 'report' | 'proxy'; id: string } | null;

/** What the button next to its trouble opens. */
export const mends = (x: IndexerView): Open => ({ is: 'edit', id: x.id, now: triesAgain(x) });

/** The sheets of this part, for every page that opens them. first: opens at once. gone: the indexer this page is about was removed. */
export function useSheets({ first = null, gone, onClose }: { first?: Open; gone?: () => void; onClose?: () => void } = {}) {
  const [open, setOpen] = useState<Open>(first), all = useIndexers().data ?? [], ask = useAsk();
  const one = open && 'id' in open ? all.find((x) => x.id === open.id) : undefined;
  const close = () => { setOpen(null); onClose?.(); void queries.invalidateQueries({ queryKey: ['indexers'] }); };
  const drop = async (x: IndexerView) => {
    if (!(await ask({ title: `Remove ${x.name}?`, text: 'movo stops asking it and forgets how it signs in there. Nothing in the library changes.', ok: 'Remove', danger: true }))) return;
    setOpen(null);
    onClose?.();
    gone?.();
    // In the list one can see that it is gone. Its own page has just closed
    await remove(x.id).then(() => gone && toast('Indexer removed'), wrongHere());
  };
  const sheets = (
    <>
      {open?.is === 'add' && <AddSheet onClose={close} onTry={(id) => setOpen({ is: 'try', id })} />}
      {open?.is === 'try' && <TrySheet only={one} onClose={close} onAdd={() => setOpen({ is: 'add' })} />}
      {open?.is === 'edit' && one && <EditSheet key={one.id} of={one} now={open.now} to={open.to} onClose={close} onRemove={() => void drop(one)} onTry={() => setOpen({ is: 'try', id: one.id })} onReport={() => setOpen({ is: 'report', id: one.id })} />}
      {open?.is === 'report' && one && <ReportSheet of={one} onClose={close} />}
      {open?.is === 'proxy' && one && <ProxySheet of={one} onClose={close} />}
    </>
  );
  return { sheets, open: setOpen, act: (x: IndexerView) => setOpen(mends(x)), drop };
}
