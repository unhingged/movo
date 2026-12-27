import { ago, Button, Group, many, Note, Page, Row, Slot, Tag } from '../../kit';
import { useEmail, useOpen, useSent } from './api';
import { EmailTrouble } from './EmailSheet';
import { LettersSheet } from './Letters';
import { Ways } from './Ways';

export default function Alerts() {
  const [open, setOpen] = useOpen(), email = useEmail().data, sent = useSent().data ?? [], close = () => setOpen(null), on = !!email && email.state !== 'off', waits = on ? email.waiting : 0;
  return (
    <Page title="Notifications">
      {email?.missed.map((p) => (
        <Note key={p.id} tone="need" title={`${p.name} wants a new password`} actions={<Button icon="link" label={`Make a link for ${p.name}`} onClick={() => setOpen(`link-${p.id}`)}>Make a link</Button>}>The email with the code couldn't go out. Make a link and give it to them yourself.</Note>
      ))}
      {email && <EmailTrouble of={email} />}
      <Ways open={open} onOpen={setOpen} />
      <Group>
        <Row icon="bell" title="What reaches me" sub="Everybody chooses their own, under their name" onClick={() => setOpen('mine')} />
        <Row icon="eye" title="See the emails" sub="What people get, in movo's look and as plain text" onClick={() => setOpen('letters')} />
        <Row icon="key" title="Somebody forgot their password" sub={on ? 'They can do it by email. You can also give them a link' : 'Give them a link to choose a new one'} onClick={() => setOpen('link')} />
      </Group>
      {on && (sent.length > 0 || waits > 0) && (
        <Group head="Sent lately" foot={waits ? `${many(waits, 'email')} ${waits === 1 ? 'waits' : 'wait'}${email.state === 'full' ? ' for tomorrow' : ''}.` : undefined}>
          {sent.map((s) => <Row key={s.id} icon={s.state === 'failed' ? 'warn' : 'send'} tone={s.state === 'failed' ? 'need' : undefined} title={s.subject} sub={`To ${s.to}${s.why ? `. ${s.why}` : ''}`} trail={s.state === 'failed' ? <Tag tone="need" icon="warn">Not sent</Tag> : <small>{ago(s.at)}</small>} />)}
        </Group>
      )}
      {open === 'letters' && <LettersSheet onClose={close} />}
      {open?.startsWith('link') && <Slot name="password-link" personId={open.slice(5) || undefined} onClose={close} />}
    </Page>
  );
}
