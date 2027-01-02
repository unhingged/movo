import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useFilters, useFind, type Narrow } from '@/api/titles';
import { Button, Pick, Seg, Sheet } from '@/kit';
import { many, T } from '@/look';
import { bestFirst, KINDS, narrow, narrowed, RATINGS, times, useNarrow, widen } from '@/phone/find/narrow';
import { country } from '@/phone/find/words';
import { Label } from '@/phone/find/sheets';
import { Chip, Chips } from '@/phone/parts/Chip';

/** So many services show at first. Some countries have forty. */
const FEW = 11;

/** What a list is narrowed down to. Every press counts at once, and the page behind it shows what is left. */
export default function Filter() {
  const { of = 'all' } = useLocalSearchParams<{ of?: string }>(), router = useRouter(), by = useNarrow(of), all = useFilters().data, any = narrowed(of, by), found = useFind(by, bestFirst(by)), n = found.isPlaceholderData ? undefined : found.data?.pages[0]?.total, [more, setMore] = useState(false);
  const services = all?.services ?? [], few = more || services.length <= FEW + 1 ? services : services.filter((s, i) => i < FEW || s.id === by.service), set = (change: Partial<Narrow>) => narrow(of, change);
  const opts = (k: keyof Narrow, label: string, items: [string, string][], rest?: ReactNode) => (
    <View style={{ marginBottom: 24 }}>
      <T kind="strong" accessibilityRole="header" style={{ marginBottom: 10 }}>{label}</T>
      <Chips label={label}>{[['', 'Any'] as [string, string], ...items].map(([v, text]) => <Chip key={v} radio on={v === by[k]} onPress={() => set({ [k]: v })}>{text}</Chip>)}{rest}</Chips>
    </View>
  );
  return (
    <Sheet title="Filters" cancel="Close" ok={!any ? 'Done' : n === undefined ? 'Show titles' : n ? `Show ${many(n, 'title')}` : 'Nothing fits'} off={any && n === 0} onOk={() => router.back()}>
      {of !== 'movie' && of !== 'series' && <View style={{ marginBottom: 22 }}><Seg label="Movies or series" items={[['', 'All'], ...KINDS]} value={by.kind} onChange={(kind) => set({ kind })} /></View>}
      {opts('year', 'Year', times())}
      {opts('rating', 'Rating', RATINGS)}
      <View style={{ marginBottom: 24 }}><Label>Language</Label><Pick label="Language" wide items={[['', 'Any'], ...(all?.languages ?? []).map((l): [string, string] => [l.id, l.name])]} value={by.language} onChange={(language) => set({ language })} /></View>
      {services.length > 0 && opts('service', 'Streaming on', few.map((s) => [s.id, s.name]), few.length < services.length && <Chip onPress={() => setMore(true)}>More</Chip>)}
      {services.length > 0 && <T kind="tiny" tone="label2" style={{ marginTop: -12, marginBottom: 16 }}>{`What they have${all?.region ? ` in ${country(all.region)}` : ''}, from JustWatch.`}</T>}
      {any && <View style={{ alignItems: 'flex-start' }}><Button onPress={() => widen(of)}>Clear all filters</Button></View>}
    </Sheet>
  );
}
