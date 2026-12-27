import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, problem } from '../../api/client';
import type { BackupView, RestoredView } from '../../api/types';
import { ago, Field, Icon, Load, Note, Sheet, useAsk, useToast } from '../../kit';
import { askAgain, hello, useBackups } from './api';
import './notify.css';

/** One of the kept backups, chosen from a list. */
export const Choose = ({ of, picked, onPick, title, sub, name }: { of: BackupView[]; picked?: string; onPick: (id: string) => void; title: (b: BackupView) => string; sub: (b: BackupView) => string; name?: boolean }) => (
  <section className="group">
    <div className="rows" role="radiogroup" aria-label="Backups">
      {of.map((b) => (
        <button key={b.id} type="button" className="row" role="radio" aria-checked={b.id === picked} data-k={b.id} onClick={() => onPick(b.id)}>
          <Icon name={b.id === picked ? 'checkcircle' : 'circle'} />
          <span className="body"><b>{title(b)}</b><small>{sub(b)}</small>{name && <small className="mono">{b.id}</small>}</span>
        </button>
      ))}
    </div>
  </section>
);

/** Only for a backup that came from another computer: this one has the key for its own. */
export const OwnersPassword = ({ value, onChange, error }: { value: string; onChange: (p: string) => void; error?: string }) => (
  <Field label="The owner's password" type="password" auto="current-password" value={value} onChange={onChange} error={error} help="This backup was made on another computer. It opens with the password its owner had on the day it was made." />
);

/** Puts a backup back. movo starts again afterwards where it can, and onAway hears which one went away. */
export function useRestore(onAway: (id: string) => void) {
  const toast = useToast();
  return useMutation({
    mutationFn: async ({ id, password }: { id: string; password?: string }) => {
      const now = await hello();
      return { now, back: await api<RestoredView>('POST', `/backup/${encodeURIComponent(id)}/restore`, { password: password || null }) };
    },
    onSuccess: ({ now, back }) => { if (back.restarts) onAway(now.id); else { toast('Restored'); void askAgain([]); } },
  });
}

export function RestoreSheet({ onClose, onAway }: { onClose: () => void; onAway: (id: string) => void }) {
  const backups = useBackups(), ask = useAsk(), [id, setId] = useState<string>(), [password, setPassword] = useState('');
  const picked = backups.data?.backups.find((b) => b.id === id), restore = useRestore(onAway);
  const go = async () => {
    if (await ask({ title: 'Restore this backup?', text: 'Requests and settings from after it are lost. movo makes a backup of today first, so you can change your mind.', ok: 'Restore', danger: true })) restore.mutate({ id: id!, password }, { onSuccess: onClose });
  };
  return (
    <Sheet title="Restore a backup" onClose={onClose} main={{ label: restore.isPending ? 'Restoring' : 'Restore', onClick: () => void go(), busy: restore.isPending, disabled: !picked || picked.tooNew || !picked.here && !password }}>
      <p className="soft">Accounts, requests and settings go back to that moment. Your movies stay as they are.</p><br />
      <Load of={backups}>{(b) => <Choose of={b.backups} picked={id} onPick={(x) => { setId(x); restore.reset(); }} title={(x) => ago(x.madeAt)} sub={(x) => `movo ${x.version}`} />}</Load>
      {picked?.tooNew && <Note tone="need" title={`This backup needs movo ${picked.version}`}>This is {backups.data!.version}, and an older movo can't read what a newer one saved. Update first. The backup isn't touched.</Note>}
      {picked && !picked.here && !picked.tooNew && <OwnersPassword value={password} onChange={(p) => { setPassword(p); restore.reset(); }} error={problem(restore.error, 'password')} />}
      {problem(restore.error) && <Note tone="fail" title={problem(restore.error)} />}
    </Sheet>
  );
}
