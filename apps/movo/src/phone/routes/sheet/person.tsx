import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { problem, usePerson } from '@/api/client';
import { inviteLink, makeInvite, passwordLink, usePeople, usePersonActs, usePersonPage } from '@/api/people';
import type { Limit, LimitPer, PasswordLink, PersonView } from '@/api/types';
import { Button, Face, Group, Load, Note, Row, Seg, Sheet } from '@/kit';
import { CORNER, haptic, Icon, many, T, useColours, useLarge } from '@/look';
import { ShareInvite, SharePassword } from '@/phone/parts/Share';

/** What whoever runs movo does with people in a sheet: /sheet/person?what=invite, with an id to show one that is there already, what=limit&id=… and what=link, with or without an id. */
export default function PersonSheet() {
  const { what = 'invite', id } = useLocalSearchParams<{ what?: 'invite' | 'limit' | 'link'; id?: string }>();
  return what === 'limit' && id ? <Limits id={id} /> : what === 'link' ? <NewPassword first={id} /> : id ? <Again id={id} /> : <Invite />;
}

/** One press makes the link, for a member. Other roles are made in a browser. */
function Invite() {
  const make = useMutation({ mutationFn: () => makeInvite('member'), onSuccess: haptic.done, onError: haptic.wrong }), begun = useRef(false), go = make.mutate;
  useEffect(() => { if (!begun.current) { begun.current = true; go(); } }, [go]);
  return <Sheet title="Send the invite" cancel="Done"><Load of={{ data: make.data, error: make.error, refetch: () => go() }}>{(m) => <ShareInvite made={m} />}</Load></Sheet>;
}

function Again({ id }: { id: string }) {
  const link = useQuery({ queryKey: ['invites', id, 'link'], queryFn: () => inviteLink(id), gcTime: 0 });
  return <Sheet title="Send the invite" cancel="Done"><Load of={link}>{(m) => <ShareInvite made={m} />}</Load></Sheet>;
}

function Limits({ id }: { id: string }) {
  const page = usePersonPage(id);
  return page.data ? <Limiting of={page.data.person} /> : <Sheet title="Limit"><Load of={page}>{() => null}</Load></Sheet>;
}
function Limiting({ of: p }: { of: PersonView }) {
  const router = useRouter(), c = useColours(), large = useLarge(), { asking } = usePersonActs(p.id), [per, setPer] = useState<LimitPer | 'none'>(p.limit?.per ?? 'none'), [n, setN] = useState(p.limit?.count ?? 5);
  const save = () => { const limit: Limit | null = per === 'none' ? null : { count: n, per }; asking.mutate({ skipsApproval: p.skipsApproval, limit }, { onSuccess: () => { haptic.done(); router.back(); } }); }, step = (by: number) => { haptic.choose(); setN(n + by); };
  return (
    <Sheet title={`Limit for ${p.name}`} ok="Save" busy={asking.isPending} onOk={save}>
      <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 14 }}>Declined requests don't count.</T>
      {asking.error && <Note tone="fail" title={asking.error.message} />}
      <Seg label="How often" items={[['none', 'No limit'], ['week', 'Per week'], ['month', 'Per month']]} value={per} onChange={setPer} />
      {per !== 'none' && (
        <View style={{ flexDirection: large ? 'column' : 'row', alignItems: large ? 'flex-start' : 'center', justifyContent: 'space-between', gap: 12, backgroundColor: c.card, borderRadius: CORNER.card(20), padding: 14, marginTop: 14 }}>
          <T kind="strong" num accessibilityLiveRegion="polite">{`${many(n, 'request')} a ${per}`}</T>
          <View style={{ flexDirection: 'row', gap: 10 }}><Button round icon="minus" label="One less" disabled={n <= 1} onPress={() => step(-1)} /><Button round icon="plus" label="One more" disabled={n >= 50} onPress={() => step(1)} /></View>
        </View>
      )}
      <View style={{ height: 12 }} />
    </Sheet>
  );
}

function NewPassword({ first }: { first?: string }) {
  const me = usePerson(), people = usePeople(), [id, setId] = useState(first), who = people.data?.find((p) => p.id === id), [made, setMade] = useState<PasswordLink>(), make = useMutation({ mutationFn: () => passwordLink(id!), onSuccess: (m) => { haptic.done(); setMade(m); }, onError: haptic.wrong });
  if (made && who) return <Sheet title="A link for a new password" cancel="Done"><SharePassword made={made} name={who.name} id={who.id} /></Sheet>;
  // An admin can't change the owner or another admin
  const choice = people.data?.filter((p) => p.id !== me.id && (me.role === 'owner' || p.role === 'member' || p.role === 'viewer'));
  return (
    <Sheet title="A link for a new password" ok="Make a link" busy={make.isPending} off={!who || who.via === 'jellyfin'} onOk={() => make.mutate()}>
      <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 14 }}>Whoever has the link can choose the password, so give it only to them.</T>
      {problem(make.error) && <Note tone="fail" title={problem(make.error)!} />}
      <Load of={{ ...people, data: choice }}>{(all) => (all.length ? <Group>{all.map((p) => { const theirs = p.via === 'jellyfin', on = p.id === id, sub = theirs ? "Signs in with Jellyfin, so it's changed there" : 'Has a movo account'; return <Row key={p.id} img={<Face of={p} />} title={p.name} sub={sub} label={`${p.name}, ${sub}${on ? ', chosen' : ''}`} chevron={false} trail={<Icon name={on ? 'checkcircle' : 'circle'} size={20} tone={on ? undefined : 'label3'} />} onPress={theirs ? undefined : () => { haptic.choose(); setId(p.id); }} />; })}</Group> : <T tone="label2" center style={{ paddingVertical: 24 }}>Nobody else is here yet.</T>)}</Load>
    </Sheet>
  );
}
