import { Group, Load, Row, Tag } from '../../kit';
import { bare, EMAIL_STEPS, nextOf, NTFY_STEPS, useEmail, useNtfy } from './api';
import { EmailSheet } from './EmailSheet';
import Mine from './Mine';
import { NtfySheet } from './NtfySheet';
import { PhoneSheet } from './PhoneSheet';
import './notify.css';

const NEXT = ['make a free Resend account', 'add a domain you own', 'copy the records, then wait for Verified', 'make a key for movo', 'the address movo writes from', 'send yourself a test'];
const On = () => <Tag tone="ready" icon="check">On</Tag>, Off = () => <span className="no-off">Off</span>, Half = ({ at, of }: { at: number; of: number }) => <Tag tone="run" icon="clock">Step {at} of {of}</Tag>, Broken = () => <Tag tone="fail" icon="stop">Doesn't work</Tag>;

/** The three ways to reach people, one row each. Setup and settings both show these. */
export function Ways({ open, onOpen }: { open: string | null; onOpen: (which: string | null) => void }) {
  const email = useEmail(), ntfy = useNtfy(), close = () => onOpen(null);
  return (
    <Load of={{ data: email.data && ntfy.data, error: email.error ?? ntfy.error, refetch: () => Promise.all([email.refetch(), ntfy.refetch()]) }}>{(n) => {
      const e = email.data!, at = nextOf(EMAIL_STEPS, e.draft?.done ?? []);
      return (
        <>
          <Group className="no-three" foot="Phones are best for news. Email sends invites, and lets people choose a new password by themselves.">
            <Row icon="phone" title="Phone notifications" sub={n.phones.on ? 'For everybody who allows them on their phone' : 'Free, and only a switch'} trail={!n.phones.on ? <Off /> : n.phones.trouble ? <Broken /> : <On />} onClick={() => onOpen('phones')} />
            <Row icon="mail" title="Email" sub={e.draft ? `Next: ${NEXT[at]}` : e.state === 'off' ? 'Free, through your own Resend account. You need a domain' : `From ${e.from}`} trail={e.draft ? <Half at={at + 1} of={6} /> : e.state === 'off' ? <Off /> : e.state === 'full' ? <Tag tone="need" icon="warn">Full for today</Tag> : e.state === 'refused' ? <Broken /> : <On />} onClick={() => onOpen('email')} />
            <Row icon="server" title="Your own ntfy server" sub={n.on ? bare(n.address!) : 'Nothing in between, but more to look after'} trail={n.on ? (n.trouble ? <Broken /> : <On />) : n.draft ? <Half at={nextOf(NTFY_STEPS, n.draft.done) + 1} of={5} /> : <Off />} onClick={() => onOpen('ntfy')} />
          </Group>
          {open === 'phones' && <PhoneSheet onClose={close} />}
          {open === 'email' && <EmailSheet onClose={close} onMine={() => onOpen('first')} />}
          {open === 'ntfy' && <NtfySheet onClose={close} />}
          {(open === 'mine' || open === 'first') && <Mine first={open === 'first'} onClose={close} />}
        </>
      );
    }}</Load>
  );
}
