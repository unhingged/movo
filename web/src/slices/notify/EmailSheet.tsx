import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiProblem, problem, queries } from '../../api/client';
import { usePerson } from '../../api/me';
import type { AccountForm, EmailDraft, EmailStep, EmailView, SaveEmailDraft, SendTest } from '../../api/types';
import { Button, Code, Field, Group, Icon, Load, many, Note, Row, Sheet, useAsk, useToast, type Tone } from '../../kit';
import { askAgain, keepEmail, MAIL, oneByOne, rest, useEmail } from './api';
import { Out, Paste, Stages, type Stage } from './pieces';

const DOMAIN = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/, KEY = /^re_[A-Za-z0-9_]{5,}$/, LEFT = /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/i;

/** Where a refusal belongs, and what it is called. */
const WRONG: Record<string, [step: EmailStep | null, title: (domain: string) => string, tone: Tone, text?: string]> = {
  key: ['key', () => 'Resend refuses this key', 'fail'],
  records: ['records', (d) => `${d} isn't verified yet`, 'need', 'Look at it in Resend. If a record is marked as missing, compare it with what you pasted. If they are all there, it only needs time. Close this and come back later. The rest is saved.'],
  'own-address': ['domain', () => 'This one only writes to yourself', 'fail'],
  from: ['from', () => "Resend doesn't accept this address", 'fail'],
  full: [null, () => "Today's 100 emails are used up", 'need'],
};

const saveDraft = (say: Partial<SaveEmailDraft>) => api<EmailView>('PUT', '/email/draft', { did: null, domain: null, key: null, from: null, again: null, ...say } satisfies SaveEmailDraft);

/** onMine opens What reaches me, where people type their own address. */
export function EmailSheet({ onClose, onMine }: { onClose: () => void; onMine: () => void }) {
  const email = useEmail(), e = email.data;
  if (!e) return <Sheet title="Email" cancel="Close" onClose={onClose}><Load of={email}>{() => null}</Load></Sheet>;
  return e.state === 'off' || e.draft ? <Steps of={e} onClose={onClose} /> : <Works of={e} onClose={onClose} onMine={onMine} />;
}

function Steps({ of: e, onClose }: { of: EmailView; onClose: () => void }) {
  const me = usePerson(), toast = useToast(), d: EmailDraft = e.draft ?? { done: [], domain: null, key: null, from: null };
  const [domain, setDomain] = useState(d.domain ?? ''), [key, setKey] = useState(''), [left, setLeft] = useState(d.from?.split('@')[0] ?? 'movo'), [to, setTo] = useState(me.email ?? '');
  const [none, setNone] = useState(false), [sent, setSent] = useState(false), [lost, setLost] = useState(false), [wrong, setWrong] = useState<ApiProblem | null>(null);

  const save = useMutation({ ...oneByOne('notify', 'email', 'draft'), mutationFn: saveDraft, onSuccess: (now) => { setKey(''); return keepEmail(now); } });
  const test = useMutation({
    mutationFn: () => api('POST', '/email/test', { to: to.trim() } satisfies SendTest),
    onMutate: () => { setLost(false); setWrong(null); },
    onSuccess: () => setSent(true),
    onError: (x) => {
      setSent(false);
      const step = x instanceof ApiProblem ? WRONG[x.code]?.[0] : null;
      if (x instanceof ApiProblem) setWrong(x);
      if (step) again(step);
    },
  });
  const finish = useMutation({
    mutationFn: async () => {
      const now = await api<EmailView>('POST', '/email/on');
      // The address they just used is theirs, so movo writes there from now on. When somebody else has it, that stays theirs
      if (!me.email) await api('PUT', '/account', { name: null, email: to.trim() } satisfies AccountForm).then(() => queries.invalidateQueries({ queryKey: ['me'] }), () => {});
      return now;
    },
    onSuccess: (now) => { keepEmail(now); void askAgain(['notify', 'mine']); toast('Email is on'); onClose(); },
  });
  const keep = useMutation({ mutationFn: () => api<EmailView>('DELETE', '/email/draft'), onSuccess: keepEmail });
  const without = () => keep.mutate(undefined, { onSuccess: () => { onClose(); toast('No email for now. You can add it any time in Settings'); } });

  const did = (step: EmailStep, say: Partial<SaveEmailDraft> = {}) => { if (wrong && WRONG[wrong.code]?.[0] === step) setWrong(null); save.mutate({ did: step, ...say }); };
  const again = (step: EmailStep) => { setSent(false); save.mutate({ again: [step] }); };
  const about = (step: EmailStep | null) => {
    const x = wrong ?? (save.error instanceof ApiProblem && save.error.code === 'own-address' ? save.error : null), w = x && WRONG[x.code];
    if (!w || w[0] !== step) return null;
    const title = w[1](d.domain ?? 'This domain');
    return <Note tone={w[2]} title={title}>{w[3] ?? rest(title, x.message)}</Note>;
  };
  const name = domain.trim().toLowerCase(), odd = name.length > 3 && /[@:/\s]|\.$/.test(name), address = to.trim();
  const is = (step: EmailStep) => d.done.includes(step);

  const stages: (Stage & { main: { label: string; onClick: () => void; busy?: boolean; disabled?: boolean } })[] = [
    { title: 'Make a free Resend account', done: is('account'), main: { label: 'I have an account', onClick: () => did('account') }, now: { text: 'Resend is the company that delivers the emails. A free account sends 100 a day and 3,000 a month.', link: ['Open resend.com', 'https://resend.com/signup'] } },
    {
      title: 'Add a domain you own', done: is('domain'), got: <Code>{d.domain}</Code>, onAgain: () => again('domain'),
      main: { label: "It's added", onClick: () => did('domain', { domain: name }), disabled: !DOMAIN.test(name) },
      now: {
        text: <>In Resend, choose <b>Add Domain</b>. A part of your domain, such as movo.example.com, is best. Your website and your own email stay as they are.</>, link: ['Open Domains in Resend', 'https://resend.com/domains'],
        children: (
          <>
            {about('domain')}
            <Field label="The domain you added" value={domain} onChange={setDomain} hint="movo.example.com" mode="url" end={!DOMAIN.test(name) && <Paste onText={setDomain} />} error={(save.error instanceof ApiProblem && save.error.code === 'own-address' ? undefined : problem(save.error, 'domain')) ?? (odd ? 'Only the name, such as movo.example.com. No https:// and no @.' : undefined)} />
            <Button className="no-side" onClick={() => setNone(!none)}>{none ? 'I do have a domain' : "I don't have a domain"}</Button>
            {none && (
              <div className="no-ways">
                <p>A domain is a name on the internet that belongs to you. Resend writes to other people only from one, so there are two ways on.</p>
                <section><h4>Buy one</h4><p>You pay for it every year. Many companies sell them, two of them are here. Then carry on with this list.</p><div className="acts"><Out to="https://www.cloudflare.com/">Cloudflare</Out><Out to="https://www.namecheap.com/">Namecheap</Out></div></section>
                <section><h4>Go on without email</h4><p>Phones still get everything. When somebody forgets a password, you give them a link yourself.</p><div className="acts"><Button busy={keep.isPending} onClick={without}>Go on without email</Button></div></section>
              </div>
            )}
          </>
        ),
      },
    },
    {
      title: 'Copy the records, then wait for Verified', done: is('records'), got: 'Verified', again: 'Look again', onAgain: () => again('records'),
      main: { label: 'It says Verified', onClick: () => did('records') },
      now: {
        text: 'Resend now shows a few records. They are short lines that prove the domain is yours.',
        children: (
          <>
            {about('records')}
            <ol className="no-sub">
              <li>Open your domain where you bought it, and look for <b>DNS</b>.</li>
              <li>Add one record for each line in Resend. Copy the type, the name and the value exactly. On Cloudflare, choose DNS only.</li>
              <li>Wait until Resend says <b>Verified</b>. Often that takes 15 minutes, at most three days.</li>
            </ol>
            <div className="acts"><Out to="https://resend.com/domains">Your records in Resend</Out><Out to="https://resend.com/docs/knowledge-base/introduction">Pictures for your provider</Out></div>
            <p className="no-tip"><Icon name="clock" /><span>You can close this. movo remembers where you were.</span></p>
          </>
        ),
      },
    },
    {
      title: 'Make a key for movo', done: is('key') && !!d.key, got: <Code>{d.key}</Code>, again: 'New key', onAgain: () => again('key'),
      main: { label: 'Use this key', onClick: () => did('key', { key: key.trim() }), disabled: !KEY.test(key.trim()) },
      now: {
        text: <>In Resend, choose <b>Create API Key</b>. Then movo may send, and nothing else.</>,
        children: (
          <>
            {about('key')}
            <dl className="no-set"><div><dt>Name</dt><dd>movo</dd></div><div><dt>Permission</dt><dd>Sending access</dd></div><div><dt>Domain</dt><dd>{d.domain}</dd></div></dl>
            <div className="acts"><Out to="https://resend.com/api-keys">Open API Keys in Resend</Out></div>
            <Field label="The key" type="password" value={key} onChange={setKey} hint="re_" end={!KEY.test(key.trim()) && <Paste onText={setKey} />} help="Resend shows it only once. movo keeps it on this server and never shows it again." error={problem(save.error, 'key') ?? (key.trim().length > 2 && !key.trim().startsWith('re_') ? 'A key from Resend starts with re_. Copy it again.' : undefined)} />
          </>
        ),
      },
    },
    {
      title: 'The address movo writes from', done: is('from') && !!d.from, got: <Code>{d.from}</Code>, onAgain: () => again('from'),
      main: { label: 'Use this address', onClick: () => did('from', { from: left.trim() }), disabled: !LEFT.test(left.trim()) },
      now: { text: 'People see it as the sender. It needs no mailbox.', children: <>{about('from')}<Field label="Address" value={left} onChange={setLeft} end={<span className="no-at">@{d.domain}</span>} error={problem(save.error, 'from') ?? (!LEFT.test(left.trim()) ? 'Letters, numbers, dots and dashes only.' : undefined)} /></> },
    },
    {
      title: 'Send yourself a test', done: false,
      main: sent ? { label: 'Yes, it arrived', onClick: () => finish.mutate(), busy: finish.isPending } : { label: test.isPending ? 'Sending' : 'Send the test', onClick: () => test.mutate(), busy: test.isPending, disabled: !MAIL.test(address) },
      now: sent ? {
        children: (
          <>
            <Note tone="ready" title="Sent. Did it arrive?">It went to {address}, with the subject "movo can send email". It can take a minute.</Note>
            {lost && (
              <ul className="no-sub">
                <li>Look in the spam folder. If it's there, mark it as wanted, and add the <b>DMARC</b> record Resend suggests.</li>
                <li>Check the address above for a typing mistake.</li>
                <li>In Resend, open Emails. It shows what happened to each one.</li>
              </ul>
            )}
            <div className="acts">{lost ? <Button busy={test.isPending} onClick={() => test.mutate()}>Send it again</Button> : <Button onClick={() => setLost(true)}>It didn't arrive</Button>}</div>
          </>
        ),
      } : {
        text: "The key can only send, so movo can't look anything up in Resend. If this arrives, everything is right.",
        children: (
          <>
            {about(null)}
            {wrong && !WRONG[wrong.code] && !wrong.field && <Note tone="fail" title="The test didn't go out">{wrong.message}</Note>}
            <Field label="Your email" type="email" auto="email" value={to} onChange={setTo} hint="you@example.com" disabled={test.isPending} error={wrong && !WRONG[wrong.code] && wrong.field ? wrong.message : address.length > 5 && /\s|@.*@/.test(address) ? "This isn't an email address yet." : undefined} />
            {wrong?.code === 'full' && <div className="acts"><Button busy={finish.isPending} onClick={() => finish.mutate()}>Finish now, test tomorrow</Button></div>}
          </>
        ),
      },
    },
  ];

  const now = stages.find((s) => !s.done)!, bad = problem(save.error) ?? problem(finish.error) ?? problem(keep.error);
  return (
    <Sheet title="Email" cancel="Close" onClose={onClose} main={{ ...now.main, busy: now.main.busy || save.isPending }}>
      <p className="soft no-lead">movo sends email through an account that belongs to you. Do these six steps in order.{e.state !== 'off' && ' Until you finish, everything stays as it is.'}</p>
      <Stages of={stages} />
      {bad && <Note tone="fail" title={bad} />}
      {e.state !== 'off' && <div className="acts no-end"><Button busy={keep.isPending} onClick={() => keep.mutate()}>Keep what I have</Button></div>}
    </Sheet>
  );
}

function Works({ of: e, onClose, onMine }: { of: EmailView; onClose: () => void; onMine: () => void }) {
  const me = usePerson(), toast = useToast(), ask = useAsk(), again = useAgain();
  const redo = useMutation({ ...oneByOne('notify', 'email', 'draft'), mutationFn: (again: EmailStep[]) => saveDraft({ again }), onSuccess: keepEmail });
  const test = useMutation({ mutationFn: () => api('POST', '/email/test', { to: me.email ?? '' }), onSuccess: () => toast(`Sent to ${me.email}`) });
  const undo = useMutation({ mutationFn: () => api<EmailView>('POST', '/email/undo'), onSuccess: keepEmail, onError: (x) => toast(x.message) });
  const off = useMutation({ mutationFn: () => api<EmailView>('DELETE', '/email'), onSuccess: (now) => { const back = undo.mutate; keepEmail(now); onClose(); toast('Email is off', () => back()); } });
  const bad = (test.error ?? redo.error ?? off.error) as Error | null;
  const send = () => {
    if (!me.email) { onMine(); toast('Add your own email first'); } else if (e.state === 'full') again.mutate(); else test.mutate();
  };
  const stop = async () => { if (await ask({ title: 'Turn off email?', text: "movo forgets the key. People can't choose a new password by themselves any more, and invites go by link only.", ok: 'Turn off', danger: true })) off.mutate(); };
  return (
    <Sheet title="Email" cancel="Close" onClose={onClose}>
      <EmailTrouble of={e} />
      {bad && <Note tone="fail" title="That didn't work">{bad.message}</Note>}
      <Group head="Through your Resend account">
        <Row icon="mail" title="Writes from" sub={<Code>{e.from}</Code>} trail={<Button label="Change the address" onClick={() => redo.mutate(['domain', 'records', 'key', 'from'])}>Change</Button>} />
        <Row icon="key" title="Key" sub={<><Code>{e.key}</Code>. It's on this server, and movo never shows it</>} trail={<Button onClick={() => redo.mutate(['key'])}>New key</Button>} />
        <Row icon="gauge" title="Sent today" sub={e.dayLimit ? `${e.sentToday} of ${e.dayLimit}. movo keeps the last ${e.kept} for passwords and invites` : `${e.sentToday}. Your plan has no daily limit`} />
      </Group>
      <div className="acts no-end">
        <Button icon="send" busy={test.isPending || again.isPending} onClick={send}>Send me a test</Button>
        <Button danger busy={off.isPending} onClick={() => void stop()}>Turn off email</Button>
      </div>
    </Sheet>
  );
}

function useAgain() {
  const toast = useToast();
  return useMutation({ mutationFn: () => api<EmailView>('POST', '/email/again'), onSuccess: (now) => { keepEmail(now); toast(now.state === 'full' ? 'Resend still says the limit is reached' : now.state === 'works' && !now.trouble ? 'Resend sends again' : 'It still doesn\'t work'); }, onError: (x) => toast(x.message) });
}

/** What is wrong with email now, or nothing. */
export function EmailTrouble({ of: e }: { of: EmailView }) {
  const again = useAgain();
  if (e.state === 'off' || !(e.trouble || e.failed || e.state === 'full')) return null;
  const n = e.waiting, waits = n ? ` ${many(n, 'email')} ${n === 1 ? 'waits and goes out by itself' : 'wait and go out by themselves'}.` : '';
  const left = e.again ? Math.max(1, Math.ceil((Date.parse(e.again) - Date.now()) / 60_000)) : 0, when = left < 60 ? many(left, 'minute') : many(Math.round(left / 60), 'hour');
  const [tone, title, text]: [Tone, string, string] = e.state === 'full' ? ['need', `Today's ${e.dayLimit ?? 100} emails are used up`, `Resend starts again at midnight UTC, in ${when}. ${n ? `${many(n, 'email')} ${n === 1 ? 'waits' : 'wait'} until then and ${n === 1 ? 'goes' : 'go'} out by ${n === 1 ? 'itself' : 'themselves'}. ` : ''}Phones still get everything. Resend counts all emails of your account, not only movo's.`]
    : e.state === 'refused' ? ['fail', "Email doesn't work", `${e.trouble}${waits}`]
      : e.trouble ? ['need', "Emails don't go out", `${e.trouble}${waits}`] : ['need', `${many(e.failed, 'email')} couldn't be sent`, 'Under Sent lately it says why.'];
  return <Note tone={tone} title={title} actions={<Button busy={again.isPending} onClick={() => again.mutate()}>Try again now</Button>}>{text}</Note>;
}
