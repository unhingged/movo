import { Group, Note, Row, Toggle } from '../../kit';
import { useMine } from '../notify/api';
import { failed, useFollow, useFollowing, useTitleAsk } from './api';
import { day } from './words';

/** New episodes of a series that goes on. */
export default function TitleFollow({ titleId }: { titleId: string }) {
  const series = titleId.startsWith('s-');
  return series ? <Follow id={titleId} /> : null;
}

function Follow({ id }: { id: string }) {
  const f = useFollow(id), t = useTitleAsk(id, true).data, m = useMine().data, change = useFollowing(id);
  const phone = m?.phoneOn && (m.own ? m.ntfy : m.phones) && m.choices.some((c) => c.topic === 'ready' && c.phone);
  if (!f?.running || !t?.seasons.some((s) => s.here > 0)) return null;
  return (
    <>
    {change.error && <Note tone="fail" title={failed(change.error)} />}
    <Group head="New episodes" foot={f.next ? `Next: episode ${f.next.number}${f.nextName ? `, "${f.nextName}"` : ''}${f.nextAirs ? `, ${day(f.nextAirs)}` : ''}.${!f.mayGet && f.get ? ' movo gets it automatically.' : ''}` : 'More is announced, but there is no date yet.'}>
      {f.mayGet && <Row title="Get new episodes automatically" sub="As soon as each one is out in good quality" trail={<Toggle on={f.get} label="Get new episodes automatically" onChange={(get) => change.mutate({ get })} />} />}
      <Row title="Tell me when a new one is here" sub={phone ? 'On your phone' : 'In movo'} trail={<Toggle on={f.tell} label="Tell me when a new one is here" onChange={(tell) => change.mutate({ tell })} />} />
    </Group>
    </>
  );
}
