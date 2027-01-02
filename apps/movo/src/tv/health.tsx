import { useMutation } from '@tanstack/react-query';
import { AccessibilityInfo, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { api, keep, problem, queries, runs, usePerson } from '@/api/client';
import { useNeeds, type Need } from '@/api/needs';
import { unwell, useHealth } from '@/api/notes';
import type { HealthGroup, HealthLine, HealthView } from '@/api/types';
import { many } from '@/look';
import { way } from '@/phone/way';
import { NeedRow } from './inbox';
import { onTv, openElse } from './links';
import { B } from './stage/B';
import { Bare, Broken } from './stage/Hold';
import { Group, Row } from './stage/lists';
import { Note } from './stage/Note';
import { pt } from './stage/pt';
import { COMES, GOES, QuietGroup, Said, Slab } from './stage/Quiet';
import { Block, Room } from './stage/Room';
import { Sign, type SignName } from './stage/Sign';
import { W } from './stage/W';

const HEAD: Record<HealthGroup, string> = { files: 'Files', finding: 'Finding releases', programs: 'Other programs', safety: 'Safety' };

const still = (n: number) => (n ? `${many(n, 'thing')} still ${n === 1 ? 'needs' : 'need'} a look` : '');
/** Everything movo depends on, one line each. What is wrong looks the same as under "Needs you", and leads to the same place. */
export function Health() {
  const mine = runs(usePerson()), health = useHealth(), needs = useNeeds(), h = health.data;
  const check = useMutation({ mutationFn: () => api<HealthView>('POST', '/health/check'), onSuccess: (now) => { void keep(['health'], now); AccessibilityInfo.announceForAccessibility(still(unwell(now).length) || 'Everything is fine'); } });
  if (!mine) return <Room deep title="Health"><Bare icon="health" title="Only for whoever runs movo">They see here whether everything is well at home.</Bare></Room>;
  if (!h) return health.error ? <Room deep title="Health"><Broken error={health.error} again={() => health.refetch()} /></Room> : <Room deep title="Health" quiet={<><View style={{ alignItems: 'center', paddingTop: pt(7), paddingBottom: pt(26) }}><Slab wide={44} high={44} round={22} /><Said wide={190} high={26} style={{ marginTop: pt(6), marginBottom: pt(12) }} /><Slab wide={160} high={33} round={16.5} /></View><QuietGroup head lines={4} high={50} after={28} /></>} />;
  const n = unwell(h).length;
  return (
    <Room deep title="Health">
      {problem(check.error) && <Note tone="fail" title="movo couldn't check">{problem(check.error)}</Note>}
      <Block top style={{ alignItems: 'center', paddingTop: pt(7), paddingBottom: pt(26) }}>
        <Sign name={n ? 'warn' : 'checkcircle'} size={44} bold={1.8} tone={n ? 'need' : 'ready'} />
        <W size={15.5} high={19} weight="600" center accessibilityRole="header" style={{ marginTop: pt(6), marginBottom: pt(12) }}>{n ? `${many(n, 'thing')} ${n === 1 ? 'needs' : 'need'} a look` : 'Everything is fine'}</W>
        <B first icon="refresh" busy={check.isPending} onPress={() => check.mutate()}>{check.isPending ? 'Checking' : 'Check again'}</B>
        {/* In the room there is, so nothing below moves */}
        {check.isSuccess && !check.isPending && <Animated.View entering={COMES} exiting={GOES} style={{ position: 'absolute', bottom: pt(4) }}><W size={11.5} high={15} weight="500" tone="label2" num>{still(n) || 'Checked just now'}</W></Animated.View>}
      </Block>
      {h.groups.map((g) => g.lines.length > 0 && <Group key={g.group} head={HEAD[g.group]} after={28}>{g.lines.map((l) => <Line key={l.id} of={l} need={l.level === 'fine' ? undefined : needs.find((x) => x.id === l.id)} />)}</Group>)}
    </Room>
  );
}

function Line({ of: l, need }: { of: HealthLine; need?: Need }) {
  const { act } = l, fine = l.level === 'fine' && !l.off;
  const post = useMutation({ mutationFn: () => api('POST', act!.post as `/${string}`), onSettled: () => queries.invalidateQueries({ queryKey: ['health'] }) });
  if (need) return <NeedRow of={need} />;
  const to = act && !act.post ? way(act.open ?? l.path) : null, press = fine && !act?.post ? undefined : act?.post ? () => { if (!post.isPending) post.mutate(); } : !fine && !l.off ? onTv(to) ?? (() => openElse(l.title, l.text)) : undefined;
  return <Row high={50} icon={(l.icon ?? 'info') as SignName} tone={l.off ? 'off' : fine ? 'ready' : 'need'} title={l.title} label={`${l.title}${fine ? ', fine' : ''}. ${l.text}${act?.post ? `. ${act.label}` : ''}`} sub={post.error && !post.isPending ? <W size={11.5} high={15} weight="500" tone="fail" numberOfLines={3} accessibilityLiveRegion="polite">{problem(post.error)}</W> : l.text} chevron={!!press && !act?.post} trail={act?.post ? <W size={14.5} high={19} weight="600">{post.isPending ? 'One moment' : act.label}</W> : fine ? <Sign name="check" size={18} tone="label2" bold={2.6} /> : undefined} onPress={press} />;
}
