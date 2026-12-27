import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { TitleRef } from '../../api/types';
import { Note, Sheet, useToast } from '../../kit';
import { answered, APPS, at, parts, said } from './api';
import { Choices } from './pieces';

/** Takes a download away. In a check the answer is no, and everything else is the same. */
export function RemoveSheet({ of: d, check, onClose, onDone }: { of: { id: string; requestId: string | null; title: TitleRef; app: string | null }; check?: boolean; onClose: () => void; onDone?: () => void }) {
  const [next, setNext] = useState<'other' | 'stop'>('other'), toast = useToast(), asked = !!d.requestId, other = asked && next === 'other';
  const go = useMutation({
    mutationFn: () => asked && !other ? api('POST', `/requests/${at(d.requestId!)}/decline`, { reason: 'The download was removed' }) : check ? api('POST', `/checks/${at(d.id)}/no`) : api('POST', `/downloads/${at(d.id)}/remove`, { lookAgain: asked }),
    onSuccess: async () => { await answered(); onClose(); onDone?.(); toast(other ? 'Removed. Looking for another one.' : 'Removed'); },
  });
  const [title, text] = go.error ? parts(said(go.error)!) : [];
  return (
    <Sheet size="s" title={`Remove ${d.title.name}`} onClose={onClose} main={{ label: 'Remove', danger: true, busy: go.isPending, onClick: () => go.mutate() }}>
      {title && <Note tone="fail" title={title}>{text}</Note>}
      <p className="soft ad-lead">{!d.app ? 'The file stays where it is.' : check ? 'The download is deleted.' : 'The unfinished file is deleted.'}{asked ? ' What should happen next?' : ' Nobody asked for it, so nothing follows.'}{check && d.app && d.app !== APPS.sabnzbd.name && ' If its site asks you to share for a while, it goes when that time is over.'}</p>
      {asked && <Choices label="What happens next" value={next} onChange={setNext} items={[['other', 'Look for another release', 'movo never takes this one again'], ['stop', 'Stop looking', 'The request ends, and whoever asked is told']]} />}
      <div className="ad-gap" />
    </Sheet>
  );
}
