import { router } from 'expo-router';
import { View } from 'react-native';
import { problem, useReach } from '@/api/client';
import type { Need } from '@/api/needs';
import { useNotes, useRead } from '@/api/notes';
import type { NoteView } from '@/api/types';
import { Poster } from '@/kit';
import { many } from '@/look';
import { byDay, KIND, useNeedsYou, useNoteSays } from '@/phone/needs/model';
import { linked, onTv, openElse } from './links';
import { B } from './stage/B';
import { Broken } from './stage/Hold';
import { Group, Row, useGround } from './stage/lists';
import { Round } from './stage/Nothing';
import { Note } from './stage/Note';
import { pt } from './stage/pt';
import { Fold, QuietGroup, Said, Stack } from './stage/Quiet';
import { Calm, Room } from './stage/Room';
import { Sign, type SignName } from './stage/Sign';
import { inkOf } from './stage/Cover';
import { useInk, W } from './stage/W';
import { openRequest } from './ways';

/** What needs you, and then everything that happened. */
export function Inbox() {
  const notes = useNotes(), read = useRead(), away = useReach() === 'gone', { asks, needs } = useNeedsYou(), d = notes.data, mine = !away && (!!asks || needs.length > 0);
  if (!d) return notes.error ? <Room deep title="Inbox"><Broken error={notes.error} again={() => notes.refetch()} /></Room> : <Room deep title="Inbox" quiet={<><Said wide={90} high={44} ink={0.32} style={{ marginLeft: pt(4), marginBottom: pt(6) }} /><QuietGroup head lines={3} high={75} img={[40, 60, 6]} after={28} /><QuietGroup head lines={3} high={75} img={[40, 60, 6]} after={28} /></>} />;
  if (!d.notes.length && !mine) return <Round deep head="Inbox" title="Nothing yet" action={<B main first onPress={() => router.navigate('/')}>Look around</B>}>When something you asked for is ready, or somebody needs you, it shows up here.</Round>;
  return (
    <Room deep title="Inbox">
      <Fold open={!!problem(read.error)}><Note tone="fail" title="They still count as unread">{problem(read.error)}</Note></Fold>
      <Fold open={away}><Note tone="need" title="Out of reach">These are the messages this TV had before.</Note></Fold>
      <Stack>{mine && (
        <Group key="mine" head="Needs you" after={28} style={{ marginTop: pt(1) }}>
          {asks && <Row high={50} first icon="requests" tone="run" title={asks.title} sub={asks.text} onPress={() => (asks.one ? openRequest(asks.one.id) : router.navigate('/requests' as never))} />}
          {needs.map((n, i) => <NeedRow key={n.id} of={n} first={!asks && !i} />)}
        </Group>
      )}</Stack>
      {d.notes.length > 0 && <>
        <Calm style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: pt(44), marginLeft: pt(4), marginBottom: pt(6) }}>
          <W size={12.5} high={16} weight="500" tone="label2" num accessibilityLiveRegion="polite">{d.unread ? `${d.unread} new` : 'Nothing new'}</W>
          {d.unread > 0 && <B plain soft icon="check" busy={read.isPending && read.variables === null} onPress={() => read.mutate(null)}>Mark all as read</B>}
        </Calm>
        {byDay(d.notes).map(({ day, notes: some }, i) => <Group key={day} head={day} after={28}>{some.map((n, k) => <Line key={n.id} of={n} first={!mine && !i && !k} onRead={() => { if (!n.read) read.mutate([n.id]); }} />)}</Group>)}
      </>}
      <W size={11.5} high={15} weight="500" tone="label2" style={{ marginHorizontal: pt(4) }}>{`${d.notes.length ? 'The last 100 are shown. ' : ''}What reaches you, and how, is set on the phone or in a browser.`}</W>
    </Room>
  );
}

const Small = ({ id, name }: { id: string; name: string }) => <Poster id={id} title={name} size="s" quiet round={pt(6)} style={{ width: pt(40), height: pt(60) }} />;
/** Something that needs whoever runs movo. Pressing it leads to the place that helps, or says where that is. */
export function NeedRow({ of: n, first }: { of: Need; first?: boolean }) {
  return <Row first={first} high={n.poster ? 76 : 50} title={n.title} sub={n.text} {...(n.poster ? { img: <Small id={n.poster.id} name={n.poster.name} /> } : { icon: n.icon as SignName, tone: n.tone })} onPress={onTv(n.go) ?? (() => openElse(n.title, n.text))} />;
}

function Line({ of: n, first, onRead }: { of: NoteView; first?: boolean; onRead: () => void }) {
  const [icon, tone] = KIND[n.kind], says = useNoteSays(n), go = linked(n.link);
  return <Row first={first} high={n.titleId ? 76 : 50} old={n.read} title={n.text} label={`${n.read ? '' : 'New. '}${n.text}, ${says}`} sub={says} chevron={false} {...(n.titleId ? { img: <Pic id={n.titleId} name={n.text} icon={icon as SignName} tone={tone} /> } : { icon: icon as SignName, tone })} trail={n.read ? undefined : <Dot />} onPress={() => { onRead(); go?.(); }} />;
}
const Dot = () => <View style={{ width: pt(10), height: pt(10), borderRadius: pt(5), backgroundColor: useInk().need }} />;
/** A small cover with a sign in its corner: what happened to that title. */
function Pic({ id, name, icon, tone }: { id: string; name: string; icon: SignName; tone: 'ready' | 'run' | 'need' | 'fail' | 'off' }) {
  const c = useInk(), ground = useGround();
  return <View style={{ marginRight: pt(4) }}><Small id={id} name={name} /><View style={{ position: 'absolute', right: pt(-7), bottom: pt(-5), width: pt(24), height: pt(24), borderRadius: pt(12), alignItems: 'center', justifyContent: 'center', backgroundColor: c.label === '#111316' ? '#fff' : ground }}><Sign name={icon} size={14} color={c[inkOf(tone)]} bold={2.8} /></View></View>;
}
