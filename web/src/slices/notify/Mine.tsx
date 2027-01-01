import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { api, keep, problem } from '../../api/client';
import { runs, usePerson } from '../../api/me';
import type { AccountForm, MyNews, NewsChoice, NewsTopic, SaveMyNews } from '../../api/types';
import { atButton, Button, CopyLine, Field, Group, Icon, Load, Row, Seg, Sheet, Toggle } from '../../kit';
import { askAgain, bare, MAIL, oneByOne, useMine, useWaiting } from './api';
import './notify.css';

const TOPIC: Partial<Record<NewsTopic, [title: string, sub?: string]>> = {
  asked: ['Somebody asks for something', 'With Approve and Decline on the phone'],
  stuck: ['Something needs me', 'A full disk, a stuck download, a file to check'],
  approved: ['My request is approved or declined'],
  ready: ['What I asked for is ready'],
  signIn: ['I sign in on a new device', "So you notice when it isn't you"],
  password: ['My password is changed', 'Always by email, to be safe'],
};
type By = 'phone' | 'email';

/** The slot "mine": each person chooses for themselves what reaches them, and how. first: somebody wanted a test email and has no address yet. */
export default function Mine({ first, onClose }: { first?: boolean; onClose: () => void }) {
  const mine = useMine();
  // Opens with its content, so that it doesn't jump and the first field gets the focus
  if (mine.isPending) return null;
  return <Sheet title="What reaches me" onClose={onClose}><Load of={mine}>{(m) => <Choices of={m} first={first} onClose={onClose} />}</Load></Sheet>;
}

interface Say { phoneOn?: boolean; own?: boolean; choice?: { topic: NewsTopic; phone?: boolean; email?: boolean } }

/** With what somebody has just pressed. */
const useNow = (m: MyNews) => useWaiting<Say>('notify', 'mine').reduce((m, { choice, ...say }) => ({ ...m, ...say, choices: m.choices.map((c) => (c.topic === choice?.topic ? { ...c, ...choice } : c)) }), m);

function Choices({ of, first, onClose }: { of: MyNews; first?: boolean; onClose: () => void }) {
  const m = useNow(of);
  const me = usePerson(), go = useNavigate(), run = runs(me), [topic, setTopic] = useState(false);
  const save = useMutation({
    ...oneByOne('notify', 'mine'),
    mutationFn: ({ phoneOn, own, choice }: Say) => api<MyNews>('PUT', '/notify/mine', { phoneOn: phoneOn ?? null, own: own ?? null, choices: choice ? [{ movo: null, phone: null, email: null, ...choice }] : null } satisfies SaveMyNews),
    onSuccess: (now) => { void askAgain(['notify', 'ntfy']); return keep(['notify', 'mine'], now); },
    ...atButton,
  });
  const some = !!(m.phones ?? m.ntfy), can = { phone: some && m.phoneOn, email: m.emailWorks && !!m.email }, own = !!m.ntfy && (m.own || !m.phones), server = own ? m.ntfy : m.phones;
  const why = [
    !can.phone && (some ? 'Phone is empty until you switch it on above.' : `Phone is empty because ${run ? 'notifications are off on this server.' : `${m.owner} hasn't switched it on.`}`),
    !can.email && (m.emailWorks ? 'Email is empty until you add your address.' : `Email is empty because ${run ? 'it isn\'t set up on this server.' : `${m.owner} hasn't set it up.`}`),
  ].filter(Boolean).join(' ');
  return (
    <>
      {m.emailWorks && <Address key={m.email} of={m.email} first={first} />}
      {some && <Group><Row className="no-mine" icon="phone" title="My phone" sub={m.phoneOn ? 'Allowed on the phone' : 'Hears nothing yet'} trail={<>{m.phoneOn && !topic && !m.ntfy && <Button onClick={() => setTopic(true)}>My topic</Button>}<Toggle on={m.phoneOn} label="Notifications on my phone" onChange={(on) => { setTopic(on); save.mutate({ phoneOn: on }); }} /></>} /></Group>}
      <section className="group no-table">
        <h2>Tell me when</h2>
        <div className="rows">
          <div className="no-tr head" aria-hidden="true"><span /><span><Icon name="phone" />Phone</span><span><Icon name="mail" />Email</span></div>
          {m.choices.map((c) => TOPIC[c.topic] && (
            <Topic key={c.topic} of={c} title={TOPIC[c.topic]![0]} sub={TOPIC[c.topic]![1]} cell={(by) => (
              <button type="button" className="no-cell" role="checkbox" aria-checked={can[by] && c[by]} aria-label={`${TOPIC[c.topic]![0]}, by ${by}`} disabled={!can[by]} onClick={() => save.mutate({ choice: { topic: c.topic, [by]: !c[by] } })}><i>{can[by] && c[by] && <Icon name="check" />}</i></button>
            )} />
          ))}
        </div>
        {why && <p className="foot">{why}</p>}
      </section>
      {m.phoneOn && m.topic && server && (topic || m.ntfy) && (
        <section className="group">
          <h2>On my phone, through</h2>
          {m.phones && m.ntfy && <Seg label="Which server" items={[['', bare(m.phones)], ['1', 'Our own server']]} value={own ? '1' : ''} onChange={(v) => save.mutate({ own: v === '1' })} />}
          <p className="foot">{own ? 'In the ntfy app, tap the plus and paste both.' : 'In the ntfy app, tap the plus and paste the topic.'}</p>
          <CopyLine label="My topic" value={m.topic} />
          {own && <CopyLine label="Server" value={server} />}
        </section>
      )}
      {run && (!some || !m.emailWorks) && <div className="acts no-end"><Button icon="settings" onClick={() => { onClose(); go('/settings/notifications'); }}>Set up how movo reaches people</Button></div>}
    </>
  );
}

const Topic = ({ of: c, title, sub, cell }: { of: NewsChoice; title: string; sub?: string; cell: (by: By) => ReactNode }) => (
  <div className="no-tr" role="group" aria-label={title} data-k={c.topic}>
    <p><b>{title}</b>{sub && <small>{sub}</small>}</p>
    {c.always ? <><span className="no-cell"><Icon name="minus" label="Never by phone" /></span><span className="no-cell"><Icon name="lock" label="Always by email" /></span></> : <>{cell('phone')}{cell('email')}</>}
  </div>
);

function Address({ of, first }: { of: string | null; first?: boolean }) {
  const [typed, setTyped] = useState(of ?? ''), v = typed.trim(), changed = v !== (of ?? '');
  const save = useMutation({
    mutationFn: () => api('PUT', '/account', { name: null, email: v || null } satisfies AccountForm),
    onSuccess: () => askAgain(['me'], ['notify', 'mine'], ['people']),
  });
  return (
    <Field label="My email" type="email" auto="email" value={typed} onChange={(t) => { setTyped(t); save.reset(); }} hint="you@example.com" end={changed && (!v || MAIL.test(v)) && <Button busy={save.isPending} onClick={() => save.mutate()}>Save</Button>}
      help={`${first && !of ? 'Add your own email first. ' : ''}movo uses it only to write to you, and Resend delivers it. Leave it empty if you don't want email.`}
      error={v.length > 5 && /\s|@.*@/.test(v) ? "This isn't an email address yet." : problem(save.error, 'email') ? 'Somebody here already uses this address' : problem(save.error)} />
  );
}
