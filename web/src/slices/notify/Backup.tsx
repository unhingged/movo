import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, problem } from '../../api/client';
import type { BackupView } from '../../api/types';
import { Button, Group, Load, Note, Page, Row, Sheet, useAsk, useToast } from '../../kit';
import { askAgain, back, useBackups, useOwner, when } from './api';
import { OwnersPassword, useRestore } from './RestoreSheet';
import './notify.css';

const SAYS = { night: 'every night and keeps the last seven', week: 'every week and keeps the last seven', never: 'only when somebody asks for one, and keeps the last seven' };
const size = (n: number) => (n < 1e5 ? 'Less than 0.1 MB' : n < 1e9 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e9).toFixed(1)} GB`);

export default function Backup() {
  const backups = useBackups(), owner = useOwner(), toast = useToast(), ask = useAsk(), [away, setAway] = useState(false), [other, setOther] = useState<BackupView | null>(null);
  const make = useMutation({ mutationFn: () => api('POST', '/backup'), onSuccess: async () => { await askAgain(['notify', 'backup']); toast('Copy saved'); } });
  const restore = useRestore(async (id) => { setAway(true); await back(id); setAway(false); toast('Restored'); });
  const go = async (b: BackupView) => {
    const day = when(b.madeAt).replace('Yesterday', 'yesterday');
    if (!await ask({ title: 'Restore this copy?', text: `Settings, people and requests go back to ${day}. movo saves today's state first, so you can return.`, ok: 'Restore', danger: true })) return;
    if (b.here) restore.mutate({ id: b.id }); else { restore.reset(); setOther(b); }
  };
  const wrong = problem(make.error) ?? problem(restore.error) ?? (backups.data?.trouble || undefined);
  return (
    <Page title="Backup" tools={owner && <Button main busy={make.isPending} onClick={() => make.mutate()}>Back up now</Button>}>
      {away && <Note tone="run" title="movo is restarting">This takes about ten seconds. The page comes back by itself.</Note>}
      {wrong && <Note tone="fail" title={restore.error ? 'The copy wasn\'t restored' : 'The last copy wasn\'t made'}>{wrong}</Note>}
      <Load of={backups}>{(b) => (
        <>
          <div className="ad-lead"><p className="soft">movo saves a copy of its settings, people and requests {SAYS[b.every]}. Your movies and series are not in it.</p></div>
          {b.backups.length > 0 && <Group head="Copies">
            {b.backups.map((x) => <Row key={x.id} k={x.id} icon="backup" title={when(x.madeAt)} sub={x.tooNew ? `${size(x.size)}, needs movo ${x.version}` : size(x.size)} trail={owner && <Button label={`Restore the copy from ${when(x.madeAt)}`} busy={restore.isPending && restore.variables.id === x.id} disabled={x.tooNew || away} onClick={() => void go(x)}>Restore</Button>} />)}
          </Group>}
        </>
      )}</Load>
      {other && <FromElsewhere restore={restore} of={other} onClose={() => setOther(null)} />}
    </Page>
  );
}

function FromElsewhere({ of, restore, onClose }: { of: BackupView; restore: ReturnType<typeof useRestore>; onClose: () => void }) {
  const [password, setPassword] = useState('');
  return (
    <Sheet title="Restore this copy" size="s" onClose={onClose} main={{ label: 'Restore', busy: restore.isPending, disabled: !password, onClick: () => restore.mutate({ id: of.id, password }, { onSuccess: onClose }) }}>
      <OwnersPassword value={password} onChange={setPassword} error={problem(restore.error, 'password') ?? problem(restore.error)} />
    </Sheet>
  );
}
