import { useIsFocused } from 'expo-router';
import { View } from 'react-native';
import { useGaps, type Shown } from '@/api/library';
import { useDiscover } from '@/api/titles';
import { Flow, Group, Lifts, Opens, Poster, Press } from '@/kit';
import { SIZE, T, useEdge, useLarge, usePad, usePane } from '@/look';
import { prepare } from './ahead';
import { page, Says } from './cards';
import { AskFor, NotHere, Wish } from './results';
import { under } from './facts';
import { wanted, type Want } from './wanted';
import { way } from './words';

/** The part of the library for what isn't in it, after everything that is. above: what the list itself keeps free over it. */
export function Wants({ kind, above }: { kind: Shown['kind']; above: number }) {
  const edge = useEdge(), large = useLarge(), pad = usePad(), { width } = usePane(), on = useIsFocused(), gaps = useGaps(on), popular = useDiscover(on);
  // Both or neither, so nothing moves under a finger. Without the movie database there are still the missing seasons. What failed once counts as answered, also while movo is asked again
  if (!(gaps.data || gaps.errorUpdateCount > 0) || !(popular.data || popular.errorUpdateCount > 0)) return null;
  const gap = pad ? 16 : 12, room = width - edge * 2, n = Math.max(3, Math.floor((room + gap) / ((pad ? 132 : 118) + gap))), all = wanted(gaps.data?.titles ?? [], popular.data?.popular ?? [], kind, pad ? 12 : 9);
  if (!all.length) return null;
  return (
    <Flow comes style={{ marginTop: 38 - above }}>
      <NotHere />
      {/* In a narrow column large words would break in the middle, so they stand in rows, as in the search */}
      <View style={{ gap: pad ? 26 : 22 }}>
        {large ? <Group full>{all.map((w) => <Wish key={w.title.id} of={w.title} season={w.season} what={under(w)} />)}</Group> : Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.slice(i * n, (i + 1) * n)).map((line) => (
          <View key={line[0]!.title.id} style={{ flexDirection: 'row', gap }}>{line.map((w) => <One key={w.title.id} of={w} width={(room - gap * (n - 1)) / n} />)}</View>
        ))}
      </View>
    </Flow>
  );
}

/** Its cover and name open its page. Under them it says how far it is, or has the button to ask for it. */
function One({ of: w, width }: { of: Want; width: number }) {
  const { title: t, season } = w, s = way(t.standing), what = under(w);
  return (
    <View style={{ width, justifyContent: 'space-between', gap: 8 }}>
      <Opens to={page(t.id)} before={() => prepare(t.id)}>{(open) => <Press label={[t.name, what, s?.text ?? 'Not here yet'].filter(Boolean).join(', ')} hint="Opens its page" round={SIZE.poster} onNear={() => prepare(t.id)} onPress={open}>
        <Lifts><Poster id={t.id} title={t.name} quiet none={!t.hasPoster} /></Lifts>
        <T kind="small" numberOfLines={1} style={{ marginTop: 8, fontWeight: '600' }}>{t.name}</T>
        {what !== '' && <T kind="tiny" tone="label2" num numberOfLines={1}>{what}</T>}
      </Press>}</Opens>
      {s ? <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ minHeight: 44, justifyContent: 'center' }}><Says of={s} /></View> : <AskFor of={t} season={season} wide />}
    </View>
  );
}
