import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation } from 'react-router';
import { api } from '../../api/client';
import type { AppKind, AppSignIn, AppTrial, AppView } from '../../api/types';
import { Button, Code, Field, Group, Icon, Load, many, Note, Row, Seg, Sheet, Tag, toast, useAsk } from '../../kit';
import { AddressField } from './Address';
import { APPS, host, isHttp, parts, said, useApps, usePlaces, useRequests, waitsForApp } from './api';
import { Failed, Steps, useTest } from './pieces';
import { Faults, WayPicture } from './Way';

export const Working = ({ on }: { on: boolean }) => (on ? <Tag tone="ready" icon="check">Working</Tag> : <Tag tone="fail" icon="warn">Not working</Tag>);

/** Connects a download app: which one, how to sign in, and which folder is the one it saves to. For a connected one it shows how it's doing. */
export function AppSheet({ of, start, onClose }: { of?: AppView; start?: AppKind; onClose: () => void }) {
  const [kind, setKind] = useState(of?.kind ?? start), all = useApps();
  if (kind) return <One key={kind} kind={kind} of={of} onClose={onClose} />;
  return (
    <Sheet title="Connect a download app" cancel="Cancel" onClose={onClose}>
      <p className="soft co-gap">movo decides what to download, a download app fetches it. Pick the one that fits your indexers. You can have both.</p>
      <Group foot="Both are free. Install the one you need on this server first.">
        {(Object.keys(APPS) as AppKind[]).map((k) => { const there = all.data?.some((a) => a.kind === k); return <Row key={k} icon="download" title={APPS[k].name} sub={APPS[k].long} trail={there && 'Connected'} onClick={there ? undefined : () => setKind(k)} />; })}
      </Group>
    </Sheet>
  );
}

function One({ kind, of, onClose }: { kind: AppKind; of?: AppView; onClose: () => void }) {
  const A = APPS[kind], q = kind === 'qBittorrent', all = useApps(), places = usePlaces().data, waiting = waitsForApp(useRequests()), ask = useAsk();
  const [at, setAt] = useState<'one' | 'sign' | 'folder'>(of ? 'one' : 'sign'), [address, setAddress] = useState(of?.address ?? ''), [byKey, setByKey] = useState(of?.usesKey ?? false), [user, setUser] = useState(of?.user ?? ''), [password, setPassword] = useState(''), [key, setKey] = useState('');
  const [app, setApp] = useState<AppTrial>(), [ours, setOurs] = useState<string | null>(null), [good, setGood] = useState<{ linked: boolean }>(), [pick, setPick] = useState(false);
  const usesKey = !q || byKey, secret = usesKey ? key : password, kept = !!of && of.usesKey === usesKey, lib = places?.movies.path ?? places?.series.path ?? 'the library';
  // A field left empty keeps what movo has
  const signIn = (to: string): AppSignIn => ({ address: to.trim(), user: usesKey ? null : user.trim(), password: usesKey || !password ? null : password, key: usesKey && key ? key.trim() : null });

  const folder = useTest((x: { signIn: AppSignIn; theirs: string; ours: string }) => api<AppTrial>('POST', `/clients/${kind}/folder`, x), (t) => t.trial, (t) => { setGood({ linked: t.linked }); if (t.ours) setOurs(t.ours); });
  const check = (theirs: string, to: string, by = address) => void folder.run({ signIn: signIn(by), theirs, ours: to }, [`Put a small test file in ${to}`, `See if ${A.name} finds it in ${theirs}`, `Put it in ${lib} too`], { ours: to });
  const test = useTest((to: string) => api<AppTrial>('POST', `/clients/${kind}/try`, signIn(to)), (t) => t.trial, (t, to) => {
    setApp(t);
    setOurs(t.ours);
    setGood(undefined);
    folder.clear();
    setAt('folder');
    // movo found their folder by itself, and shows that it is the same one
    if (t.ours && t.theirs) check(t.theirs, t.ours, to);
  });
  const go = (to = address) => void test.run(to, ['Reach the address', usesKey ? 'Use the key' : 'Sign in', 'Make a category called movo', 'Ask where it saves'], { address: to, password, key });
  const save = useMutation({ mutationFn: () => api('PUT', `/clients/${kind}`, { signIn: signIn(address), theirs: app!.theirs, ours }), onSuccess: async () => { onClose(); if (waiting) toast(`${A.name} is back. ${many(waiting, 'waiting download')} sent`); await all.refetch(); } });
  const drop = useMutation({ mutationFn: () => api('DELETE', `/clients/${kind}`), onSuccess: async () => { onClose(); await all.refetch(); } });
  const wrong = (e: Error | null) => { const [title, text] = e ? parts(said(e)!) : []; return title && <Note tone="fail" title={title}>{text}</Note>; };

  if (at === 'one' && of) {
    const stop = async () => { if (await ask({ title: `Disconnect ${A.name}?`, text: 'movo stops sending it downloads and forgets the sign-in. What it is downloading now carries on there.', ok: 'Disconnect', danger: true })) drop.mutate(); };
    return (
      <Sheet title={A.name} cancel="Done" onClose={onClose} main={of.answers ? undefined : { label: test.busy ? 'Testing' : 'Test again', busy: test.busy, onClick: () => go() }}>
        {test.fail ? <Note tone="fail" title={test.fail.title}>{test.fail.text}</Note> : !of.answers && !test.busy && <Note tone="fail" title={of.refused ? of.trouble?.replace(/\.$/, '') ?? `${A.name} doesn't let movo in` : `${A.name} doesn't answer`}>movo keeps what it found and sends it as soon as it's back. {of.refused ? of.help : 'Check that it is running on the server.'}</Note>}
        {wrong(drop.error)}
        <Steps of={test} />
        <Group>
          <Row title="State" trail={<Working on={of.answers} />} />
          <Row title="Address" trail={<Code>{of.address}</Code>} />
          {of.version && <Row title="Version" trail={of.version} />}
        </Group>
        {of.folder && of.folder.ours !== of.folder.theirs && <Picture name={A.name} theirs={of.folder.theirs} ours={of.folder.ours} linked={of.linked} lib={lib} apart={!!places?.apart} usenet={!q} />}
        <Paths usenet={!q} />
        <div className="acts co-gap">
          {of.answers && <Button icon="refresh" disabled={test.busy} onClick={() => go()}>Test again</Button>}
          <Button icon="edit" onClick={() => { test.clear(); setAt('sign'); }}>Change sign-in</Button>
          <Button danger busy={drop.isPending} onClick={() => void stop()}>Disconnect</Button>
        </div>
      </Sheet>
    );
  }

  if (at === 'folder' && app) {
    const theirs = app.theirs ?? '', odd = !app.ours;
    return (
      <Sheet title={A.name} onClose={onClose} cancel="Cancel" main={good ? { label: 'Connect', busy: save.isPending, onClick: () => save.mutate() } : { label: folder.busy ? 'Checking' : 'Check this folder', busy: folder.busy, disabled: !ours, onClick: () => check(theirs, ours!) }}>
        {good ? <Note tone="ready" title="Downloads will arrive">movo and {A.name} mean the same folder.</Note>
          : odd && <Note tone="need" title={`movo has no folder called ${theirs}`}>That is normal with Docker: each container can give the same folder its own name. Pick what movo calls the folder {A.name} saves to.</Note>}
        <Picture name={A.name} theirs={theirs} ours={ours} linked={good?.linked} lib={lib} apart={!!places?.apart} usenet={!q} />
        {(odd || pick || folder.fail?.field === 'ours') && <Field label="movo calls it" value={ours ?? ''} onChange={(x) => { setPick(true); setOurs(x || null); setGood(undefined); folder.clear(); }} options={[['', 'Pick a folder'], ...new Set([...(app.ours ? [app.ours] : []), ...app.guesses])].map((g) => (typeof g === 'string' ? [g, g] : g) as [string, string])} error={folder.bad('ours', ours)} />}
        <Steps of={folder} />
        <Failed of={folder} fix={(x) => check(theirs, x)} />
        {wrong(save.error)}
        {good && !good.linked && places?.docker && <details className="co-more"><summary>How to avoid the second copy</summary><p>Give both containers the same parent folder, then choose a folder inside it in {A.name}:</p><pre className="mono" tabIndex={0}>{'volumes:\n  - /srv/media:/media'}</pre></details>}
      </Sheet>
    );
  }

  const ready = isHttp(address) && (!!secret || kept) && (usesKey || !!user.trim());
  return (
    <Sheet title={A.name} onClose={onClose} main={{ label: test.busy ? 'Testing' : test.fail ? 'Test again' : 'Test and continue', busy: test.busy, disabled: !ready, onClick: () => go() }}>
      {test.busy ? <><Group><Row icon="download" title={A.name} sub={host(address)} /></Group><Steps of={test} /></> : (
        <>
          <AddressField name={A.name} port={A.port} look={`/clients/${kind}/look`} value={address} test={test} onChange={setAddress} onFix={(x) => { setAddress(x); go(x); }} />
          {q && <div className="co-gap"><Seg label="How to sign in" value={byKey ? 'key' : 'pass'} items={[['pass', 'Name and password'], ['key', 'API key']]} onChange={(k) => { setByKey(k === 'key'); test.clear(); }} /></div>}
          {usesKey ? <Field label="API key" type="password" auto="off" value={key} onChange={setKey} hint={kept ? 'Leave it empty to keep the one movo has' : 'Paste it here'} error={test.bad('key', key)} help={q ? 'In qBittorrent 5.2 or later: Options, Web UI, API key.' : 'In SABnzbd, press the gear at the top right, then the one at the top left. The API Key is on that page.'} /> : (
            <>
              <Field label="Name" value={user} onChange={setUser} hint="admin" auto="off" />
              <Field label="Password" type="password" auto="off" value={password} onChange={setPassword} hint={kept ? 'Leave it empty to keep the one movo has' : undefined} error={test.bad('password', password)} help="The ones for its web page. movo keeps them on this server." />
            </>
          )}
          <Steps of={test} />
          <Failed of={test} fix={(x) => { setAddress(x); go(x); }} />
        </>
      )}
    </Sheet>
  );
}

function Paths({ usenet }: { usenet: boolean }) {
  const q = usePlaces(), apps = useApps().data ?? [], setup = useLocation().pathname.startsWith('/setup');
  return (
    <section className="group">
      <h2>Where its downloads go</h2>
      <Load of={q}>{(p) => <>{!usenet && <Faults of={p} />}<WayPicture of={p} apps={apps} usenet={usenet} /></>}</Load>
      {!setup && <Button icon="arrow" to="/settings/places">Change where downloads go</Button>}
    </section>
  );
}

/** The same folder, seen from both sides. What comes from Usenet isn't shared, so movo always moves it: within a disk, or by a checked copy to another one. */
const Picture = ({ name, theirs, ours, linked, apart, lib, usenet }: { name: string; theirs: string; ours: string | null; linked?: boolean; apart: boolean; lib: string; usenet: boolean }) => {
  const disk = `${linked ? 'Same disk as' : apart ? 'Kept apart from' : 'Another disk than'} the library, so`, [how, text] = usenet ? (linked ? ['movo just moves it', `It goes to ${lib}. It takes no extra space, and Usenet has nothing to share.`] : ['movo copies it over', 'movo checks each copy and then deletes the first one. Usenet has nothing to share.'])
    : linked ? ['a film is stored once', `It's in ${lib} too, takes no extra space and keeps being shared.`] : ['a film is stored twice', `The second copy is for the library. The first one stays for as long as it's shared. To avoid it, ${apart ? 'give all your folders one line in the Compose file' : 'keep both on one disk'}.`];
  return (
    <figure className="co-map" aria-label={`${name} calls the folder ${theirs}, movo calls it ${ours ?? 'something else'}.${linked === undefined ? '' : ` ${disk} ${how}.`}`}>
      <div><small>{name} calls it</small><Code>{theirs}</Code></div><i aria-hidden="true" />
      <div className="co-disk"><Icon name="folder" /><b>One folder on the disk</b></div><i aria-hidden="true" />
      <div className={ours ? '' : 'co-ask'}><small>movo calls it</small><Code>{ours ?? 'Not found'}</Code></div>
      {ours && linked !== undefined && <p><Icon name={linked && !usenet ? 'link' : linked ? 'folder' : 'copy'} /><span><b>{disk} {how}</b>{text}</span></p>}
    </figure>
  );
};
