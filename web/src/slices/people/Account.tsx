import { usePerson } from '../../api/me';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, problem, queries } from '../../api/client';
import type { AccountView, SignedInDevice } from '../../api/types';
import { Button, Face, Group, Icon, Load, Note, Page, Row, Sheet, Slot, useToast } from '../../kit';
import { hasSlot } from '../../kit/Slot';
import { inUse, low, ROLE, useAccount, usePicture, useTaken } from './api';
import { Secret } from './password';
import { PhoneSheet } from './PhoneSheet';
import { nameOf, PictureSheet, wrongPicture } from './Picture';
import './people.css';

type More = 'password' | 'mine' | 'phone' | 'reads' | 'picture';
type Picture = ReturnType<typeof usePicture>;

/** The slot "account": the name in the menu opens it. One sheet at a time, so another one takes its place. */
export default function AccountSheet({ onClose }: { onClose: () => void }) {
  const account = useAccount(), picture = usePicture(), [more, setMore] = useState<More>(), [from, setFrom] = useState<string>();
  // The picture belongs to what this sheet shows, so it leads back here
  if (more === 'picture') return <PictureSheet picture={picture} onClose={() => setMore(undefined)} />;
  if (more) return <Opened what={more} account={account.data} onClose={onClose} />;
  return <Sheet title="Account" onClose={onClose}><Load of={account}>{(a) => <Mine account={a} picture={picture} from={from} open={(what, by) => { setMore(what); setFrom(by); }} />}</Load></Sheet>;
}

/** The same as a page, for the links in messages. */
export function AccountPage() {
  const account = useAccount(), picture = usePicture(), [more, setMore] = useState<More>(), close = () => setMore(undefined);
  return <Page title="Account"><Load of={account}>{(a) => <Mine account={a} picture={picture} open={setMore} />}</Load>{more === 'picture' ? <PictureSheet picture={picture} onClose={close} /> : more && <Opened what={more} account={account.data} onClose={close} />}</Page>;
}

function Opened({ what, account, onClose }: { what: More; account?: AccountView; onClose: () => void }) {
  return what === 'phone' ? <PhoneSheet onClose={onClose} /> : what === 'mine' || what === 'reads' ? <Slot name={what} onClose={onClose} /> : <PasswordSheet name={account!.person.name} onClose={onClose} />;
}

/** from: what somebody pressed here before they chose a picture. They are on it again when they come back. */
function Mine({ account: { person: p, hasPassword, devices }, picture: { is: picture, save }, from, open }: { account: AccountView; picture: Picture; from?: string; open: (what: More, by?: string) => void }) {
  const role = `${ROLE[p.role].mine}${p.via === 'jellyfin' ? ', signs in with Jellyfin' : ''}`, face = { ...p, picture }, name = nameOf(picture, p);
  // Asked already, so the grid knows whose they are when it opens
  useTaken(picture !== undefined);
  useEffect(() => { if (from) document.querySelector<HTMLElement>(`.sheet [data-k="${from}"]`)?.focus({ preventScroll: true }); }, [from]);
  const toast = useToast(), again = () => queries.invalidateQueries({ queryKey: ['people'] });
  const leave = useMutation({ mutationFn: () => api('DELETE', '/session'), onSuccess: () => queries.invalidateQueries({ queryKey: ['me'] }) });
  const back = useMutation({ mutationFn: (d: SignedInDevice) => api('POST', `/account/devices/${d.id}/undo`), onSuccess: again });
  const out = useMutation({ mutationFn: (d: SignedInDevice) => api('DELETE', `/account/devices/${d.id}`), onSuccess: async (_, d) => { await again(); toast(`${d.name} is signed out`, () => back.mutate(d)); } });
  const wrong = [leave, out, back].map((m) => problem(m.error)).find(Boolean) ?? wrongPicture(save.error);
  return (
    <>
      {wrong && <Note tone="fail" title={wrong} />}
      {picture !== undefined && (
        <div className="av-me">
          <button type="button" className="av-edit" data-k="av-edit" aria-label={`Change your picture. Now: ${name}`} onClick={() => open('picture', 'av-edit')}><Face of={face} /><i><Icon name="edit" /></i></button>
          <b>{p.name}</b>
          <p>{role}</p>
        </div>
      )}
      <Group>
        {picture === undefined ? <Row img={<Face of={face} />} title={p.name} sub={role} /> : <Row icon="edit" title="Picture" sub={name} k="av-row" onClick={() => open('picture', 'av-row')} />}
        {hasPassword && <Row icon="key" title="Change password" onClick={() => open('password')} />}
        {hasSlot('mine') && <Row icon="bell" title="What reaches me" sub="By phone, by email or not at all" onClick={() => open('mine')} />}
        <Row icon="phone" title="Sign in on your phone" sub="With a code to scan" onClick={() => open('phone')} />
      </Group>
      <Slot name="account-more" open={open} />
      <Slot name="account-tv" />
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
