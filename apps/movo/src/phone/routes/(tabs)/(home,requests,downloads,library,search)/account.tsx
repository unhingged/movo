import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { short } from '@/api/address';
import { runs, useMe, usePerson, useReach } from '@/api/client';
import { useMyNews, useMyReads, useSubtitlesView } from '@/api/mine';
import { goTo } from '@/api/move';
import { ROLE, useAccount, usePeople } from '@/api/people';
import { useSession } from '@/api/session';
import type { AccountView } from '@/api/types';
import { canChoose, called } from '@/faces/regulars';
import { useWorn } from '@/faces/wish';
import { Button, Group, Load, Note, Page, Row, toast } from '@/kit';
import { haptic, Icon, many, T } from '@/look';
import { homeName } from '@/phone/door/home';
import { useStockLine } from '@/phone/downloads/room';
import { MyFace } from '@/phone/faces/MyFace';
import { Devices, leaveHere } from '@/phone/parts/Devices';
import { readsSay } from '@/phone/subtitles/reads';

/** So many devices stand here. The rest is one step further. */
const FEW = 4;

export default function Account() {
  const account = useAccount();
  return <Page title="Account" large onRefresh={account.refetch}><Load of={account}>{(a) => <Mine of={a} />}</Load></Page>;
}

function Mine({ of: { person: p, hasPassword, devices } }: { of: AccountView }) {
  const router = useRouter(), worn = useWorn(p), away = useReach() === 'gone', { base, homes } = useSession(), boss = runs(usePerson()) && !away, owner = useMyNews().data?.owner, name = homeName(useMe().data?.serverName, owner), people = usePeople().data, jellyfin = p.via === 'jellyfin', room = useStockLine(), open = (what: string) => (away ? undefined : () => router.push({ pathname: '/sheet/account', params: { what } }));
  const service = useSubtitlesView().data?.service, reads = !!service && service !== 'off', mine = useMyReads(reads).data, somebody = (what: string) => () => router.push({ pathname: '/sheet/person', params: { what } });
  const inOrder = [...devices].sort((a, b) => Number(b.here) - Number(a.here));
  return (
    <>
      <View style={{ alignItems: 'center', gap: 2, paddingBottom: 22 }}>
        <MyFace of={p} size={84} pencil={30} right={-3} bottom={-1} onPress={canChoose(p) && !away ? open('picture') : undefined} /><T kind="name" center accessibilityRole="header" style={{ marginTop: 8 }}>{p.name}</T><T tone="label2" center>{ROLE[p.role].mine}</T>
      </View>
      {away && <Note tone="need" title="Out of reach">Changes have to wait until this phone reaches movo.</Note>}
      <Group>
        {canChoose(p) && !away && <Row icon="edit" title="Picture" sub={called(worn, p.name)} onPress={open('picture')} />}
        <Row icon="person" title="Name" sub={p.name} onPress={open('name')} />
        <Row icon="mail" title="Email" sub={p.email ?? 'None. Add one to choose a new password yourself.'} onPress={open('email')} />
        {hasPassword ? <Row icon="key" title="Password" onPress={open('password')} /> : <Row icon="key" title="Password" sub="You use your Jellyfin password. It's changed in Jellyfin." />}
        {!away && <Row icon="bell" title="What reaches me" sub="By phone, by email or not at all" onPress={open('news')} />}
      </Group>
      {reads && <Group><Row icon="captions" title="What I read" sub={readsSay(mine)} onPress={open('reads')} /></Group>}
      {!away && <Group><Row icon="tv" title="Let a TV in" sub="With the code that the TV shows" onPress={() => router.push('/sheet/tv')} /></Group>}
      <Group head={homes.length ? 'Homes' : 'Home'} foot={homes.length ? 'Each home has its own library, requests and account.' : 'An invite from another home adds it here.'}>
        <Row icon="home" title={name} sub={short(base ?? '')} {...(homes.length ? { trail: <Icon name="check" size={20} bold={2.6} />, label: `${name}, you are here` } : {})} />
        {homes.map((h) => { const there = h.name ?? short(h.base); return <Row key={h.base} icon="home" title={there} sub={h.role ? ROLE[h.role].mine : short(h.base)} onPress={() => { haptic.choose(); void goTo(h.base).then(() => toast(`You're at ${there} now`)); }} />; })}
      </Group>
      {boss && <>
        <Group head="For the household">
          <Row icon="people" title="People" sub={people ? `${many(people.length, 'person', 'people')} in this household` : 'Who is here, and what they may do'} onPress={() => router.push('/people')} />
          <Row icon="send" title="Invite somebody" onPress={somebody('invite')} />
          <Row icon="key" title="Somebody forgot their password" onPress={somebody('link')} />
        </Group>
        <Group head="Running movo">
          <Row icon="health" title="Health" sub="Is everything well at home" onPress={() => router.push('/health')} />
          <Row icon="indexers" title="Indexers" sub="Where movo looks" onPress={() => router.push('/indexers')} />
          <Row icon="disk" title="Storage" sub={room} onPress={() => router.push('/storage')} />
          <Row icon="mac" title="In the browser" sub="What is set up there, and why" onPress={() => router.push('/browser')} />
        </Group>
      </>}
      <Devices mine may={!away} head="Signed in on" path="/account/devices" devices={inOrder.length > FEW + 1 ? inOrder.slice(0, FEW) : inOrder} />
      {inOrder.length > FEW + 1 && <Group><Row icon="list" title={`All ${inOrder.length} devices`} onPress={() => router.push('/devices')} /></Group>}
      <View style={{ gap: 10 }}>
        <Button big wide icon="signout" onPress={() => void leaveHere(jellyfin)}>Sign out</Button>
        {!away && <Button big wide danger onPress={open('delete')}>Delete my account</Button>}
      </View>
    </>
  );
}
