import { View } from 'react-native';
import type { TitleCard } from '@/api/types';
import { Card, Head } from '@/kit';
import { T, useLarge, usePane } from '@/look';
import { prepare } from '@/phone/find/ahead';
import { page, Says } from '@/phone/find/cards';
import { kindOf, where } from '@/phone/find/words';

/** The width of the text on a page whose column is at most so wide. */
export const useColumn = (most = Infinity) => Math.min(most, usePane().width - 64);
/** Covers in columns of at least 140, as in the browser. */
export function useColumns(room: number) { const large = useLarge(), n = Math.max(2, Math.floor((room + 20) / ((large ? 200 : 140) + 20))); return { n, wide: (room - 20 * (n - 1)) / n }; }

/** What it is, and under that where it is on its way, or that it is here. */
export function both(t: TitleCard, sub?: string) {
  const what = sub ?? [kindOf(t.kind), t.year && String(t.year)].filter(Boolean).join(', '), s = t.standing.kind === 'none' ? null : where(t.standing);
  return { sub: <><T kind="tiny" tone="label2" num numberOfLines={2}>{what}</T>{s && <View style={{ marginTop: 1 }}><Says of={s} kind="tinyStrong" /></View>}</>, says: [what, s?.text].filter(Boolean).join(', ') };
}

export function PadCovers({ of, head, sub, press, most = 1000 }: { of: TitleCard[]; head?: string; sub?: (t: TitleCard) => string; press?: () => void; most?: number }) {
  const { wide } = useColumns(useColumn(most));
  if (!of.length) return null;
  return (
    <View style={{ marginBottom: 40 }}>
      {head && <Head text={head} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, rowGap: 28 }}>{of.map((t) => <Card key={t.id} id={t.id} title={t.name} width={wide} none={!t.hasPoster} {...both(t, sub?.(t))} to={page(t.id)} onNear={() => prepare(t.id)} onPress={() => { press?.(); prepare(t.id); }} />)}</View>
    </View>
  );
}
