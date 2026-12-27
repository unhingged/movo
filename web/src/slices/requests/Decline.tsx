import { useState } from 'react';
import { problem } from '../../api/client';
import { Field, list, Note, Sheet } from '../../kit';
import { useDo, useUndoable } from './api';
import { Choice } from './lines';

const REASONS = ["It's on a streaming service you already have", "There isn't enough space right now", "It isn't out in good quality yet", "It isn't right for your age"];

export function Decline({ id, title, by, onClose }: { id: string; title: string; by: { name: string }[]; onClose: () => void }) {
  const [why, setWhy] = useState<string | null>(null), [own, setOwn] = useState(''), mine = why === 'own', act = useDo(id), say = useUndoable();
  const send = () => act.mutate({ act: 'decline', body: { reason: mine ? own.trim() : why }, done: () => { onClose(); say('Declined', id); } });
  return (
    <Sheet size="s" title={`Decline ${title}`} onClose={onClose} main={{ label: 'Decline', danger: true, busy: act.isPending, disabled: mine && !own.trim(), onClick: send }}>
      <p className="soft rq-flat">{list(by.map((p) => p.name)) || 'Nobody'} will see the reason you choose.</p>
      {problem(act.error) && <Note tone="fail" title={problem(act.error)} />}
      <div className="rows" role="radiogroup" aria-label="Reason">
        <Choice tick on={why === null} title="No reason" onClick={() => setWhy(null)} />
        {REASONS.map((r) => <Choice tick key={r} on={why === r} title={r} onClick={() => setWhy(r)} />)}
        <Choice tick on={mine} title="Write your own" onClick={() => setWhy('own')} />
      </div>
      <div className="rq-end">{mine && <Field label="Your reason" value={own} onChange={setOwn} hint="Short and friendly" error={problem(act.error, 'reason')} />}</div>
    </Sheet>
  );
}
