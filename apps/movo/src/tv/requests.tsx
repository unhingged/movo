import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { runs, usePerson, useReach } from '@/api/client';
import { failed, useDo, useLists, useMoving, useUndoable } from '@/api/requests';
import type { RequestGroup, RequestLine, RequestLists } from '@/api/types';
import { Poster } from '@/kit';
import { list, say } from '@/look';
import { lineSays } from '@/phone/requests/model';
import { asksLeft } from '@/phone/requests/words';
import { openDecline } from './decline';
import { Beside } from './hits';
import { B } from './stage/B';
import { Says } from './stage/Cover';
import { Five } from './stage/Five';
import { Bare, Broken } from './stage/Hold';
import { Group } from './stage/lists';
import { Round, Strip } from './stage/Nothing';
import { pt } from './stage/pt';
import { QuietGroup, Slab, Stack, Turns } from './stage/Quiet';
import { Block, Calm, Room } from './stage/Room';
import { Seg } from './stage/Seg';
import { W } from './stage/W';
import { UnsureRow } from './unsure';
import { openRequest } from './ways';

type Show = 'all' | 'waiting' | 'moving' | 'done';
const SHOW: [Show, string][] = [['all', 'All'], ['waiting', 'Waiting'], ['moving', 'On its way'], ['done', 'Finished']], STEP = 50, FEW = 6;
/** The title that lights this page: the first one that isn't finished. */
const litBy = (l: RequestLists) => (l.waiting.lines[0] ?? l.moving.lines[0] ?? l.ready.lines[0] ?? l.declined.lines[0])?.titleId;

/** Everybody's requests for whoever runs movo, with the answers in the line. Your own for everybody else. */
export function Requests() { return runs(usePerson()) ? <Everybody /> : <Mine />; }

function Everybody() {
  const [show, setShow] = useState<Show>('all'), [take, setTake] = useState(STEP), q = useLists('', take), l = q.data;
  if (!l && q.error) return <Room><Broken error={q.error} again={() => q.refetch()} /></Room>;
  const n = !l ? 1 : l.waiting.count + l.moving.count + l.ready.count + l.declined.count;
  if (!n) return <Round title="No requests yet" action={<B main first onPress={() => router.navigate('/')}>Look around</B>}>When somebody in the household asks for a title, it shows up here.</Round>;
  return (
    <Room light={l && litBy(l)} quiet={l ? undefined : <QuietRequests seg />}>
      {l && <>{/* A few are seen at once, and need no filter in front of them */}
      {n > FEW && <Block top style={{ flexDirection: 'row', marginBottom: pt(20) }}><Seg label="Which requests" items={SHOW} value={show} onChange={setShow} /></Block>}
      {show === 'all' && <UnsureRow downloads />}
      <Lists of={l} show={show} busy={q.isPlaceholderData} more={() => setTake(take + STEP * 2)} reset={() => setShow('all')} /></>}
    </Room>
  );
}
function Lists({ of: l, show, more, busy, reset }: { of: RequestLists; show: Show; more: () => void; busy: boolean; reset: () => void }) {
  const moving = useMoving(l.moving.lines), added = l.moving.lines.filter((r) => r.more), stuck = moving.filter((r) => r.stuck && !(show === 'all' && r.stuck.code === 'check')), way = moving.filter((r) => !r.stuck), on = (k: Show) => show === 'all' || show === k;
  // Of a long list only a part is here
  const rest = (g: RequestGroup) => g.count > g.lines.length && <Calm style={{ marginTop: pt(-14), marginBottom: pt(28), flexDirection: 'row', alignItems: 'center', gap: pt(16) }}><B busy={busy} onPress={more}>Show more</B><W size={11.5} high={15} weight="500" tone="label2" num>{`${g.lines.length} of ${g.count.toLocaleString('en-US')}`}</W></Calm>;
  const parts: [key: string, head: string, lines: RequestLine[], group: RequestGroup | null, answer?: boolean][] = [
    ['w', 'Waiting for you', on('waiting') ? l.waiting.lines : [], l.waiting, true], ['m', 'Waiting for you, too', on('waiting') ? added : [], null, true],
    ['s', 'Needs a look', on('moving') ? stuck : [], null], ['o', 'On its way', on('moving') ? way : [], l.moving], ['r', 'Ready to watch', on('done') ? l.ready.lines : [], l.ready], ['d', 'Declined', on('done') ? l.declined.lines : [], l.declined],
  ];
  // Those that ask for more of something stand with the others who wait
  const all = parts.map(([key, head, lines, group, answer]) => ({ key, head, group, answer, lines: key === 'w' ? [...lines, ...parts[1]![2]] : lines })).filter((p) => p.lines.length > 0 && p.key !== 'm');
  if (!all.length) return <Turns of={show}><Strip title="Nothing here" action={<B onPress={reset}>Show all</B>}>No request fits this filter.</Strip></Turns>;
  return <Turns of={show}><Stack>{all.map(({ key, head, lines, group, answer }, i) => (
    <View key={key}>
      <Group head={head} foot={answer ? 'They hear back as soon as you decide.' : undefined}>{lines.map((r, k) => (answer ? <Answering key={`${r.id}${r.state === 'asked' ? '' : '-more'}`} of={r} first={!i && !k} /> : <Line key={r.id} of={r} first={!i && !k} />))}</Group>
      {group && rest(group)}
    </View>
  ))}</Stack></Turns>;
}

/** What it looks like before movo has answered. */
const QuietRequests = ({ seg }: { seg?: boolean }) => <>{seg && <View style={{ marginBottom: pt(20) }}><Slab wide={430} high={33} round={16.5} /></View>}<QuietGroup head lines={2} high={114} img={[58, 87, 8]} /><QuietGroup head lines={2} high={114} img={[58, 87, 8]} /></>;
function Mine() {
  const me = usePerson(), q = useLists('', STEP), l = q.data, now = useMoving(l?.moving.lines ?? []);
  if (!l) return q.error ? <Room><Broken error={q.error} again={() => q.refetch()} /></Room> : <Room quiet={<QuietRequests />} />;
  if (!(l.waiting.count + l.moving.count + l.ready.count + l.declined.count)) return me.role === 'viewer' ? <Room><Bare icon="requests" title="Asking is off for you" action={<B main first onPress={() => router.navigate('/')}>Look around</B>}>{`${l.boss} decides who can ask for something new.`}</Bare></Room>
    : <Round title="Nothing asked for yet" action={<B main first onPress={() => router.navigate('/')}>Find something</B>}>Find a movie or a series and ask for it. It shows up here, with how far it is.</Round>;
  const parts: [string, RequestLine[]][] = ([[`Waiting for ${l.boss}`, l.waiting.lines], ['On its way', now], ['Ready to watch', l.ready.lines], ['Declined', l.declined.lines]] as [string, RequestLine[]][]).filter(([, lines]) => lines.length), left = asksLeft(l.left);
  return <Room light={litBy(l)}><Stack>{parts.map(([head, lines], i) => <Group key={head} head={head}>{lines.map((r, k) => <Line key={r.id} of={r} first={!i && !k} />)}</Group>)}</Stack>{!!left && <W size={11.5} high={15} weight="500" tone="label2" center>{left}</W>}</Room>;
}

const Cover = ({ of: r }: { of: RequestLine }) => <Poster id={r.titleId} title={r.titleName} size="m" quiet round={pt(8)} style={{ width: pt(58), height: pt(87) }} />;
/** The state and its five frames. */
const State = ({ of: r, wrong }: { of: RequestLine; wrong?: string }) => <>{wrong && <W size={11.5} high={15} weight="500" tone="fail">{wrong}</W>}<Says of={say(r)} size={12.5} high={16} icon={13} bold={2.5} gap={5} /><View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ marginTop: pt(7.5), paddingBottom: pt(4) }}><Five of={r} /></View></>;

/** On its way, done or declined. */
function Line({ of: r, first }: { of: RequestLine; first?: boolean }) {
  const me = usePerson(), sub = lineSays(r, me.id, runs(me)), text = r.state === 'declined' ? [sub, r.declinedBecause ?? 'No reason was given'].join('. ') : sub;
  return <Beside first={first} tall={13.5} label={[r.titleName, text, say(r).text].join(', ')} title={r.titleName} sub={text} state={<State of={r} />} img={<Cover of={r} />} onPress={() => openRequest(r.id)} />;
}
/** Asked, and whoever looks can answer right here. Of something that is on its way already somebody may want more. */
function Answering({ of: r, first }: { of: RequestLine; first?: boolean }) {
  const me = usePerson(), act = useDo(r.id), undoable = useUndoable(), more = r.state === 'asked' ? null : r.more, by = more?.by ?? r.by, who = lineSays(more ? { ...r, by, seasons: more.seasons, episodes: more.episodes } : r, me.id, true, more?.at ?? r.askedAt), sub = more ? `${who}. The rest is on its way.` : who;
  if (useReach() === 'gone') return <Line of={r} first={first} />;
  const yes = () => act.mutate({ act: 'approve', done: () => undoable(`Approved. ${list(by.map((p) => p.name)) || 'Everybody'} will hear about it.`, r.id) });
  return <Beside first={first} arrow tall={13.5} label={[r.titleName, sub, say(r).text].join(', ')} title={r.titleName} sub={sub} state={<State of={r} wrong={failed(act.error)} />} img={<Cover of={r} />} onPress={() => openRequest(r.id)}
    trail={<View style={{ flexDirection: 'row', gap: pt(14), marginLeft: pt(8), marginRight: pt(6) }}><B icon="check" label={`Approve ${r.titleName}`} busy={act.isPending} onPress={yes}>Approve</B><B icon="close" label={`Decline ${r.titleName}`} onPress={() => openDecline(r.id)}>Decline</B></View>} />;
}
