import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { runs, usePerson, useReach } from '@/api/client';
import { failed, useDo, useUndoable } from '@/api/requests';
import type { RequestLine } from '@/api/types';
import { Button, Frames, Line, Poster, Press, Stack, Swipe, type SwipeAct } from '@/kit';
import { haptic, Icon, list, say, T, useLarge, useRoomy } from '@/look';
import { PadAsking, PadMoving } from '@/phone/pad/lines';
import { lineSays } from './model';

/** "Lili and you, seasons 1 and 2, 1 h ago". Somebody who asked alone knows that. */
export function useWho(r: Pick<RequestLine, 'by' | 'seasons' | 'episodes' | 'askedAt'>, at = r.askedAt) {
  const me = usePerson();
  return lineSays(r, me.id, runs(me), at);
}

/** Its parts stay together, so a line ends after a comma. */
const whole = (s: string) => s.split(', ').map((x) => (x.length < 26 ? x.replaceAll(' ', '\u00a0') : x)).join(', ');

/** Poster, name, who asked and the five frames. Everything somebody needs before they open it. */
function Face_({ of: r, sub, wrong }: { of: RequestLine; sub: string; wrong?: string }) {
  const large = useLarge();
  return (
    <Stack cover={<Poster id={r.titleId} title={r.titleName} size="m" quiet />} end={<Icon name="next" size={16} tone="label3" bold={2.4} />}>
      <View style={large ? undefined : { flex: 1, minWidth: 0 }}>
        <T kind="strong">{r.titleName}</T>
        <T kind="small" tone={wrong ? 'fail' : 'label2'}>{wrong ?? (large ? sub : whole(sub))}</T>
        <Line of={r} />
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ marginTop: 8 }}><Frames of={r} /></View>
      </View>
    </Stack>
  );
}

/** Asked, and whoever looks can answer: with a button, or by pulling the row aside. more: the rest is on its way, and somebody wants more of it. */
export function Asking({ of: r }: { of: RequestLine }) { const pad = useRoomy(); return useReach() === 'gone' ? <Moving of={r} /> : pad ? <PadAsking of={r} /> : <Answering of={r} />; }

function Answering({ of: r }: { of: RequestLine }) {
  const router = useRouter(), act = useDo(r.id), undoable = useUndoable(), large = useLarge(), more = r.state === 'asked' ? null : r.more, by = more?.by ?? r.by, who = useWho(more ? { ...r, by, seasons: more.seasons, episodes: more.episodes } : r, more?.at ?? r.askedAt), sub = more ? `${who}. The rest is on its way.` : who;
  const yes = () => { haptic.done(); act.mutate({ act: 'approve', done: () => undoable(`Approved. ${list(by.map((p) => p.name)) || 'Everybody'} will hear about it.`, r.id) }); }, no = () => router.push({ pathname: '/sheet/request', params: { id: r.id, what: 'decline' } });
  const acts: SwipeAct[] = act.isPending ? [] : [{ label: 'Decline', icon: 'close', danger: true, onPress: no }, { label: 'Approve', icon: 'check', onPress: yes }];
  return (
    <View>
      <Swipe acts={acts}>
        <Press round={12} sink={1} onPress={() => router.push({ pathname: '/request/[id]', params: { id: r.id } })} label={[r.titleName, sub, say(r).text].join(', ')} actions={[{ name: 'approve', label: 'Approve' }, { name: 'decline', label: 'Decline' }]} onAction={(e) => { if (e.nativeEvent.actionName === 'approve') yes(); else if (e.nativeEvent.actionName === 'decline') no(); }}>
          <Face_ of={r} sub={sub} wrong={failed(act.error)} />
        </Press>
      </Swipe>
      <View style={{ flexDirection: large ? 'column' : 'row', gap: 10, paddingHorizontal: 14, paddingBottom: 14 }}>
        <Button icon="close" label={`Decline ${r.titleName}`} disabled={act.isPending} onPress={no} wide style={large ? undefined : { flex: 1 }}>Decline</Button>
        <Button icon="check" label={`Approve ${r.titleName}`} busy={act.isPending} onPress={yes} wide style={large ? undefined : { flex: 1 }}>Approve</Button>
      </View>
    </View>
  );
}

/** On its way, done or declined. Your own one that still waits can be pulled aside to take it back. */
export function Moving({ of: r }: { of: RequestLine }) { const me = usePerson(), pad = useRoomy(); return pad && runs(me) ? <PadMoving of={r} /> : <OnPhone of={r} />; }

function OnPhone({ of: r }: { of: RequestLine }) {
  const router = useRouter(), me = usePerson(), act = useDo(r.id), undoable = useUndoable(), sub = useWho(r), mine = !runs(me) && r.state === 'asked' && r.by.some((p) => p.id === me.id), here = useReach() === 'here';
  const back = () => act.mutate({ act: 'cancel', done: () => undoable(r.by.length > 1 ? `You left the request for ${r.titleName}` : `${r.titleName} was withdrawn`, r.id) });
  const text = r.state === 'declined' ? [sub, r.declinedBecause ?? 'No reason was given'].join('. ') : sub;
  return (
    <Swipe acts={mine && here && !act.isPending ? [{ label: 'Withdraw', icon: 'trash', danger: true, onPress: back }] : []}>
      <Press round={12} sink={1} onPress={() => router.push({ pathname: '/request/[id]', params: { id: r.id } })} label={[r.titleName, text, say(r).text].join(', ')} actions={mine ? [{ name: 'withdraw', label: 'Withdraw' }] : []} onAction={(e) => { if (e.nativeEvent.actionName === 'withdraw') back(); }}>
        <Face_ of={r} sub={text} wrong={failed(act.error)} />
      </Press>
    </Swipe>
  );
}

