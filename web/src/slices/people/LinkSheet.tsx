import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, problem } from '../../api/client';
import { usePerson } from '../../api/me';
import type { PasswordLink } from '../../api/types';
import { Button, CopyLine, Face, here, Icon, Load, Note, pressed, Sheet } from '../../kit';
import { usePeople } from './api';
import { Qr } from './Invite';
import { leaves, ReachNote } from './Reach';
import './people.css';

/** The slot "password-link": for somebody who forgot their password and gets no email. personId is chosen already, when it is given. */
export default function LinkSheet({ personId, onClose }: { personId?: string; onClose: () => void }) {
  const me = usePerson(), people = usePeople(), [id, setId] = useState(personId), who = people.data?.find((p) => p.id === id);
  const [made, setMade] = useState<PasswordLink>(), out = !!made && leaves(made.reach);
  const make = useMutation({ mutationFn: () => api<PasswordLink>('POST', `/people/${id}/password`), onSuccess: setMade });
  const send = useMutation({ mutationFn: () => api('POST', `/people/${id}/password/letter`, { secret: made!.link.split('#')[1], code: made!.code }), onMutate: pressed, onSuccess: (_, __, at) => here(`Sent to ${made!.email}`, 'ready', at), onError: (_, __, at) => here("The email couldn't go out", 'fail', at) });
  if (made) return (
    <Sheet title="A link for a new password" onClose={onClose}>
      <div className={out ? 'no-hand' : 'ad-only'}>
        {out && <Qr text={made.link} />}
        <div>
          <p><b>For {who?.name}.</b> {out && 'Let them scan it, or send the link. '}It works once, for 30 minutes.</p>
          <CopyLine label="Link" value={made.link} />
          <CopyLine label="Or this code, on the sign-in page" value={made.code} />
          {out && made.email && <div className="acts"><Button icon="mail" busy={send.isPending} onClick={() => send.mutate()}>Send by email</Button></div>}
          {make.error && <Note tone="fail" title={make.error.message} />}
          <ReachNote reach={made.reach} className="no-small" onKnown={make.mutate} />
        </div>
      </div>
    </Sheet>
  );
  // An admin can't change the owner or another admin
  const choice = people.data?.filter((p) => p.id !== me.id && (me.role === 'owner' || p.role === 'member' || p.role === 'viewer'));
  return (
    <Sheet title="A link for a new password" onClose={onClose} main={{ label: 'Make a link', busy: make.isPending, disabled: !who || who.via === 'jellyfin', onClick: () => make.mutate() }}>
      <p className="soft no-lead">Whoever has the link can choose the password, so give it only to them.</p>
      {problem(make.error) && <Note tone="fail" title={problem(make.error)} />}
      <Load of={{ ...people, data: choice }}>{(all) => (
        <div className="rows" role="radiogroup" aria-label="Who">
          {all.map((p) => <button key={p.id} type="button" className="row" role="radio" aria-checked={p.id === id} data-k={p.id} onClick={() => setId(p.id)}><Face of={p} /><span className="body"><b>{p.name}</b><small>{p.via === 'jellyfin' ? "Signs in with Jellyfin, so it's changed there" : 'Has a movo account'}</small></span><Icon name={p.id === id ? 'checkcircle' : 'circle'} /></button>)}
        </div>
      )}</Load>
      <div className="no-gap" />
    </Sheet>
  );
}
