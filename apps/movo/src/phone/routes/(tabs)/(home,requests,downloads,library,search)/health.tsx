import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { api, keep, problem, queries } from '@/api/client';
import { useNeeds, type Need } from '@/api/needs';
import { unwell, useHealth } from '@/api/notes';
import type { HealthGroup, HealthLine, HealthView } from '@/api/types';
import { Button, Glyph, Group, Load, Note, Page, Row, Tag, useBeside, WrongHere } from '@/kit';
import { Icon, many, T, type IconName, useRoomy } from '@/look';
import { PLAIN } from '@/phone/look';
import { NeedRow } from '@/phone/needs/NeedRow';
import { Acts } from '@/phone/pad/lines';
import { PadNeed } from '@/phone/pad/owner';
import { way } from '@/phone/way';

const HEAD: Record<HealthGroup, string> = { files: 'Files', finding: 'Finding releases', programs: 'Other programs', safety: 'Safety' };

/** Everything movo depends on, one line each. What is wrong looks the same as under "Needs you", and leads to the same place. */
export default function Health() {
  const health = useHealth(), needs = useNeeds(), pad = useRoomy();
  // On a phone the page says it over the button. On a tablet the button stands in the bar, so it says it itself
  const [said, put] = useBeside(), check = useMutation({ mutationFn: () => api<HealthView>('POST', '/health/check'), onSuccess: (now) => { void keep(['health'], now); const n = unwell(now).length; put(n ? `${many(n, 'thing')} still ${n === 1 ? 'needs' : 'need'} a look` : 'Everything is fine'); } });
  return (
    <Page title="Health" large tools={pad ? <Button icon={said ? (said === 'Everything is fine' ? 'check' : 'warn') : 'refresh'} busy={check.isPending} onPress={() => check.mutate()}>{check.isPending ? 'Checking' : said || 'Check again'}</Button> : undefined} onRefresh={() => check.mutateAsync()}>
      {problem(check.error) && <Note tone="fail" title="movo couldn't check">{problem(check.error)}</Note>}
      <Load of={health}>{(h) => { const n = unwell(h).length; return (
        <>
          {!pad && <View style={{ alignItems: 'center', gap: 6, paddingTop: 6, paddingBottom: 26 }}>
            <Icon name={n ? 'warn' : 'checkcircle'} size={44} bold={1.8} tone={n ? 'need' : 'ready'} />
            <T kind="name" center accessibilityRole="header" style={[PLAIN, { fontSize: 20, lineHeight: 26 }]}>{n ? `${many(n, 'thing')} ${n === 1 ? 'needs' : 'need'} a look` : 'Everything is fine'}</T>
            <Button icon="refresh" busy={check.isPending} onPress={() => check.mutate()} style={{ marginTop: 6, alignSelf: 'center' }}>{check.isPending ? 'Checking' : 'Check again'}</Button>
          </View>}
          {h.groups.map((g) => g.lines.length > 0 && <Group key={g.group} head={HEAD[g.group]} inset={58}>{g.lines.map((l) => <Line key={l.id} of={l} need={l.level === 'fine' ? undefined : needs.find((x) => x.id === l.id)} />)}</Group>)}
        </>
      ); }}</Load>
    </Page>
  );
}

function Line({ of: l, need }: { of: HealthLine; need?: Need }) {
  const router = useRouter(), pad = useRoomy(), { act } = l, fine = l.level === 'fine' && !l.off;
  const post = useMutation({ mutationFn: () => api('POST', act!.post as `/${string}`), onSettled: () => queries.invalidateQueries({ queryKey: ['health'] }) }), wrong = problem(post.error);
  if (need) return pad ? <PadNeed of={need} /> : <NeedRow of={need} />;
  const icon = (l.icon ?? 'info') as IconName, to = act && !act.post ? way(act.open ?? l.path) : null;
  if (pad) {
    if (fine || l.off || !act) return <Row icon={icon} tone={l.off ? 'off' : fine ? 'ready' : 'need'} title={l.title} label={`${l.title}${fine ? ', fine' : ''}. ${l.text}`} sub={l.text} trail={fine ? <Tag tone="ready" icon="check">Fine</Tag> : undefined} />;
    return <Acts img={<Glyph icon={icon} tone="need" />} title={l.title} sub={l.text} wrong={wrong}>{act.post ? <Button busy={post.isPending} label={`${act.label}. ${l.title}`} onPress={() => post.mutate()}>{act.label}</Button> : to ? <Button label={`${act.label}. ${l.title}`} onPress={() => router.push(to)}>{act.label}</Button> : null}</Acts>;
  }
  if (act?.post) return <View><Row icon={icon} tone={fine ? 'ready' : 'need'} title={l.title} sub={l.text} /><View style={{ paddingHorizontal: 16, paddingBottom: 14 }}><Button wide busy={post.isPending} onPress={() => post.mutate()}>{act.label}</Button><WrongHere wrong={wrong} center style={{ marginTop: 8 }} /></View></View>;
  return <Row icon={icon} tone={l.off ? 'off' : fine ? 'ready' : 'need'} title={l.title} label={fine ? `${l.title}, fine. ${l.text}` : undefined} sub={l.text} trail={fine ? <Icon name="check" size={18} tone="label2" bold={2.6} /> : undefined} onPress={!fine && to ? () => router.push(to) : undefined} />;
}
