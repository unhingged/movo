import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useBest } from '@/api/play';
import type { TitleCard } from '@/api/types';
import { Lifts, Opens, Press, Shelf, Stays } from '@/kit';
import { Blend } from '@/kit/Blend';
import { many, T, useEdge, useLarge, usePad, usePane } from '@/look';
import { prepare } from './ahead';
import { page, Shot } from './cards';
import { Name } from './name';
import { dayOf, forToday, two } from './today';
import { kindOf, length } from './words';

const ROUND = 17;
/** A few that are here and that this person hasn't seen, nearly as wide as the phone. Which ones: today.ts. not: what stands on the page already. */
export function Best({ not }: { not: { id: string }[] }) {
  const all = useBest().data, { width } = usePane(), edge = useEdge(), pad = usePad(), day = dayOf(), had = not.map((t) => t.id).join(), of = useMemo(() => forToday(all ?? [], day, new Set(had.split(','))), [all, day, had]);
  // The next one looks in by as much as the row leaves at its side
  const card = pad ? two(width - edge) : Math.min(480, width - 2 * (edge + 4));
  return <Shelf head="Here, and you haven't seen them" items={of} of={(t) => t.id} width={card}>{(t) => <Big of={t} width={card} />}</Shelf>;
}

/** The words lie on the dark end of the picture, so they can be read on every one. With large text they stand under it, where they have room. */
function Big({ of: t, width }: { of: TitleCard; width: number }) {
  const large = useLarge(), what = [t.genres[0] ?? kindOf(t.kind), t.seasons ? many(t.seasons, 'season') : t.minutes ? length(t.minutes) : t.year && String(t.year)].filter(Boolean) as string[];
  return (
    <Opens to={page(t.id)} before={() => prepare(t.id)}>{(open) => (
      <Press label={[t.name, ...what].join(', ')} round={ROUND} onNear={() => prepare(t.id)} onPress={open}>
        <View>
          <Lifts shape={16 / 9}><Shot id={t.id} name={t.name} round={ROUND}>{!large && <Blend colors={['rgba(8,9,11,0)', 'rgba(8,9,11,.62)', 'rgba(8,9,11,.78)']} locations={[0.32, 0.66, 1]} style={StyleSheet.absoluteFill} />}</Shot></Lifts>
          {!large && <Stays><View style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: 16, paddingBottom: 13, gap: 7 }}><Name id={t.id} title={t.name} none={!t.hasLettering} width={width * 0.56} height={56} left small /><T kind="smallStrong" num numberOfLines={1} style={{ color: '#fff' }}>{what.join(' · ')}</T></View></Stays>}
        </View>
        {large && <View style={{ paddingTop: 10, paddingHorizontal: 2 }}><T kind="strong">{t.name}</T><T kind="small" tone="label2" num>{what.join(', ')}</T></View>}
      </Press>
    )}</Opens>
  );
}
