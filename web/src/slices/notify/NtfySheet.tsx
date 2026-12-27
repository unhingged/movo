import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiProblem, problem } from '../../api/client';
import type { NtfyDraft, NtfyStep, NtfyView, SaveNtfyDraft, ServerView } from '../../api/types';
import { Button, Code, copyText, Field, Group, list, Load, Note, Row, Sheet, Toggle, useToast } from '../../kit';
import { askAgain, keepNtfy, LOCAL, oneByOne, rest, useNtfy, useServer } from './api';
import { Apps, Bubble, Out, Paste, Stages, type Stage } from './pieces';

/** movo makes the key for ntfy itself, so there is one command to run. It needs no password: the hash belongs to nothing. */
const random = (n: number, letters: string) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => letters[x % letters.length]).join('');
const SMALL = 'abcdefghijklmnopqrstuvwxyz0123456789', HASH = `$2a$10$${random(53, `./ABCDEFGHIJKLMNOPQRSTUVWXYZ${SMALL}`)}`;

/** Windows breaks lines and quotes differently, so there it is one line. */
function command(address: string, key: string, iphone: boolean, windows: boolean) {
  const set = (name: string, value: string) => (windows ? `-e '${name}=${value}'` : `-e ${name}='${value}'`);
  return [
    'docker run -d --name ntfy --restart unless-stopped', `-p ${new URL(address).port || '80'}:80 -v ntfy:/var/lib/ntfy`, `-e NTFY_BASE_URL=${address}`, '-e NTFY_CACHE_FILE=/var/lib/ntfy/cache.db', '-e NTFY_AUTH_FILE=/var/lib/ntfy/user.db', '-e NTFY_AUTH_DEFAULT_ACCESS=deny-all',
    set('NTFY_AUTH_USERS', `movo:${HASH}:user`), set('NTFY_AUTH_ACCESS', 'movo:movo-*:wo,everyone:movo-*:ro'), set('NTFY_AUTH_TOKENS', `movo:${key}`), ...(iphone ? ['-e NTFY_UPSTREAM_BASE_URL=https://ntfy.sh'] : []), 'binwiederhier/ntfy serve',
  ].join(windows ? ' ' : ' \\\n  ');
}

const ADDRESS = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i, KEY = /^tk_\w{10,}$/, PLAIN = 'It starts with http:// or https://, such as http://192.168.1.20:2586.';

export function NtfySheet({ onClose }: { onClose: () => void }) {
  const ntfy = useNtfy(), server = useServer(), n = ntfy.data;
  if (!n || !server.data) return <Sheet title="Your own ntfy server" size="l" cancel="Close" onClose={onClose}><Load of={n ? server : ntfy}>{() => null}</Load></Sheet>;
  return n.on ? <Works of={n} onClose={onClose} /> : <Steps of={n.draft ?? { done: [], address: null, key: null, topic: null }} server={server.data} onClose={onClose} />;
}

/** The key movo made for the command. Only this page knows it: the server keeps it, and never gives one back. */
let made: string | null = null;

function Steps({ of: d, server, onClose }: { of: NtfyDraft; server: ServerView; onClose: () => void }) {
  const toast = useToast(), host = new URL(server.home).hostname, local = LOCAL.test(host);
  // A list that is just beginning gets its key here. The server hears it with the first press
  if (!d.key) made ??= `tk_${random(29, SMALL)}`;
  const [address, setAddress] = useState(d.address ?? `http://${host}:2586`), [key, setKey] = useState(made ?? ''), [iphone, setIphone] = useState(true), [have, setHave] = useState(false);
  const [sent, setSent] = useState(false), [lost, setLost] = useState(false), [wrong, setWrong] = useState<ApiProblem | null>(null);
  const save = useMutation({ ...oneByOne('notify', 'ntfy', 'draft'), mutationFn: (say: Partial<SaveNtfyDraft>) => api<NtfyView>('PUT', '/notify/ntfy/draft', { did: null, key: null, again: null, ...say } satisfies SaveNtfyDraft), onSuccess: keepNtfy });
  const connect = useMutation({ mutationFn: () => api<NtfyView>('POST', '/notify/ntfy/connect', { address: typed, key: key.trim() || null }), onMutate: () => setWrong(null), onSuccess: keepNtfy, onError: (x) => { if (x instanceof ApiProblem) setWrong(x); } });
  const test = useMutation({
    mutationFn: () => api('POST', '/notify/ntfy/test'),
    onMutate: () => { setLost(false); setWrong(null); },
    onSuccess: () => setSent(true),
    onError: (x) => { setSent(false); if (x instanceof ApiProblem) { setWrong(x); if (x.field) again('connect'); } },
  });
  const finish = useMutation({ mutationFn: () => api<NtfyView>('POST', '/notify/ntfy/on'), onSuccess: (now) => { keepNtfy(now); made = null; void askAgain(['notify', 'mine']); toast('ntfy is connected'); onClose(); } });

  const did = (step: NtfyStep) => save.mutate({ did: step, ...(d.key || have || !made ? {} : { key: made }) });
  const again = (step: NtfyStep) => { setSent(false); save.mutate({ again: step }); };
  const fresh = () => { made = `tk_${random(29, SMALL)}`; setKey(made); save.mutate({ key: made }); };
  const turn = () => { setHave(!have); setKey(have ? made ?? '' : ''); setWrong(null); };
  const typed = address.trim().replace(/\/$/, ''), good = ADDRESS.test(typed), fits = !key.trim() || KEY.test(key.trim());
  const line = made && good ? command(typed, made, iphone, server.runs.includes('Windows')) : '';
  const phone = <div className="no-line"><p><b>Somebody here has an iPhone</b><span>Apple wakes a phone only through one central server. ntfy.sh is told that something arrived, not what. The iPhone then reads it from yours.</span></p><Toggle on={iphone} onChange={setIphone} label="Somebody here has an iPhone" /></div>;
  const refused = wrong && (wrong.code === 'key' ? 'ntfy refuses this key' : wrong.message.startsWith('Nothing answers') ? 'Nothing answers at this address' : 'ntfy didn\'t take it');

  const stages: (Stage & { main: NonNullable<Stage['main']> })[] = [
    have ? {
      title: 'Get two things from your ntfy', done: d.done.includes('run'), got: 'It runs already', onAgain: () => again('run'), main: { label: 'I have them', onClick: () => did('run') },
      now: { text: 'movo needs a key, called a token. Run this on that server, with your own ntfy user in place of NAME.', copy: [['Make a key', 'ntfy token add NAME'], ...(iphone ? [['For iPhones, one line in server.yml', 'upstream-base-url: "https://ntfy.sh"'] as [string, string]] : [])], children: <>{phone}<Button className="no-side" onClick={turn}>I don't run it yet</Button></> },
    } : {
      title: 'Run ntfy', done: d.done.includes('run'), got: 'Running', onAgain: () => again('run'), main: { label: "It's running", onClick: () => did('run'), disabled: !made && !d.key },
      now: {
        text: 'ntfy is a small free program that passes messages to phones. This command needs Docker. Paste it in a terminal on the computer that runs movo.',
        children: (
          <>
            {local && <><Note tone="need" title="Phones can't find this address">"localhost" means the phone itself there. Type the address of this computer at home, such as 192.168.1.20.</Note><Field label="Address ntfy will have" value={address} onChange={setAddress} mode="url" error={good || !typed ? undefined : PLAIN} /></>}
            {line ? <Block label="Command, with a key movo made" text={line} /> : !made && <><p>The command you copied before still works. If you lost it, movo makes a new one with a new key.</p><div className="acts"><Button busy={save.isPending} onClick={fresh}>Show a new command</Button></div></>}
            {phone}
            <div className="acts"><Button onClick={turn}>I already run ntfy</Button><Out to="https://docs.ntfy.sh/install/">Without Docker</Out></div>
          </>
        ),
      },
    },
    {
      title: 'Connect movo to it', done: d.done.includes('connect'), got: <Code>{d.address}</Code>, onAgain: () => again('connect'), main: { label: connect.isPending ? 'Connecting' : 'Connect', onClick: () => connect.mutate(), busy: connect.isPending, disabled: !good || !fits || !key.trim() && (have || !d.key) },
      now: {
        text: have ? 'Paste both here.' : 'Filled in from the command. Change the address if ntfy runs on another computer.',
        children: (
          <>
            {wrong && <Note tone="fail" title={refused}>{rest(refused!, wrong.message)}</Note>}
            <Field label="Address of ntfy" value={address} onChange={setAddress} mode="url" error={good || typed.length < 8 ? undefined : PLAIN} />
            <Field label="Key" type="password" value={key} onChange={setKey} hint="tk_" end={have && !KEY.test(key.trim()) && <Paste onText={setKey} />} help={!key && d.key && !have ? 'Leave it empty to use the one from the command.' : undefined} error={fits ? undefined : 'A key from ntfy starts with tk_.'} />
          </>
        ),
      },
    },
    { title: 'Install the ntfy app on your phone', done: d.done.includes('app'), got: 'Installed', onAgain: () => again('app'), main: { label: "It's installed", onClick: () => did('app') }, now: { text: "It is free, and separate from movo's app.", children: <Apps /> } },
    {
      title: 'Subscribe to your topic', done: d.done.includes('topic'), got: <Code>{d.topic}</Code>, onAgain: () => again('topic'), main: { label: "I'm subscribed", onClick: () => did('topic') },
      now: { text: 'In the ntfy app, tap the plus. Paste the topic, choose to use another server, and paste the address.', copy: [['Your topic', d.topic ?? ''], ['Server', d.address ?? typed]], children: <p className="no-tip">A topic is a channel. The end of its name is random, so nobody can guess it. Everybody else finds theirs under What reaches me.</p> },
    },
    {
      title: 'Send a test', done: false, main: sent ? { label: 'Yes, it arrived', onClick: () => finish.mutate(), busy: finish.isPending } : { label: 'Send a test', onClick: () => test.mutate(), busy: test.isPending },
      now: {
        text: sent ? undefined : 'The test has two buttons, like a real request.',
        children: (
          <>
            {wrong && !wrong.field && <Note tone="fail" title="The test didn't go out">{wrong.message}</Note>}
            {sent && <Note tone="ready" title="Sent. Did it arrive?">It looks like this.</Note>}
            <Bubble title="Áron asks for Past Lives" text="Movie, 2023" acts={['Approve', 'Decline']} />
            {lost && <ul className="no-sub"><li>Compare the topic and the server in the ntfy app with step 4.</li><li>The phone has to reach your ntfy server. Try at home, on the same Wi-Fi.</li><li>On an iPhone, a message that only says "New message" means the phone couldn't reach your server.</li></ul>}
            {sent && <div className="acts">{lost ? <Button busy={test.isPending} onClick={() => test.mutate()}>Send it again</Button> : <Button onClick={() => setLost(true)}>It didn't arrive</Button>}</div>}
          </>
        ),
      },
    },
  ];
  const now = stages.find((s) => !s.done)!, bad = problem(save.error) ?? problem(finish.error);
  return (
    <Sheet title="Your own ntfy server" size="l" cancel="Close" onClose={onClose} main={{ ...now.main, busy: now.main.busy || save.isPending }}>
      <p className="soft no-lead">For people who want nothing between movo and the phone. It takes more work than the other two.</p>
      <Stages of={stages} />
      {bad && <Note tone="fail" title={bad} />}
    </Sheet>
  );
}

function Block({ label, text }: { label: string; text: string }) {
  const [said, setSaid] = useState('');
  return (
    <div className="no-block">
      <div className="no-block-top"><small>{label}</small><Button icon={said === 'Copied' ? 'check' : 'copy'} label="Copy the command" onClick={async () => { setSaid((await copyText(text)) ? 'Copied' : 'Select it and copy'); setTimeout(() => setSaid(''), 2000); }}>{said || 'Copy'}</Button></div>
      <pre className="mono" tabIndex={0} role="region" aria-label={label}>{text}</pre>
      <span className="gone" role="status">{said}</span>
    </div>
  );
}

function Works({ of: n, onClose }: { of: NtfyView; onClose: () => void }) {
  const toast = useToast();
  const undo = useMutation({ mutationFn: () => api<NtfyView>('POST', '/notify/ntfy/undo'), onSuccess: keepNtfy, onError: (x) => toast(x.message) });
  const off = useMutation({ mutationFn: () => api<NtfyView>('DELETE', '/notify/ntfy'), onSuccess: (now) => { const back = undo.mutate; keepNtfy(now); onClose(); toast('ntfy is disconnected', () => back()); } });
  return (
    <Sheet title="Your own ntfy server" size="l" cancel="Close" onClose={onClose}>
      {n.trouble && <Note tone="fail" title="Your ntfy server doesn't take messages">{n.trouble}</Note>}
      {problem(off.error) && <Note tone="fail" title={problem(off.error)} />}
      <Group head="Connected" foot="Approve and Decline are pressed on the phone and go straight to movo. They work where the phone can reach movo.">
        <Row icon="server" title="Address" sub={<Code>{n.address}</Code>} />
        <Row icon="key" title="Key" sub={n.key ? <><Code>{n.key}</Code>. It's on this server, and movo never shows it</> : 'None. This server takes messages without one'} />
        <Row icon="people" title="Who uses it" sub={list(n.users) || 'Nobody yet'} />
      </Group>
      <div className="acts no-end"><Button danger busy={off.isPending} onClick={() => off.mutate()}>Disconnect</Button></div>
    </Sheet>
  );
}
