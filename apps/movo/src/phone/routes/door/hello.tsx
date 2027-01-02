import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { read, short } from '@/api/address';
import { ApiProblem, useMe } from '@/api/client';
import { door, openInvite } from '@/api/door';
import { limitText } from '@/api/people';
import { comeBack, goTo } from '@/api/move';
import { session, useSession } from '@/api/session';
import type { InviteOffer, InviteState, Role } from '@/api/types';
import { Button, Group, Load, Row, Waiting } from '@/kit';
import { homeName } from '../../door/home';
import { begin } from '../../door/joining';
import { Lost } from '../../door/Lost';
import { Aside, Door, useDoor } from '../../door/parts';

/** An invite: who sends it, and what it is for. link comes from outside the app, invite is the secret alone. */
export default function Hello() {
  const { link, invite } = useLocalSearchParams<{ link?: string; invite?: string }>(), { base } = useSession(), [secret, setSecret] = useState(invite ?? ''), [bad, setBad] = useState(false), { to } = useDoor();
  useEffect(() => {
    if (!link) return;
    try { const place = read(link); if (!place.invite) throw new Error(); void goTo(place.base).then(() => setSecret(place.invite!)); } catch { setBad(true); }
  }, [link]);
  // Whoever goes away from here without an account is back in the home they came from
  useEffect(() => (link ? () => { if (session().from && !session().moving) void comeBack(); } : undefined), [link]);
  const offer = useQuery({ queryKey: ['invite', base, secret], queryFn: () => openInvite(secret), enabled: !!secret && !!base, staleTime: Infinity, gcTime: 0, retry: false });
  if (bad) return <Door sign="link" tone="need" title="This link is not whole" text="Copy it again from the message you got, up to its last character." foot={<Button main big wide onPress={() => to('type', 'invite')}>Paste it</Button>} />;
  if (!secret || !base) return <Waiting />;
  if (!offer.data && offer.error instanceof ApiProblem && offer.error.code === 'offline') return <Lost base={base} kind="invite" onBack={() => void offer.refetch()} />;
  return <Load of={offer}>{(o) => (o.state === 'open' ? <Open offer={o} secret={secret} at={base} /> : <Dead state={o.state} />)}</Load>;
}

const CAN: Record<Role, string> = { member: 'Look around, ask for titles and watch', viewer: 'Look around and watch', admin: 'Everything, and help to run it', owner: 'Everything' };

function Open({ offer: o, secret, at }: { offer: InviteOffer; secret: string; at: string }) {
  const { to } = useDoor(), jellyfin = useQuery({ queryKey: ['session', at], queryFn: door, retry: false }).data?.jellyfin, home = useMe().data?.serverName, by = o.by ?? 'Whoever runs movo', make = (page: 'name' | 'jellyfin') => { begin(secret, o); to(page, 'invite'); };
  const limit = o.limit ? ` Up to ${limitText(o.limit).replace('request', 'title')}.` : '';
  return (
    <Door rows face={{ id: by, name: by, picture: o.byPicture }} title={`${by} invites you to movo`} text="It's where this household asks for movies and series. movo gets them, and you watch them here."
      foot={<Button main big wide onPress={() => make('name')}>Make my account</Button>} more={jellyfin ? <Button big wide onPress={() => make('jellyfin')}>Use my Jellyfin account</Button> : <Button big wide onPress={() => to('sign-in')}>I have an account</Button>}
      links={jellyfin && <Aside late onPress={() => to('sign-in')}>I have an account</Aside>}>
      <Group>
        <Row icon="check" title="What you can do" sub={CAN[o.role]} />
        {o.role === 'member' && <Row icon="requests" title="What you ask for" sub={`${o.skipsApproval ? 'It starts right away.' : `${by} says yes or no.`}${limit}`} />}
        <Row icon="home" title={homeName(home, o.by, 'Their home')} sub={`Your account stays on ${short(at)}`} />
      </Group>
    </Door>
  );
}

const DEAD: Record<Exclude<InviteState, 'open'>, [title: string, text: string]> = {
  used: ['This invite was used already', 'An invite works once. If it was you, sign in with the account you made.'],
  ended: ['This invite has run out', 'An invite works for seven days, and this one is older.'],
  gone: ["This invite doesn't work any more", 'It was turned off.'],
};
/** movo doesn't say any more who made it, because old links stay in chats for years. */
function Dead({ state }: { state: Exclude<InviteState, 'open'> }) {
  const { to } = useDoor(), [title, text] = DEAD[state];
  return <Door sign="link" tone="need" title={title} text={`${text} Ask whoever sent it to you for a new one.`} foot={<Button main big wide onPress={() => to('ways', 'invite')}>I have a new one</Button>} more={<Button big wide onPress={() => to('sign-in')}>I have an account</Button>} />;
}
