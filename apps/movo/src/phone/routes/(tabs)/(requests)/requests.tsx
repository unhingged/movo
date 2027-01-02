import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { again, useLists, useMoving } from '@/api/requests';
import { runs, usePerson } from '@/api/client';
import type { RequestGroup, RequestLists } from '@/api/types';
import { Button, Empty, Group, Load, Page, Pick, Seg } from '@/kit';
import { T, useLarge, usePad, useRoomy } from '@/look';
import { PadMine } from '@/phone/pad/lines';
import { useAskers } from '@/api/people-list';
import { UnsureRow } from '@/phone/asks/UnsureRow';
import { Light } from '@/phone/parts/Light';
import { Top } from '@/phone/parts/Top';
import { Within } from '@/phone/parts/Within';
import { Asking, Moving } from '@/phone/requests/lines';
import { asksLeft } from '@/phone/requests/words';

type Show = 'all' | 'waiting' | 'moving' | 'done';
const SHOW: [Show, string][] = [['all', 'All'], ['waiting', 'Waiting'], ['moving', 'On its way'], ['done', 'Finished']], STEP = 50, FEW = 6;

/** The title that lights this page: the first one that isn't finished. */
const litBy = (l?: RequestLists) => l && (l.waiting.lines[0] ?? l.moving.lines[0] ?? l.ready.lines[0] ?? l.declined.lines[0])?.titleId;

/** Everybody's requests for whoever runs movo, your own for everybody else. */
export default function Requests() { return runs(usePerson()) ? <Everybody /> : <Mine />; }

function Everybody() {
  const router = useRouter(), [show, setShow] = useState<Show>('all'), [who, setWho] = useState(''), [take, setTake] = useState(STEP), lists = useLists(who, take), people = useAskers(), large = useLarge(), pad = usePad() && !large, lit = litBy(lists.data);
  return (
    <Page title="Requests" large tools={<Top />} onRefresh={again}>
      <Light within of={lit} />
      <Load dated of={lists}>
        {(l) => {
          const n = l.waiting.count + l.moving.count + l.ready.count + l.declined.count;
          if (!n && !who) return <Empty look="room" icon="requests" title="No requests yet" action={<Button main big onPress={() => router.push('/people')}>Invite someone</Button>}>When somebody in the household asks for a title, it shows up here.</Empty>;
          return (
            <>
              {/* A few are seen at once, and need no filter in front of them */}
              {(pad || n > FEW || !!who || show !== 'all') && <View style={pad ? { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 20 } : { gap: 10, marginBottom: 22 }}>
                <Seg fit={pad} label="Which requests" items={SHOW} value={show} onChange={setShow} />
                {people.length > 1 && <View><Pick label="Whose requests" items={[['', 'Everyone'], ...people.map((p): [string, string] => [p.id, p.name])]} value={who} onChange={setWho} wide={large} /></View>}
              </View>}
              <Within of={lit}>
                {show === 'all' && !who && <UnsureRow downloads />}
                <Lists of={l} show={show} busy={lists.isPlaceholderData} more={() => setTake(take + STEP * 2)} reset={() => { setShow('all'); setWho(''); }} />
              </Within>
            </>
          );
        }}
      </Load>
    </Page>
  );
}

function Lists({ of: l, show, more, busy, reset }: { of: RequestLists; show: Show; more: () => void; busy: boolean; reset: () => void }) {
  const moving = useMoving(l.moving.lines), added = l.moving.lines.filter((r) => r.more), stuck = moving.filter((r) => r.stuck && !(show === 'all' && r.stuck.code === 'check')), way = moving.filter((r) => !r.stuck), on = (k: Show) => show === 'all' || show === k, pad = useRoomy(), over = { count: l.ready.count + l.declined.count, lines: [...l.ready.lines, ...l.declined.lines].sort((a, b) => b.askedAt.localeCompare(a.askedAt)) };
  // Of a long list only a part is here
  const rest = (g: RequestGroup) => g.count > g.lines.length && <View style={{ marginTop: -14, marginBottom: 28, gap: 8 }}><Button busy={busy} wide onPress={more}>Show more</Button><T kind="small" tone="label2" center>{`${g.lines.length} of ${g.count.toLocaleString('en-US')}`}</T></View>;
  const all: ReactNode[] = pad ? [
    on('waiting') && l.waiting.count + added.length > 0 && <View key="w"><Group moves head="Waiting for you" foot="They hear back as soon as you decide." inset={66}>{l.waiting.lines.map((r) => <Asking key={r.id} of={r} />)}{added.map((r) => <Asking key={`${r.id}-more`} of={r} />)}</Group>{rest(l.waiting)}</View>,
    on('moving') && l.moving.count > 0 && <View key="m"><Group moves head="On its way" inset={66}>{moving.map((r) => <Moving key={r.id} of={r} />)}</Group>{rest(l.moving)}</View>,
    on('done') && over.count > 0 && <View key="d"><Group moves head="Finished" inset={66}>{over.lines.map((r) => <Moving key={r.id} of={r} />)}</Group>{rest(over)}</View>,
  ].filter(Boolean) : [
    on('waiting') && l.waiting.count + added.length > 0 && <View key="w"><Group moves full head="Waiting for you" foot="They hear back as soon as you decide.">{l.waiting.lines.map((r) => <Asking key={r.id} of={r} />)}{added.map((r) => <Asking key={`${r.id}-more`} of={r} />)}</Group>{rest(l.waiting)}</View>,
    on('moving') && stuck.length > 0 && <Group moves full key="s" head="Needs a look">{stuck.map((r) => <Moving key={r.id} of={r} />)}</Group>,
    on('moving') && way.length > 0 && <Group moves full key="m" head="On its way">{way.map((r) => <Moving key={r.id} of={r} />)}</Group>,
    on('moving') && rest(l.moving) && <View key="mr">{rest(l.moving)}</View>,
    on('done') && l.ready.count > 0 && <View key="r"><Group moves full head="Ready to watch">{l.ready.lines.map((r) => <Moving key={r.id} of={r} />)}</Group>{rest(l.ready)}</View>,
    on('done') && l.declined.count > 0 && <View key="d"><Group moves full head="Declined">{l.declined.lines.map((r) => <Moving key={r.id} of={r} />)}</Group>{rest(l.declined)}</View>,
  ].filter(Boolean);
  return all.length ? all : <Empty look="strip" icon="filter" title="Nothing here" action={<Button big onPress={reset}>Show all</Button>}>No request fits this filter.</Empty>;
}

function Mine() {
  const router = useRouter(), me = usePerson(), all = useLists('', STEP), viewer = me.role === 'viewer', pad = usePad();
  return (
    <Page title={pad ? 'My requests' : 'Requests'} large tools={<Top />} onRefresh={again}>
      <Light within of={litBy(all.data)} />
      <Load dated of={all}>
        {(l) => l.waiting.count + l.moving.count + l.ready.count + l.declined.count ? <Own of={l} />
          : viewer ? <Empty icon="requests" title="Asking is off for you">{`${l.boss} decides who can ask for something new.`}</Empty>
            : <Empty look="room" icon="requests" title="Nothing asked for yet" action={<Button main big onPress={() => router.navigate('/')}>Find something</Button>}>Find a movie or a series and ask for it. It shows up here, with how far it is.</Empty>}
      </Load>
    </Page>
  );
}

function Own({ of: l }: { of: RequestLists }) { return useRoomy() ? <PadOwn of={l} /> : <PhoneOwn of={l} />; }

function PadOwn({ of: l }: { of: RequestLists }) {
  const now = useMoving(l.moving.lines), left = asksLeft(l.left), group = (head: string, lines: RequestLists['moving']['lines']) => lines.length > 0 && <Group moves head={head} inset={66}>{lines.map((r) => <PadMine key={r.id} of={r} boss={l.boss} />)}</Group>;
  return <Within of={litBy(l)}>{group('Waiting for approval', [...l.waiting.lines].reverse())}{group('On its way', now)}{group('Ready', l.ready.lines)}{group('Declined', l.declined.lines)}{!!left && <T tone="label2" style={{ marginHorizontal: 4 }}>{left}</T>}</Within>;
}

function PhoneOwn({ of: l }: { of: RequestLists }) {
  const now = useMoving(l.moving.lines), left = asksLeft(l.left), group = (head: string, lines: RequestLists['moving']['lines']) => lines.length > 0 && <Group moves full head={head}>{lines.map((r) => <Moving key={r.id} of={r} />)}</Group>;
  return <Within of={litBy(l)}>{group(`Waiting for ${l.boss}`, [...l.waiting.lines].reverse())}{group('On its way', now)}{group('Ready to watch', l.ready.lines)}{group('Declined', l.declined.lines)}{!!left && <T kind="small" tone="label2" center style={{ marginHorizontal: 4 }}>{left}</T>}</Within>;
}
