import { Stack, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ComponentProps } from 'react';
import { FlatList, RefreshControl, View, type ListRenderItemInfo } from 'react-native';
import Animated from 'react-native-reanimated';
import { useReach } from '@/api/client';
import { Button, Empty, Gone, PadFrame, Pick, Seg, Stale, useSwap } from '@/kit';
import { BigTitle, DROID, DroidFrame } from '@/kit/Droid';
import { SIZE, T, useColours, useEdge, useLarge, usePad, usePane, useWide } from '@/look';
import { setBy, useBy, useStock, useTitleList } from '@/phone/downloads/room';
import { Broken, RowBones, TitleRow } from '@/phone/downloads/Disk';
import { End } from '@/phone/parts/More';
import { countLine, ORDERS, type By, type TitleLine } from '@/phone/downloads/stock';

const COLUMN = 640, /** So far a corner reaches into the straight side with Apple's curve, and a little further */ UNDER = Math.ceil(SIZE.card * 1.6);
/** Everything in the library by what it takes. It loads one part after the other, before somebody reaches the end of it. */
export default function AllTitles() {
  const router = useRouter(), c = useColours(), edge = useEdge(), pad = usePad(), large = useLarge(), wide = useWide(), { width } = usePane(), by = useBy(), gone = useReach() === 'gone', old = !!useStock().data?.old, { q, titles, all } = useTitleList(by), [pulled, setPulled] = useState(false);
  // Another order shows its titles when they are there, one list after the other
  const of = `${by.kind} ${by.sort}`, had = useRef(of);
  if (!q.isPlaceholderData) had.current = of;
  const [shown, turning] = useSwap(had.current, { titles, all, by: q.isPlaceholderData ? null : by }), said = useRef(by);
  if (shown.by) said.current = shown.by;
  const pull = useCallback(() => { setPulled(true); void q.refetch().finally(() => setPulled(false)); }, [q.refetch]), orders = ORDERS.filter(([k]) => !old || k !== 'oldest'), order = orders.find(([k]) => k === by.sort)?.[1] ?? 'Largest first';
  const n = shown.titles.length, row = useCallback(({ item, index }: ListRenderItemInfo<TitleLine>) => (
    <Animated.View style={[{ overflow: 'hidden' }, turning]}>
      {/* A piece of one long card. It reaches under its neighbours, and the row cuts that off: Apple's curve needs all four corners */}
      <View style={{ backgroundColor: c.card, overflow: 'hidden', borderRadius: SIZE.card, ...(index ? { marginTop: -UNDER, paddingTop: UNDER } : {}), ...(index < n - 1 ? { marginBottom: -UNDER, paddingBottom: UNDER } : {}) }}>
        {index > 0 && <View style={{ height: 1, marginBottom: -1, zIndex: 1, marginLeft: 66, backgroundColor: c.sep }} />}
        <TitleRow of={item} />
      </View>
    </Animated.View>
  ), [c, n, turning]);
  const lists = (at?: Parameters<ComponentProps<typeof PadFrame>['children']>[0]) => {
    const side = at ? 0 : Math.max(0, (width - edge * 2 - COLUMN) / 2) * (wide ? 1 : 0);
    return (
      <FlatList
        data={shown.titles} keyExtractor={(t) => t.id} renderItem={row} initialNumToRender={12} maxToRenderPerBatch={16} windowSize={9} removeClippedSubviews={DROID} onEndReachedThreshold={2} onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage && !q.isFetchNextPageError) void q.fetchNextPage(); }}
        contentInsetAdjustmentBehavior={at ? 'never' : 'automatic'} scrollsToTop={at?.up} onScroll={at?.onScroll} scrollEventThrottle={at ? 16 : undefined} refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} progressViewOffset={at?.top} tintColor={c.label2} colors={[c.run]} progressBackgroundColor={c.card} />}
        contentContainerStyle={{ flexGrow: 1, ...(at ? { paddingLeft: at.left, paddingRight: at.right, paddingTop: at.top } : { paddingHorizontal: edge + side, paddingTop: 4 }), paddingBottom: pad ? 44 : 40 }}
        ListHeaderComponent={<View style={{ marginBottom: 12 }}>
          {DROID && !pad && <BigTitle>All titles</BigTitle>}
          {all && <Stale at={q.dataUpdatedAt} onAgain={q.refetch} />}
          <Seg label="Kind" items={[['all', 'All'], ['movie', 'Movies'], ['series', 'Series']]} value={by.kind} onChange={(kind: By['kind']) => setBy({ kind })} />
          <View style={{ flexDirection: large ? 'column' : 'row', alignItems: large ? 'flex-start' : 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, marginLeft: 4, minHeight: 44 }}>
            <T kind="small" tone="label2" num accessibilityLiveRegion="polite" style={large ? undefined : { flex: 1 }}>{shown.all ? countLine(said.current, shown.all) : ''}</T>
            {!pad && <Button plain soft words={15} icon="filter" label={`Order, ${order}`} onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'order' } })} style={{ marginRight: -8 }}>{order}</Button>}
          </View>
        </View>}
        ListEmptyComponent={gone && !all ? <Gone onAgain={() => void q.refetch()} /> : !all ? q.error ? <Broken title="The titles didn't load" what="this list" of={q} /> : <RowBones n={8} />
          : <Empty icon="filter" title={said.current.kind === 'series' ? 'No series here' : said.current.kind === 'movie' ? 'No movies here' : 'Nothing here yet'}>What movo adds shows up here, the largest first.</Empty>}
        ListFooterComponent={q.hasNextPage && n > 0 || q.isFetchNextPageError ? <End more={q.hasNextPage} pages={q.data?.pages.length ?? 0}>{q.isFetchNextPageError ? <View style={{ marginTop: 14 }}><Broken title="The rest didn't load" what="the next titles" of={{ error: q.error, refetch: q.fetchNextPage }} /></View> : <View style={{ marginTop: 12 }}><RowBones n={2} /></View>}</End> : undefined}
      />
    );
  };
  if (pad) return <PadFrame title="All titles" column={816} tools={<Pick label="Order" items={orders} value={by.sort} onChange={(sort) => setBy({ sort })} />}>{lists}</PadFrame>;
  if (DROID) return <DroidFrame title="All titles">{({ top, onScroll }) => lists({ top, left: edge, right: edge, up: true, onScroll })}</DroidFrame>;
  return <View style={{ flex: 1 }}><Stack.Screen options={{ title: 'All titles', headerLargeTitleEnabled: true }} />{lists()}</View>;
}
