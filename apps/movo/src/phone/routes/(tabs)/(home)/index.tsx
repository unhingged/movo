import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { useSharedValue, type SharedValue } from 'react-native-reanimated';
import { queries, runs, usePerson } from '@/api/client';
import { useCarryOn, usePlayTitle } from '@/api/play';
import { useMoving } from '@/api/requests';
import { useDiscover, useMine, useTitleView } from '@/api/titles';
import type { CarryOn, DiscoverRow, DiscoverView, RequestLine, TitleView } from '@/api/types';
import { Button, Empty, Head, Lifts, Opens, Page, Poster, Press, Shelf, useHere } from '@/kit';
import { CORNER, LIFT, SIZE, T, useColours, useDark, useEdge, useBeside, useLarge, usePad, usePane, useWide } from '@/look';
import { Chip } from '@/phone/parts/Chip';
import { coming } from '@/kit/soft';
import { Light } from '@/phone/parts/Light';
import { Within } from '@/phone/parts/Within';
import { Top } from '@/phone/parts/Top';
import { prepare } from '@/phone/find/ahead';
import { Carry, page, Titles, usePlay, Way } from '@/phone/find/cards';
import { FromDatabase, Old } from '@/phone/find/data';
import { Best } from '@/phone/find/big';
import { Popular, useHigh } from '@/phone/find/lead';
import { called, narrowed, TASTE, useNarrow } from '@/phone/find/narrow';
import { OverPicture, usePicture } from '@/phone/find/room';
import { fresh } from '@/phone/find/watch';
import { HomeTools } from '@/phone/pad/HomeTools';
import { PadList } from '@/phone/pad/PadList';
import { ago, cap, length, res, seasons } from '@/phone/find/words';

export default function Home() {
  const going = useCarryOn(), discover = useDiscover(), d = discover.data, begun = !!going.data?.length, high = useHigh(), { past, onScroll } = usePicture(high), pictured = !!d?.lead.length, y = useSharedValue(0), pad = usePad(), by = useNarrow('all');
  const again = () => Promise.all([queries.invalidateQueries({ queryKey: ['play'] }), queries.invalidateQueries({ queryKey: ['titles', 'discover'] }), queries.invalidateQueries({ queryKey: ['requests'] })]);
  // The page waits until movo has said what somebody half watched: otherwise that row would push everything down a moment later. An error is an answer too, and it counts for good: asking again puts the question back to "not answered", and the page would go away with it
  const said = going.data !== undefined || going.error !== null, [heard, hear] = useState(said), ready = said || heard;
  useEffect(() => { if (said) hear(true); }, [said]);
  // Only once it is certain that the movie database has nothing to say: while it is only slow, that row would stand at the top for a moment and then jump down. It stays certain while movo asks again
  const [lost, lose] = useState(false), without = !d && (lost || discover.error !== null);
  useEffect(() => { if (d) lose(false); else if (discover.error) lose(true); }, [!!d, discover.error]);
  // On a tablet the filters are in the bar, and what they leave takes the place of the rows, as in the browser
  if (pad && narrowed('all', by)) return <Page title="Home" wide tools={<HomeTools />}><PadList of="all" /></Page>;
  return (
    <Page title="Home" art={pictured || !ready || (!d && !without)} large={!pictured} wide named tools={pad ? <HomeTools /> : <Top />} onRefresh={again} onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => { y.value = e.nativeEvent.contentOffset.y; onScroll(e); }}>
      {!pictured && <Light within of={null} />}
      {pictured && <OverPicture title="Home" past={past} />}
      <FromDatabase own like="home" of={!ready ? { ...discover, data: undefined, error: null } : begun && !d && without ? { ...discover, data: NOTHING } : discover}>{(d) => (
        /* The top is the same for everybody. What somebody has begun is the first row under it */
        d.lead.length > 0 ? <Led of={d} going={going.data ?? NONE} past={past} y={y} /> : <Rows of={d} going={going.data ?? NONE} />
      )}</FromDatabase>
    </Page>
  );
}
const POPULAR = 'Popular now';
/** What somebody half watched is at home, so it is there when the movie database isn't. */
const NONE: CarryOn[] = [];
const NOTHING: DiscoverView = { lead: [], rows: [], oldSince: null, popular: [] };

/** The featured title, its light on the page, and what is under it. Apart from the page, so the bar at the top isn't made anew with every change: on an iPhone everything would stop for a moment. */
function Led({ of: d, going, past, y }: { of: DiscoverView; going: CarryOn[]; past: boolean; y: SharedValue<number> }) {
  const here = useHere();
  // The light goes with the picture. What stands on the page takes its colour when everything is still again
  const [shown, setShown] = useState<{ id: string; ms: number }>(), [stands, rest] = useState<string>(), show = useCallback((id: string, ms: number) => setShown({ id, ms }), []), rows = useMemo(() => <Rows of={d} going={going} />, [d, going]);
  return (
    <>
      <Light within of={shown?.id} much={0.95} ms={shown?.ms} y={y} />
      <Popular of={d.lead} resting={!here || past} onShow={show} onRest={rest} />
      <Within of={stands} much={0.95}><Animated.View entering={coming(280)}>{rows}</Animated.View></Within>
    </>
  );
}

function Rows({ of: d, going }: { of: DiscoverView; going: CarryOn[] }) {
  const mine = useMine().data, wide = useWide(), pad = usePad(), c = useColours(), me = usePerson(), row = (k: string) => d.rows.find((r) => r.key === k), fresh_ = row('new'), rest = d.rows.filter((r) => r.key !== 'new' && r.key !== 'soon' && r.key !== 'trending');
  const all = useWindowDimensions().width, router = useRouter(), lines = [...mine?.moving.lines ?? [], ...mine?.waiting.lines ?? []].sort((a, b) => Number(b.state === 'downloading') - Number(a.state === 'downloading') || b.askedAt.localeCompare(a.askedAt)), came = mine?.ready.lines[0], card = pad ? Math.max(232, Math.min(320, Math.round(all * 0.23))) : wide ? 268 : 236;
  // The name of a row leads to all of it, when movo says that there is more. A tablet has a place for the library, and that is all of what is new there
  const all_ = (r: DiscoverRow) => (pad && r.key === 'new' ? { label: 'Show all', onPress: () => router.navigate('/library') } : r.more ? { label: 'Show all', onPress: () => router.push({ pathname: '/row/[key]', params: { key: r.key, name: r.key === 'trending' ? POPULAR : r.name } }) } : undefined);
  // The whole list from its first place, also with what leads the page: the numbers on the covers are those of the list. An older movo may not have it, and then there are no numbers
  const trending = row('trending'), whole = d.popular.length > 0, week = whole ? d.popular : trending?.titles ?? [];
  if (!d.rows.length && !d.lead.length && !going.length) return <Empty icon="discover" title="Nothing to show yet" look="room">The movie database gave an empty list. Try again in a while, or search for a title.</Empty>;
  return (
    <View style={{ paddingTop: pad ? 4 : 6 }}>
      <Shelf head="Carry on watching" items={going} of={(x) => x.titleId} width={card} >{(x) => <Carry of={x} width={card} />}</Shelf>
      <Old since={d.oldSince} />
      {came && (wide && !pad ? <Pair of={came} lines={lines} /> : <Came of={came} />)}
      {fresh_ && <Titles head={fresh_.name} more={all_(fresh_)} of={fresh_.titles} plain />}
      <Best not={[...d.lead, ...fresh_?.titles ?? [], ...going.map((x) => ({ id: x.titleId }))]} />
      {!(wide && !pad && came) && <Ways of={lines} />}
      {(d.rows.length > 0) && (
        <>
          <View style={{ marginHorizontal: wide && !pad ? 0 : 4, marginTop: pad ? 38 - 30 : 10, marginBottom: 14, paddingTop: 28, borderTopWidth: 1, borderTopColor: c.sep, gap: 2 }}>
            <T kind="name" accessibilityRole="header" style={{ fontSize: 26, lineHeight: 30, letterSpacing: -0.9 }}>Not here yet</T>
            <T kind="small" tone="label2">{me.role === 'viewer' ? `You can look around. ${mine?.boss ?? 'Whoever runs movo'} can let you ask for titles.` : runs(me) || me.skipsApproval ? "Ask for something, and movo looks for it." : `Ask for something, and ${mine?.boss ?? 'whoever runs movo'} decides.`}</T>
          </View>
          <Taste />
          {week.length > 0 && <Titles head={POPULAR} more={trending && all_(trending)} of={week} places={whole} />}
          {row('soon') && <Titles head={row('soon')!.name} more={all_(row('soon')!)} of={row('soon')!.titles} soon />}
          {rest.map((r) => <Titles key={r.key} head={r.name} more={all_(r)} of={r.titles} />)}
        </>
      )}
    </View>
  );
}

/** The kinds and genres, one press from their list. */
function Taste() {
  const router = useRouter(), wide = useWide(), edge = useEdge(), all = TASTE.map((g) => <Chip key={g} raised roomy={wide} onPress={() => router.push({ pathname: '/genre/[id]', params: { id: g } })}>{called(g)}</Chip>);
  if (wide) return <View accessibilityLabel="Browse" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 34 }}>{all}</View>;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Browse" style={{ marginHorizontal: -edge, marginBottom: 26, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: edge + 4 }}>{all}</ScrollView>;
}

/** What somebody asked for and doesn't have yet. On a phone it opens the request, which says more about the way. */
function Ways({ of }: { of: RequestLine[] }) {
  const router = useRouter(), wide = useWide(), pad = usePad(), { width } = usePane(), me = usePerson(), large = useLarge(), lines = useMoving(of), says = (r: RequestLine) => (r.seasons.length ? cap(seasons(r.seasons)) : undefined);
  const wider = (r: RequestLine, sub = says(r)) => <Opens to={page(r.titleId)} before={() => prepare(r.titleId)}>{(open) => <Way of={r} sub={sub} onPress={open} />}</Opens>;
  if (!lines.length) return null;
  const room = width - 64, n = Math.max(1, Math.floor((room + 14) / (258 + 14)));
  if (pad) return <View style={{ marginBottom: 40 }}><Head text="On its way" more={me.role === 'member' ? { label: 'My requests', onPress: () => router.navigate('/requests') } : undefined} /><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>{lines.map((r) => <View key={r.id} style={{ width: (room - 14 * (n - 1)) / n }}>{wider(r, says(r) ?? (r.year ? String(r.year) : undefined))}</View>)}</View></View>;
  if (wide) return <View style={{ marginBottom: 28, gap: 10 }}><T kind="head">On its way</T>{lines.slice(0, 2).map((r) => <View key={r.id}>{wider(r)}</View>)}</View>;
  return <Shelf head="On its way" items={lines} of={(r) => r.id} width={large ? 330 : 306}>{(r) => <Way of={r} sub={says(r)} onPress={() => router.push({ pathname: '/request/[id]', params: { id: r.id } })} />}</Shelf>;
}

/** The newest one that came because of this person, until they have begun with it. */
/** It is at home, and nobody has begun it at this person's place. */
const untouched = (t: TitleView | undefined, p: Parameters<typeof fresh>[0] | undefined) => !!t?.addedAt && !t.goneAt && (!p || fresh(p));
/** On a tablet that lies down what has come stands next to what is on its way. Upright it stands over it. */
function Pair({ of: r, lines }: { of: RequestLine; lines: RequestLine[] }) {
  const p = usePlayTitle(r.titleId).data, t = useTitleView(r.titleId).data, beside = useBeside();
  return !untouched(t, p) ? <Ways of={lines} /> : !beside ? <><Came of={r} /><Ways of={lines} /></> : <View style={{ flexDirection: 'row', gap: 28 }}><View style={{ flex: 5 }}><Came of={r} /></View><View style={{ flex: 6 }}><Ways of={lines} /></View></View>;
}
function Came({ of: r }: { of: RequestLine }) {
  const p = usePlayTitle(r.titleId), t = useTitleView(r.titleId).data, play = usePlay(), c = useColours(), dark = useDark(), wide = useWide(), pad = usePad(), large = useLarge();
  if (!t || !untouched(t, p.data)) return null;
  const facts = [t.kind === 'movie' ? t.minutes && length(t.minutes).replace(/ /g, '\u00a0') /* "2 h 13 min" never breaks */ : r.seasons.length > 0 && cap(seasons(r.seasons)), t.copy?.resolution && `in ${res(t.copy.resolution)}`].filter(Boolean).join(', ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: wide ? 18 : 14, marginBottom: pad ? 30 : 28, maxWidth: pad ? 620 : undefined, borderRadius: SIZE.card, backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>
      {!large && <Opens to={page(r.titleId)} before={() => prepare(r.titleId)}>{(open) => <Press label={`About ${r.titleName}`} round={CORNER.cover(14)} onNear={() => prepare(r.titleId)} onPress={open}><Lifts><Poster id={r.titleId} title={r.titleName} quiet size="l" round={CORNER.cover(14)} style={{ width: pad ? 120 : wide ? 132 : 104 }} /></Lifts></Press>}</Opens>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T kind="name" accessibilityRole="header">{`${r.titleName} is here`}</T>
        <T kind="small" tone="label2" style={{ marginTop: 2, marginBottom: 12 }}>{`You asked for it ${ago(r.askedAt)}.${facts && ` ${facts}.`}`}</T>
        {/* Not the main button: that one is in the picture above */}
        <Button icon="play" label={`Watch ${r.titleName}`} onPress={() => play(r.titleId, p.data?.next ?? {})}>Watch</Button>
      </View>
    </View>
  );
}
