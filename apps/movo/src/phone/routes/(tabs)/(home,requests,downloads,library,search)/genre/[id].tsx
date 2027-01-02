import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { ApiProblem } from '@/api/client';
import { useFilters, useFind } from '@/api/titles';
import { Button, Empty, Page, Press, Tool } from '@/kit';
import { DROID } from '@/kit/Droid';
import { Icon, many, T, useColours, usePad } from '@/look';
import { FromDatabase, Old } from '@/phone/find/data';
import { bestFirst, called, chosen, narrow, narrowed, useNarrow, widen } from '@/phone/find/narrow';
import { Covers } from '@/phone/find/results';
import { PadList } from '@/phone/pad/PadList';
import { More } from '@/phone/parts/More';
import { ToSearch } from '@/phone/pad/SearchField';

/** A genre, all movies, all series, or whatever the filters leave, best rated first. A cover says when its title is here. */
export default function Genre() {
  const { id = 'all' } = useLocalSearchParams<{ id: string }>();
  return usePad() ? <Page title={called(id)} wide most={1000} field={<ToSearch />}><PadList of={id} /></Page> : <OnPhone id={id} />;
}

function OnPhone({ id }: { id: string }) {
  const router = useRouter(), c = useColours(), by = useNarrow(id), best = bestFirst(by), some = narrowed(id, by), found = useFind(by, best), pages = found.data?.pages, all = useFilters().data;
  const titles = [...new Map((pages ?? []).flatMap((p) => p.titles).map((t) => [t.id, t])).values()], chips = some ? chosen(by, all) : [];
  useEffect(() => () => widen(id), [id]);
  const nothing = <Empty icon="filter" title="Nothing fits these filters" action={<Button onPress={() => widen(id)}>Show everything</Button>}>Take one away, or show everything.</Empty>;
  return (
    <Page title={id === 'all' ? 'Everything' : called(id)} large wide onRefresh={() => found.refetch()} tools={<Tool icon="filter" label={some ? `Filters, ${chips.length} chosen` : 'Filters'} dot={some} onPress={() => router.push({ pathname: '/sheet/filter', params: { of: id } })} />}>
      <Old since={pages?.[0]?.oldSince} />
      {chips.length > 0 && (
        <View accessibilityLabel="Chosen filters" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {chips.map(([k, text]) => <Press key={k} label={`Remove ${text}`} round={99} onPress={() => narrow(id, { [k]: '' })}><View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 16, paddingRight: 13, borderRadius: 99, backgroundColor: c.fill }}><T kind="smallStrong">{text}</T><Icon name="close" size={14} tone="label2" bold={2.4} /></View></Press>)}
          <Button plain onPress={() => widen(id)}>Clear all</Button>
        </View>
      )}
      {!pages && found.error instanceof ApiProblem && found.error.code === 'filter' ? nothing : (
        <FromDatabase like="covers" of={{ data: pages, error: found.error, refetch: found.refetch }}>
          {(p) => (titles.length ? (
            <>
              <T kind={DROID ? 'body' : 'small'} tone="label2" accessibilityLiveRegion="polite" style={{ marginHorizontal: 4, marginTop: DROID ? -6 : 0, marginBottom: 14 }}>{`${many(p[0]!.total, 'title')}, ${best ? 'best rated' : 'most popular'} first`}</T>
              <Covers of={titles} />
              <More of={found} />
            </>
          ) : nothing)}
        </FromDatabase>
      )}
    </Page>
  );
}
