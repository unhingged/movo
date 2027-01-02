import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { View } from 'react-native';
import { problem, queries, useReach } from '@/api/client';
import { useNeeds } from '@/api/needs';
import { useNotes, useRead } from '@/api/notes';
import type { NoteView } from '@/api/types';
import { Button, Empty, Group, Load, Note, Page, Poster, Row } from '@/kit';
import { DROID } from '@/kit/Droid';
import { Icon, T, useColours, type IconName, type Tone } from '@/look';
import { byDay, KIND, useNeedsYou, useNoteSays } from '@/phone/needs/model';
import { NeedRow } from '@/phone/needs/NeedRow';
import { way } from '@/phone/way';

/** What needs you, and then everything that happened. */
export default function Inbox() {
  const router = useRouter(), notes = useNotes(), read = useRead(), needs = useNeeds(), away = useReach() === 'gone', mine = () => router.push({ pathname: '/sheet/account', params: { what: 'news' } });
  return (
    <Page title="Inbox" large onRefresh={() => Promise.all(['notes', 'requests', 'health'].map((k) => queries.invalidateQueries({ queryKey: [k] })))}>
      {problem(read.error) && <Note tone="fail" title="They still count as unread">{problem(read.error)}</Note>}
      {away && notes.data && <Note tone="need" title="Out of reach">These are the messages this phone had before.</Note>}
      {!away && <NeedsYou />}
      <Load of={notes}>{({ notes: all, unread }) => (all.length === 0 ? (!needs.length && (
        <Empty look="room" icon="bell" title="Nothing yet" action={<Button big onPress={mine}>What reaches me</Button>}>When something you asked for is ready, or somebody needs you, it shows up here.</Empty>
      )) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginHorizontal: 4, /* Where the bar is movo's, nothing of it is left under the title */ marginTop: DROID ? 6 : -6, marginBottom: DROID ? -4 : 8 }}>
            <T kind="small" tone="label2" accessibilityLiveRegion="polite">{unread ? `${unread} new` : 'Nothing new'}</T>
            {unread > 0 && <Button plain icon="check" busy={read.isPending && read.variables === null} onPress={() => read.mutate(null)} style={{ marginRight: -10 }}>Mark all as read</Button>}
          </View>
          {byDay(all).map(({ day, notes: some }) => <Group key={day} head={day} inset={some.every((n) => n.titleId) ? 72 : undefined}>{some.map((n) => <Line key={n.id} of={n} onRead={() => { if (!n.read) read.mutate([n.id]); }} />)}</Group>)}
          {!away && <Group foot="The last 100 are shown."><Row icon="bell" title="What reaches me" sub="By phone, by email or not at all" onPress={mine} /></Group>}
        </>
      ))}</Load>
    </Page>
  );
}

/** Requests that wait for an answer come first, then everything movo can't solve alone. */
function NeedsYou() {
  const router = useRouter(), { asks, needs } = useNeedsYou();
  if (!asks && !needs.length) return null;
  return (
    <Group head="Needs you">
      {asks && <Row icon="requests" tone="run" title={asks.title} sub={asks.text} onPress={() => (asks.one ? router.push({ pathname: '/request/[id]', params: { id: asks.one.id } }) : router.navigate('/requests'))} />}
      {needs.map((n) => <NeedRow key={n.id} of={n} />)}
    </Group>
  );
}

function Line({ of: n, onRead }: { of: NoteView; onRead: () => void }) {
  const router = useRouter(), c = useColours(), [icon, tone] = KIND[n.kind], to = way(n.link), outside = !!n.link && !n.link.startsWith('/'), says = useNoteSays(n);
  const press = () => { onRead(); if (outside) void Linking.openURL(n.link!); else if (to) router.push(to); };
  return <Row old={n.read} title={n.text} label={`${n.read ? '' : 'New. '}${n.text}, ${says}`} sub={says} chevron={false} {...(n.titleId ? { img: <Pic id={n.titleId} name={n.text} icon={icon} tone={tone} /> } : { icon, tone })} trail={n.read ? undefined : <View style={{ width: 10, height: 10, borderRadius: 10, backgroundColor: c.need }} />} onPress={to || outside || !n.read ? press : undefined} />;
}
/** A small cover with a sign in its corner: what happened to that title. */
function Pic({ id, name, icon, tone }: { id: string; name: string; icon: IconName; tone: Tone }) {
  const c = useColours();
  return <View style={{ marginRight: 6 }}><Poster id={id} title={name} size="s" quiet /><View style={{ position: 'absolute', right: -7, bottom: -5, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.card }}><Icon name={icon} size={14} color={tone === 'off' ? c.label2 : c[tone]} bold={2.8} /></View></View>;
}
