import { useState } from 'react';
import { problem } from '@/api/client';
import { useDo, useRequest, useUndoable } from '@/api/requests';
import type { RequestPage } from '@/api/types';
import { REASONS, reasonFor } from '@/phone/requests/model';
import { frame } from './stage/keep';
import { Group, Row } from './stage/lists';
import { Note } from './stage/Note';
import { openSheet, Sheet } from './stage/Sheet';
import { Says, Soon } from './ways';

/** No, with a reason. A reason of one's own is typed on the phone. */
export const openDecline = (id: string) => void openSheet(() => <Loading id={id} />);
function Loading({ id }: { id: string }) {
  const q = useRequest(id);
  return q.data ? <Decline p={q.data} id={id} /> : <Sheet title="Decline" reads>{q.error ? <Note tone="fail" title={problem(q.error) ?? "movo doesn't answer"} /> : <Soon />}</Sheet>;
}
function Decline({ p, id }: { p: RequestPage; id: string }) {
  const [why, setWhy] = useState<string | null>(null), act = useDo(id), say = useUndoable();
  return (
    <Sheet title={`Decline ${p.request.titleName}`} close="Cancel" main={{ label: 'Decline', first: true, busy: act.isPending, onPress: () => act.mutate({ act: 'decline', body: { reason: why }, done: () => { frame.shut(); say('Declined', id); } }) }}>
      <Says inset={0}>{reasonFor(p)}</Says>
      {problem(act.error) && <Note tone="fail" title={problem(act.error)!} after={14} />}
      <Group>{[null, ...REASONS].map((r) => <Row key={r ?? 'none'} title={r ?? 'No reason'} chosen={why === r} onPress={() => setWhy(r)} />)}</Group>
    </Sheet>
  );
}
