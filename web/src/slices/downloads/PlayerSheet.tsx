import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, queries } from '../../api/client';
import type { PlayerLibrary, PlayerSignIn, PlayerTrial, PlayerView } from '../../api/types';
import { Button, Code, Field, Group, list, Load, Note, Row, Sheet, Toggle, useAsk, useToast } from '../../kit';
import { AddressField } from './Address';
import { host, isHttp, parts, said, usePlayer } from './api';
import { Working } from './AppSheet';
import { Failed, Steps, useTest } from './pieces';

const again = () => queries.invalidateQueries({ queryKey: ['player'] });
const shows = (p: PlayerView) => list(p.libraries.filter((l) => l.on).map((l) => l.name));
const wrong = (e: Error | null) => { const [title, text] = e ? parts(said(e)!) : []; return title && <Note tone="fail" title={title}>{text}</Note>; };

/** Jellyfin on one line, on its page and in the setup guide. */
export function PlayerRow() {
  const q = usePlayer(), [open, setOpen] = useState(false);
  return (
    <>
      <Load of={q}>{(p) => (
        <Group foot={p.connected ? 'movo tells Jellyfin when something new arrives, and people open titles there from movo.' : "movo doesn't play anything itself. With Jellyfin connected, a finished title is one press from playing."}>
          {p.connected ? <Row icon="play" title="Jellyfin" sub={shows(p) ? `Shows ${shows(p)}` : 'No library chosen'} trail={<Working on={p.answers} />} onClick={() => setOpen(true)} />
            : <Row icon="plus" title="Connect Jellyfin" sub="The app you watch in" onClick={() => setOpen(true)} />}
        </Group>
      )}</Load>
      {open && q.data && (q.data.connected ? <Connected of={q.data} onClose={() => setOpen(false)} /> : <Connect onClose={() => setOpen(false)} />)}
    </>
  );
}

/** Signs in once. movo gets a key of its own, and nothing is kept until somebody chose the libraries. */
function Connect({ address: before = '', onClose }: { address?: string; onClose: () => void }) {
  const [address, setAddress] = useState(before), [user, setUser] = useState(''), [password, setPassword] = useState(''), [found, setFound] = useState<PlayerTrial>(), toast = useToast();
  const test = useTest((to: string) => api<PlayerTrial>('POST', '/player/try', { address: to.trim(), user: user.trim(), password, key: null } satisfies PlayerSignIn), (t) => t.trial, setFound);
  const go = (to = address) => void test.run(to, ['Reach the address', 'Sign in once', 'Get a key of its own', 'Read the libraries'], { address: to, password });
  if (found) return <Libraries of={found.libraries} main="Connect" save={(libraries) => api('PUT', '/player', { ticket: found.ticket!, libraries })} onSaved={() => toast('Jellyfin is connected')} onClose={onClose} />;
  return (
    <Sheet title="Connect Jellyfin" onClose={onClose} main={{ label: test.busy ? 'Testing' : test.fail ? 'Test again' : 'Test and continue', busy: test.busy, disabled: !isHttp(address) || !user.trim() || !password, onClick: () => go() }}>
      {test.busy ? <><Group><Row icon="play" title="Jellyfin" sub={host(address)} /></Group><Steps of={test} /></> : (
        <>
          <p className="soft co-gap">Sign in once with an account that can manage Jellyfin. movo gets its own key and doesn't keep the password.</p>
          <AddressField name="Jellyfin" port={8096} look="/player/look" value={address} test={test} onChange={setAddress} onFix={(x) => { setAddress(x); go(x); }} />
          <Field label="Name" value={user} onChange={setUser} auto="off" />
          <Field label="Password" type="password" value={password} onChange={setPassword} auto="off" error={test.bad('password', password)} />
          <Steps of={test} />
          <Failed of={test} fix={(x) => { setAddress(x); go(x); }} />
        </>
      )}
    </Sheet>
  );
}

function Connected({ of: p, onClose }: { of: PlayerView; onClose: () => void }) {
  const [open, setOpen] = useState<'libraries' | 'address' | 'connect'>(), ask = useAsk(), toast = useToast();
  const drop = useMutation({ mutationFn: () => api('DELETE', '/player'), onSuccess: async () => { onClose(); toast('Jellyfin disconnected'); await again(); } });
  const stop = async () => { if (await ask({ title: 'Disconnect Jellyfin?', text: "New files no longer show up there by themselves, and people can't open titles from movo.", ok: 'Disconnect', danger: true })) drop.mutate(); };
  if (open === 'libraries') return <Libraries of={p.libraries} main="Save" save={(libraries) => api('PATCH', '/player', { libraries, opensAt: null })} onSaved={() => toast('Libraries saved')} onClose={onClose} />;
  if (open === 'address') return <Opens of={p} onClose={onClose} />;
  if (open === 'connect') return <Connect address={p.address ?? ''} onClose={onClose} />;
  // movo may reach Jellyfin at a name no phone knows, such as that of a container
  const at = host(p.address ?? '').replace(/:\d+$/, ''), apart = !!p.opensAt || !/[.:]/.test(at) || /^127\.|\.internal$/.test(at);
  return (
    <Sheet title="Jellyfin" onClose={onClose}>
      {!p.answers && <Note tone="fail" title="Jellyfin doesn't answer" actions={<Button onClick={() => setOpen('connect')}>Sign in again</Button>}>{p.trouble ?? 'Check that it is running on the server.'} movo tells it about new files when it's back.</Note>}
      {wrong(drop.error)}
      <Group>
        <Row title="State" trail={<Working on={p.answers} />} />
        <Row title="Address" trail={<Code>{p.address}</Code>} />
        {apart && <Row title="Address people open" trail={p.opensAt ? <Code>{p.opensAt}</Code> : 'The same'} onClick={() => setOpen('address')} />}
        <Row title="Libraries" trail={shows(p) || 'None'} onClick={p.answers ? () => setOpen('libraries') : undefined} />
      </Group>
      <div className="acts co-gap"><Button danger busy={drop.isPending} onClick={() => void stop()}>Disconnect</Button></div>
    </Sheet>
  );
}

const ICON: Record<string, 'film' | 'tv'> = { movies: 'film', tvshows: 'tv' };

function Libraries({ of, main, save: keep, onSaved, onClose }: { of: PlayerLibrary[]; main: string; save: (libraries: string[]) => Promise<unknown>; onSaved: () => void; onClose: () => void }) {
  const [on, setOn] = useState(of.filter((l) => l.on).map((l) => l.id)), save = useMutation({ mutationFn: () => keep(on), onSuccess: async () => { onClose(); onSaved(); await again(); } });
  return (
    <Sheet title="Which libraries?" onClose={onClose} main={{ label: main, busy: save.isPending, disabled: !on.length, onClick: () => save.mutate() }}>
      <p className="soft co-gap">movo puts new files in these folders and tells Jellyfin to look there.</p>
      {wrong(save.error)}
      {of.length ? <Group>{of.map((l) => <Row key={l.id} icon={ICON[l.kind] ?? 'camera'} title={l.name} sub={l.folders.join(', ')} trail={<Toggle on={on.includes(l.id)} label={l.name} onChange={(yes) => setOn(yes ? [...on, l.id] : on.filter((x) => x !== l.id))} />} />)}</Group>
        : <Note tone="need" title="Jellyfin has no library yet">Add one in Jellyfin for your movie folder and one for your series folder. Then come back here.</Note>}
    </Sheet>
  );
}

function Opens({ of: p, onClose }: { of: PlayerView; onClose: () => void }) {
  const [address, setAddress] = useState(p.opensAt ?? ''), toast = useToast();
  const save = useMutation({ mutationFn: () => api('PATCH', '/player', { libraries: null, opensAt: address.trim() }), onSuccess: async () => { onClose(); toast('Address saved'); await again(); } });
  return (
    <Sheet size="s" title="Address people open" onClose={onClose} main={{ label: 'Save', busy: save.isPending, onClick: () => save.mutate() }}>
      <p className="soft co-gap">movo reaches Jellyfin at {p.address}. When the devices at home need another address, type it here. Leave it empty to use the same one.</p>
      <Field label="Address" value={address} onChange={setAddress} mode="url" hint="https://watch.example.com" error={said(save.error)} />
    </Sheet>
  );
}
