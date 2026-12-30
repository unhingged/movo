import { usePerson } from '../../api/me';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, problem, queries } from '../../api/client';
import type { AccountView, SignedInDevice } from '../../api/types';
import { Button, Face, Group, Load, Note, Page, Row, Sheet, Slot, useToast } from '../../kit';
import { hasSlot } from '../../kit/Slot';
import { inUse, low, ROLE, useAccount } from './api';
import { Secret } from './password';
import { PhoneSheet } from './PhoneSheet';
import './people.css';

type More = 'password' | 'mine' | 'phone' | 'reads';

/** The slot "account": the name in the menu opens it. One sheet at a time, so another one takes its place. */
export default function AccountSheet({ onClose }: { onClose: () => void }) {
  const account = useAccount(), [more, setMore] = useState<More>();
  if (more) return <Opened what={more} account={account.data} onClose={onClose} />;
  return <Sheet title="Account" onClose={onClose}><Load of={account}>{(a) => <Mine account={a} open={setMore} />}</Load></Sheet>;
}

/** The same as a page, for the links in messages. */
export function AccountPage() {
  const account = useAccount(), [more, setMore] = useState<More>();
  return <Page title="Account"><Load of={account}>{(a) => <Mine account={a} open={setMore} />}</Load>{more && <Opened what={more} account={account.data} onClose={() => setMore(undefined)} />}</Page>;
}

function Opened({ what, account, onClose }: { what: More; account?: AccountView; onClose: () => void }) {
  return what === 'phone' ? <PhoneSheet onClose={onClose} /> : what === 'mine' || what === 'reads' ? <Slot name={what} onClose={onClose} /> : <PasswordSheet name={account!.person.name} onClose={onClose} />;
}

function Mine({ account: { person: p, hasPassword, devices }, open }: { account: AccountView; open: (what: More) => void }) {
  const toast = useToast(), again = () => queries.invalidateQueries({ queryKey: ['people'] });
  const leave = useMutation({ mutationFn: () => api('DELETE', '/session'), onSuccess: () => queries.invalidateQueries({ queryKey: ['me'] }) });
  const back = useMutation({ mutationFn: (d: SignedInDevice) => api('POST', `/account/devices/${d.id}/undo`), onSuccess: again });
  const out = useMutation({ mutationFn: (d: SignedInDevice) => api('DELETE', `/account/devices/${d.id}`), onSuccess: async (_, d) => { await again(); toast(`${d.name} is signed out`, () => back.mutate(d)); } });
  const wrong = [leave, out, back].map((m) => problem(m.error)).find(Boolean);
  return (
    <>
      {wrong && <Note tone="fail" title={wrong} />}
      <Group>
        <Row img={<Face of={p} />} title={p.name} sub={`${ROLE[p.role].mine}${p.via === 'jellyfin' ? ', signs in with Jellyfin' : ''}`} />
        {hasPassword && <Row icon="key" title="Change password" onClick={() => open('password')} />}
        {hasSlot('mine') && <Row icon="bell" title="What reaches me" sub="By phone, by email or not at all" onClick={() => open('mine')} />}
        <Row icon="phone" title="Sign in on your phone" sub="With a code to scan" onClick={() => open('phone')} />
      </Group>
      <Slot name="account-more" open={open} />
      <Group head="Signed in on">
        {devices.map((d) => <Row key={d.id} k={d.id} icon={/\bTV\b/.test(d.name) ? 'tv' : /iPhone|phone|tablet|iPad/i.test(d.name) ? 'phone' : 'mac'} title={d.name} sub={inUse(d) ? 'In use now' : `Last used ${low(d.seenAt)}`} trail={<Button label={`Sign out ${d.name}`} busy={d.here ? leave.isPending : out.isPending && out.variables.id === d.id} onClick={() => (d.here ? leave.mutate() : out.mutate(d))}>Sign out</Button>} />)}
      </Group>
      <div className="acts me-out"><Button icon="signout" busy={leave.isPending} onClick={() => leave.mutate()}>Sign out here</Button></div>
    </>
  );
}

function PasswordSheet({ name, onClose }: { name: string; onClose: () => void }) {
  // The owner's opens everything, so the server asks for a longer one
  const least = usePerson().role === 'owner' ? 10 : 8;
  const [current, setCurrent] = useState(''), [password, setPassword] = useState(''), toast = useToast();
  const save = useMutation({ mutationFn: () => api('PUT', '/account/password', { current, password }), onSuccess: () => { void queries.invalidateQueries({ queryKey: ['people'] }); onClose(); toast('The password is changed'); } });
  return (
    <Sheet size="s" title="Change password" onClose={onClose} main={{ label: 'Save', busy: save.isPending, disabled: !current || password.length < least, onClick: () => save.mutate() }}>
      {problem(save.error) && <Note tone="fail" title={problem(save.error)} />}
      <input type="text" autoComplete="username" value={name} readOnly hidden />
      <Secret label="Current password" value={current} onChange={setCurrent} error={problem(save.error, 'current')} />
      <Secret fresh label="New password" value={password} onChange={setPassword} error={problem(save.error, 'password')} help={`At least ${least} characters. Your other devices are signed out.`} />
    </Sheet>
  );
}
