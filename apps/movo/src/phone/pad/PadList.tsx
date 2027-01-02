import { useEffect } from 'react';
import { View } from 'react-native';
import { ApiProblem } from '@/api/client';
import { useFilters, useFind } from '@/api/titles';
import { Button, Empty, Pick, Press, Seg } from '@/kit';
import { Icon, many, T, useColours } from '@/look';
import { FromDatabase, Old } from '@/phone/find/data';
import { bestFirst, called, chosen, KINDS, narrow, RATINGS, times, useNarrow, widen } from '@/phone/find/narrow';
import { More } from '@/phone/parts/More';
import { PadCovers } from './PadCovers';

/** A genre, or whatever the filters leave, best rated first: its name, how many there are, and the choices beside them. On Home (of="all") the choices are in the bar, and what was chosen stands here to be taken away. */
export function PadList({ of }: { of: string }) {
  const c = useColours(), home = of === 'all', by = useNarrow(of), best = bestFirst(by), found = useFind(by, best), pages = found.data?.pages, all = useFilters().data, chips = home ? chosen(by, all).filter(([k]) => k !== 'genre') : [], clear = () => widen(of);
  const titles = [...new Map((pages ?? []).flatMap((p) => p.titles).map((t) => [t.id, t])).values()], head = home ? by.genre || 'Everything that fits' : called(of), kinds = !home && of !== 'movie' && of !== 'series';
  useEffect(() => (home ? undefined : () => widen(of)), [home, of]);
  const nothing = <Empty icon="filter" title="Nothing fits these filters" action={<Button onPress={clear}>Show everything</Button>}>Take one away, or show everything.</Empty>;
  return (
    <>
      <Old since={pages?.[0]?.oldSince} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 6, marginBottom: 18 }}>
        <T kind="name" accessibilityRole="header" style={{ fontSize: 21, lineHeight: 26, letterSpacing: -0.5 }}>{head}</T>
        {pages && <T tone="label2" accessibilityLiveRegion="polite">{`${many(pages[0]!.total, 'title')}, ${best ? 'best rated' : 'most popular'} first`}</T>}
        {home ? chips.length > 0 && <View accessibilityLabel="Chosen filters" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginLeft: 'auto' }}>
          {chips.map(([k, text]) => <Press key={k} label={`Remove ${text}`} round={99} onPress={() => narrow(of, { [k]: '' })}><View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 16, paddingRight: 13, borderRadius: 99, backgroundColor: c.fill }}><T kind="smallStrong">{text}</T><Icon name="close" size={14} tone="label2" bold={2.4} /></View></Press>)}
          <Button plain onPress={clear}>Clear all</Button>
        </View> : (
          <View accessibilityLabel="Filters" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
            {kinds && <Seg fit label="Movies or series" items={[['', 'All'], ...KINDS]} value={by.kind} onChange={(kind) => narrow(of, { kind })} />}
            <Pick label="Year" items={[['', 'Any year'], ...times()]} value={by.year} onChange={(year) => narrow(of, { year })} />
            <Pick label="Rating" items={[['', 'Any rating'], ...RATINGS]} value={by.rating} onChange={(rating) => narrow(of, { rating })} />
          </View>
        )}
      </View>
      {!pages && found.error instanceof ApiProblem && found.error.code === 'filter' ? nothing : (
        <FromDatabase like="covers" of={{ data: pages, error: found.error, refetch: found.refetch }}>
          {() => (titles.length ? (
            <>
              <PadCovers of={titles} />
              <More of={found} />
            </>
          ) : nothing)}
        </FromDatabase>
      )}
    </>
  );
}
