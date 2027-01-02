import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { short } from '@/api/address';
import { problem, usePerson } from '@/api/client';
import { EMAIL, inviteLink, leaves, ROLE, sendInvite, sendPasswordLink, useDoorView, works } from '@/api/people';
import type { InviteLink, PasswordLink, Reach } from '@/api/types';
import { Button, CopyButton, Field, Group, Note, Qr, Row, WrongHere } from '@/kit';
import { CORNER, FIXED, haptic, LIFT, T, useColours, useDark, useLarge } from '@/look';

/** Something to copy, with its button. A code is shown whole, because somebody may have to read it out. */
export function CopyRow({ label, text, link }: { label: string; text: string; /** Nobody reads out a whole link, so its middle may be left out */ link?: boolean }) {
  const large = useLarge();
  return (
    <View style={{ flexDirection: large ? 'column' : 'row', alignItems: large ? 'flex-start' : 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 }}>
      <View accessible style={{ flex: large ? undefined : 1, minWidth: 0 }}><T kind="tiny" tone="label2">{label}</T><T selectable={!link} numberOfLines={link ? 1 : undefined} ellipsizeMode="middle" kind="small" style={{ fontFamily: FIXED, letterSpacing: 0 }}>{text}</T></View>
      <CopyButton label={`Copy ${label.toLowerCase()}`} text={text} />
    </View>
  );
}

/** The device's own sheet. wrong: it didn't come up, and that stands under the button. */
function useSend() {
  const [wrong, setWrong] = useState<string>();
  return { wrong, send: (message: string) => { setWrong(undefined); void Share.share({ message }).catch(() => setWrong("That can't be sent from here. Copy the link.")); } };
}

/** A code for the camera of somebody who stands next to you. Only when their phone can open what is behind it. */
const Picture = ({ text, say }: { text: string; say: string }) => <View style={{ alignItems: 'center', gap: 10, paddingBottom: 20 }}><Qr text={text} size={170} label="The link as a code to scan" /><T kind="small" tone="label2" center>{say}</T></View>;
const Here = ({ reach }: { reach: Reach }) => <Note tone="need" title="This only works on the computer that runs movo">{reach === 'here' ? 'movo only answers on that computer. Start it with --listen any, and phones at home can reach it too.' : "movo doesn't know its address at home yet. Open movo in a browser by that computer's address once, then make the link again."}</Note>;

/** The link of an invite: to scan, to send, to copy, and by email when movo can write. */
export function ShareInvite({ made: first }: { made: InviteLink }) {
  const me = usePerson(), [made, setMade] = useState(first), { invite: i, link, reach } = made, out = leaves(reach), { send, wrong } = useSend(), mail = useDoorView().data?.email, [email, setEmail] = useState(''), [bad, setBad] = useState(''), to = email.trim();
  const letter = useMutation({ mutationFn: () => sendInvite(i.id, to), onSuccess: haptic.done, onError: (e) => { haptic.wrong(); setBad(problem(e, 'email') ?? "The email can't go out today. Send the link yourself."); } }), sent = letter.data?.sentTo ?? i.sentTo;
  const again = useMutation({ mutationFn: () => inviteLink(i.id), onSuccess: setMade });
  const go = () => { if (!to || letter.isPending) return; const whole = EMAIL.test(to); setBad(whole ? '' : "This isn't a full email address."); if (whole) letter.mutate(); };
  return (
    <>
      {out ? <Picture text={link} say="Somebody next to you can scan it." /> : <><Here reach={reach} /><View style={{ marginTop: -12, marginBottom: 20 }}><Button icon="refresh" busy={again.isPending} onPress={() => again.mutate()}>Look again</Button></View></>}
      <Group foot={`It makes one ${ROLE[i.role].name.toLowerCase()}'s account and works ${works(i).replace(/^once, /, '')}.${reach === 'home' ? ' It opens on the Wi-Fi at home, and the message says so.' : ''} Other roles are made in a browser, under People.`}>
        {out && <Row icon="chat" title="Send as a message" sub={short(link).split('#')[0]} onPress={() => send(`${me.name} invites you to movo: ${link}${reach === 'home' ? '\nIt opens on the Wi-Fi at home.' : ''}`)} />}
        <CopyRow link label="Link" text={link} />
      </Group>
      <WrongHere wrong={wrong} style={{ marginHorizontal: 4, marginTop: -16, marginBottom: 20 }} />
      {out && mail && (sent ? <Note tone="ready" title="Sent">{`The invite is on its way to ${sent}.`}</Note>
        : <Field label="Or send it by email" value={email} onChange={(v) => { setEmail(v); setBad(''); }} auto="email" hint="name@example.com" go="send" onGo={go} error={bad} end={<Button busy={letter.isPending} disabled={!to} onPress={go}>Send</Button>} />)}
    </>
  );
}

/** A link for somebody who forgot their password, and its six digits. Each to copy on its own, because one is sent and the other read out. */
export function SharePassword({ made, name, id }: { made: PasswordLink; name: string; id: string }) {
  const c = useColours(), dark = useDark(), out = leaves(made.reach), { send, wrong } = useSend(), letter = useMutation({ mutationFn: () => sendPasswordLink(id, made), onSuccess: haptic.done, onError: haptic.wrong });
  const card = { backgroundColor: c.card, borderRadius: CORNER.card(14), boxShadow: LIFT.card[dark ? 'dark' : 'light'] } as const;
  return (
    <View style={{ gap: 10, paddingHorizontal: 6, paddingBottom: 12 }}>
      {out ? <View style={{ alignItems: 'center', paddingBottom: 6 }}><Qr text={made.link} size={200} label="The link as a code to scan" /></View> : <Here reach={made.reach} />}
      <T><T kind="strong">{`For ${name}.`}</T>{out ? ' Let them scan it, or send the link. It works once, for 30 minutes.' : ' It works once, for 30 minutes.'}</T>
      <View style={card}><CopyRow link label="Link" text={made.link} /></View>
      <View style={card}><CopyRow label="Or this code, on the sign-in page" text={made.code} /></View>
      {out && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 }}>
          <Button icon="chat" onPress={() => send(`Choose a new password for movo: ${made.link}\nIt works once, for 30 minutes.`)}>Send as a message</Button>
          {made.email && <Button icon={letter.isSuccess ? 'check' : 'mail'} busy={letter.isPending} disabled={letter.isSuccess} onPress={() => letter.mutate()}>{letter.isSuccess ? 'Sent' : 'Send by email'}</Button>}
        </View>
      )}
      {letter.isSuccess && <T kind="small" tone="label2" accessibilityLiveRegion="polite">{`Sent to ${made.email}`}</T>}
      <WrongHere wrong={wrong ?? (letter.error ? "The email couldn't go out." : undefined)} />
      {out && <T kind="small" tone="label2">{made.reach === 'home' ? 'The link works at home, on the same Wi-Fi as movo.' : 'The link works from anywhere.'}</T>}
    </View>
  );
}
