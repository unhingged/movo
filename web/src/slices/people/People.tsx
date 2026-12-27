import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, problem, queries } from '../../api/client';
import { usePerson } from '../../api/me';
import type { InviteLink, InviteView } from '../../api/types';
import { ago, Button, Face, Group, Icon, Load, Note, Page, Row, useToast } from '../../kit';
import { low, mayAsk, ROLE, useInvites, useLeft, usePeople } from './api';
import { InviteSheet, ShareSheet, works } from './Invite';
import './people.css';

export default function People() {
  const me = usePerson(), people = usePeople(), invites = useInvites().data, left = useLeft().data, [open, setOpen] = useState(false);
  return (
    <Page title="People" tools={<Button main icon="plus" onClick={() => setOpen(true)}>Invite</Button>}>
      <Load of={people}>{(all) => (
        <Group head="In this household">
          {all.map((p) => <Row key={p.id} img={<Face of={p} />} title={<>{p.name}{p.id === me.id && <> <span className="soft">(you)</span></>}</>} sub={ROLE[p.role].name + (p.role === 'member' || p.role === 'viewer' ? `. ${mayAsk(p, left?.[p.id])}` : '')} trail={<span className="ad-seen">{p.seenAt ? ago(p.seenAt) : 'Not yet'}</span>} to={`/people/${p.id}`} />)}
        </Group>
      )}</Load>
      {!!invites?.length && <Group head="Links nobody has used yet">{invites.map((i) => <Line key={i.id} invite={i} />)}</Group>}
      {open && <InviteSheet onClose={() => setOpen(false)} />}
    </Page>
  );
}

function Line({ invite: i }: { invite: InviteView }) {
  const toast = useToast(), again = () => queries.invalidateQueries({ queryKey: ['invites'] }), [made, setMade] = useState<InviteLink>();
  const undo = useMutation({ mutationFn: (secret: string) => api('POST', `/invites/${i.id}/undo`, { secret }), onSuccess: again });
  const off = useMutation({ mutationFn: () => api<InviteLink>('DELETE', `/invites/${i.id}`), onSuccess: ({ secret }) => { toast('Link turned off', () => undo.mutate(secret)); return again(); } });
  const show = useMutation({ mutationFn: () => api<InviteLink>('GET', `/invites/${i.id}/link`), onSuccess: setMade });
  const wrong = problem(off.error) ?? problem(show.error) ?? problem(undo.error), name = `${ROLE[i.role].name} link, ${i.code}`;
  return (
    <>
      <div className="row ad-line" data-k={i.id}>
        <span className="glyph"><Icon name="link" /></span>
        <span className="body"><b>{name}</b><small>{`Made ${low(i.madeAt)} by ${i.by?.name ?? 'somebody who left'}. Works ${works(i)}.`}</small></span>
        <span className="ad-acts">{i.may && <><Button busy={show.isPending} onClick={() => show.mutate()}>Show</Button><Button busy={off.isPending} onClick={() => off.mutate()}>Turn off</Button></>}</span>
      </div>
      {wrong && <Note tone="fail" title={wrong} />}
      {made && <ShareSheet made={made} onClose={() => setMade(undefined)} />}
    </>
  );
}
