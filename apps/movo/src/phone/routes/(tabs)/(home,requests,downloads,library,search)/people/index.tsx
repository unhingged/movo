import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { problem, runs, usePerson } from '@/api/client';
import { inviteOff, inviteOn, low, mayAsk, ROLE, useInvites, useLeft, usePeople, works } from '@/api/people';
import type { InviteView } from '@/api/types';
import { Button, Empty, Face, Glyph, Group, Load, Note, Page, Row, toast } from '@/kit';
import { ago, haptic, T, useRoomy } from '@/look';
import { Acts, long } from '@/phone/pad/lines';

export default function People() {
  const me = usePerson(), people = usePeople(), invites = useInvites(), left = useLeft().data, router = useRouter(), pad = useRoomy();
  if (!runs(me)) return <Page title="People" large><Empty icon="lock" title="Only for whoever runs movo">Your own things are under Account.</Empty></Page>;
  return (
    <Page title="People" large tools={pad ? <Button main icon="plus" onPress={() => router.push({ pathname: '/sheet/person', params: { what: 'invite' } })}>Invite</Button> : undefined} onRefresh={() => Promise.all([people.refetch(), invites.refetch()])}>
      <Load of={people}>{(all) => <>
        <Group head="In this household">
          {all.map((p) => <Row key={p.id} img={<Face of={p} />} title={p.name} soft={p.id === me.id ? '(you)' : undefined} sub={ROLE[p.role].name + (p.role === 'member' || p.role === 'viewer' ? `. ${(pad ? long(mayAsk(p, left?.[p.id])) : mayAsk(p, left?.[p.id]))}` : '')} trail={pad ? <T kind="tiny" tone="label2" num>{p.seenAt ? ago(p.seenAt) : 'Not yet'}</T> : p.seenAt ? ago(p.seenAt).replace(/ ago$/, '') : 'Not yet'} onPress={() => router.push(`/people/${encodeURIComponent(p.id)}`)} />)}
        </Group>
 {!pad && <View style={{ marginBottom: 28 }}><Button main big wide icon="send" onPress={() => router.push({ pathname: '/sheet/person', params: { what: 'invite' } })}>Invite somebody</Button></View>}
      </>}</Load>
      {!!invites.data?.length && <Group head="Links nobody has used yet" inset={58}>{invites.data.map((i) => <Line key={i.id} of={i} />)}</Group>}
    </Page>
  );
}

function Line({ of: i }: { of: InviteView }) {
  const router = useRouter(), pad = useRoomy(), undo = useMutation({ mutationFn: (secret: string) => inviteOn(i.id, secret) });
  const off = useMutation({ mutationFn: () => inviteOff(i.id), onSuccess: (secret) => { haptic.done(); toast('Link turned off', () => undo.mutateAsync(secret)); } }), kind = `${ROLE[i.role].name} link`, name = `${kind}, ${i.code}`, sub = `Made ${low(i.madeAt)} by ${i.by?.name ?? 'somebody who left'}. Works ${works(i)}.${i.sentTo ? ` Sent to ${i.sentTo}.` : ''}`;
  if (pad) return (
    <Acts img={<Glyph icon="link" />} title={name} sub={sub} wrong={problem(off.error)}>
      {i.may && <><Button label={`Show the ${name}`} onPress={() => router.push({ pathname: '/sheet/person', params: { what: 'invite', id: i.id } })}>Show</Button><Button label={`Turn off the ${name}`} busy={off.isPending} onPress={() => off.mutate()}>Turn off</Button></>}
    </Acts>
  );
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: i.may ? 14 : 0 }}>
        <View style={{ flex: 1 }}><Row icon="link" title={kind} sub={sub} chevron={false} {...(i.may ? { label: `${name}. ${sub}`, hint: 'Shows the link again', onPress: () => router.push({ pathname: '/sheet/person', params: { what: 'invite', id: i.id } }) } : {})} /></View>
        {i.may && <Button label={`Turn off the ${name}`} busy={off.isPending} style={{ alignSelf: 'center' }} onPress={() => off.mutate()}>Turn off</Button>}
      </View>
      {problem(off.error) && <Note tone="fail" title={problem(off.error)!} />}
    </>
  );
}
