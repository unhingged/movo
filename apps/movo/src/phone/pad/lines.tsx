import { useRouter } from 'expo-router';
import { View } from 'react-native';
import type { ReactNode } from 'react';
import { usePerson, useReach } from '@/api/client';
import { failed, useDo, useUndoable } from '@/api/requests';
import type { RequestLine } from '@/api/types';
import { Button, Frames, Lifts, Opens, Poster, Press, Row, Status, Tag } from '@/kit';
import { ago, haptic, list, say, T } from '@/look';
import { prepare } from '@/phone/find/ahead';
import { page } from '@/phone/find/cards';
import { cap, names, pieces, what } from '@/phone/requests/words';

/* The rows of requests on a tablet, after web/src/slices/requests/lines.tsx and Mine.tsx: small poster, two lines, and what can be done at the end. */

const Small = ({ of: r }: { of: RequestLine }) => <Lifts><Poster id={r.titleId} title={r.titleName} size="s" quiet /></Lifts>;

/** "2 of 5 left this week" on a phone. A tablet has room for what is counted. */
export const long = (says: string) => says.replace(/^(\d+ of \d+) left/, '$1 requests left');

/** A row with buttons at its end, so only its first part leads on. */
export function Acts({ img, title, sub, wrong, label, onPress, children }: { img: ReactNode; title: string; sub?: ReactNode; wrong?: string; label?: string; onPress?: () => void; children: ReactNode }) {
  const words = <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>{img}<View style={{ flex: 1, minWidth: 0 }}><T style={{ fontWeight: '600' }}>{title}</T>{wrong || typeof sub === 'string' ? <T kind="tiny" tone={wrong ? 'fail' : 'label2'}>{wrong ?? sub}</T> : sub}</View></View>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 }}>
      {onPress ? <Press style={{ flex: 1 }} round={8} sink={1} label={label ?? [title, wrong ?? (typeof sub === 'string' ? sub : '')].filter(Boolean).join(', ')} onPress={onPress}>{words}</Press> : <View style={{ flex: 1 }}>{words}</View>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{children}</View>
    </View>
  );
}

/** Somebody waits for a yes: for all of it, or for more of a series that is on its way. */
export function PadAsking({ of: r }: { of: RequestLine }) {
  const router = useRouter(), act = useDo(r.id), undoable = useUndoable(), more = r.state === 'asked' ? null : r.more, by = more?.by ?? r.by, part = more ? cap(pieces(more.seasons, more.episodes)) : what(r);
  const yes = () => { haptic.done(); act.mutate({ act: 'approve', done: () => undoable(`Approved. ${list(by.map((p) => p.name)) || 'Everybody'} will hear about it.`, r.id) }); };
  return (
    <Acts img={<Small of={r} />} title={r.titleName} sub={`${names(by)}, ${ago(more?.at ?? r.askedAt).toLowerCase()}. ${more ? `${part} too` : part}`} wrong={failed(act.error)} onPress={() => router.push({ pathname: '/request/[id]', params: { id: r.id } })}>
      <Button label={`Decline ${r.titleName}`} disabled={act.isPending} onPress={() => router.push({ pathname: '/sheet/request', params: { id: r.id, what: 'decline' } })}>Decline</Button>
      <Button icon="check" label={`Approve ${r.titleName}`} busy={act.isPending} onPress={yes}>Approve</Button>
    </Acts>
  );
}

/** On its way or done, for whoever runs movo. */
export function PadMoving({ of: r }: { of: RequestLine }) {
  const router = useRouter(), sub = [names(r.by), r.kind === 'series' && what(r).toLowerCase()].filter(Boolean).join(', ');
  return <Row img={<Small of={r} />} title={r.titleName} sub={sub} label={[r.titleName, sub, say(r).text].join(', ')} onPress={() => router.push({ pathname: '/request/[id]', params: { id: r.id } })} trail={<At of={r} />} />;
}

/** Your own: "Seasons 1 and 2, with Lili, 1 h ago". It leads to the page of the title, as in the browser. */
export function PadMine({ of: r, boss }: { of: RequestLine; boss: string }) {
  const me = usePerson(), act = useDo(r.id), undoable = useUndoable(), here = useReach() === 'here', others = r.by.filter((p) => p.id !== me.id).map((p) => p.name);
  const usual = cap([pieces(r.seasons, r.episodes), others.length && `with ${list(others)}`, ago(r.askedAt).toLowerCase()].filter(Boolean).join(', ')), sub = r.state !== 'declined' ? usual : r.declinedBecause ? `${boss}: ${r.declinedBecause}` : 'No reason was given';
  const back = () => act.mutate({ act: 'cancel', done: () => undoable(r.by.length > 1 ? `You left the request for ${r.titleName}` : `${r.titleName} was withdrawn`, r.id) });
  return <Opens to={page(r.titleId)} before={() => prepare(r.titleId)}>{(to) => (r.state === 'asked' ? <Acts img={<Small of={r} />} title={r.titleName} sub={sub} wrong={failed(act.error)} onPress={to}><View><Frames of={r} /></View>{here && <Button busy={act.isPending} label={`Withdraw ${r.titleName}`} onPress={back}>Withdraw</Button>}</Acts>
    : <Row img={<Small of={r} />} title={r.titleName} sub={sub} label={[r.titleName, sub, say(r).text].join(', ')} onPress={to} trail={r.state === 'ready' ? <Tag tone="ready" icon="play">Ready to watch</Tag> : r.state === 'declined' ? <Tag tone="fail" icon="close">Declined</Tag> : <At of={r} />} />)}</Opens>;
}

/** The five frames, and the state in words. */
const At = ({ of: r }: { of: RequestLine }) => <><View><Frames of={r} /></View><View><Status of={r} /></View></>;
