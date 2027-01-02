/* The episodes of a series on a tablet, after prototype/title/pad.js: a row on the page of the title, and all of them on a page of their own. */
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { FlatList, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { runs, usePerson, useReach } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { useTitleAsk } from '@/api/requests';
import { useMute } from '@/api/subs';
import { useSeason, useTitleView } from '@/api/titles';
import type { EpisodeView, SeasonView, TitleView } from '@/api/types';
import { Bar, Button, Empty, Flow, Frames, Knob, Menu, Page, Press, Tag, usePhase, Wide } from '@/kit';
import { useBreath } from '@/kit/Bones';
import { DROID } from '@/kit/Droid';
import { Before } from '@/kit/Flow';
import { coming, leaving } from '@/kit/soft';
import { CORNER, haptic, Icon, InTheDark, LIFT, OVER, T, Tinted, useBeside, useColours, useDark, useEdge, useLarge, usePane } from '@/look';
import { useActions, useGaps } from '@/phone/find/actions';
import { prepareSeason } from '@/phone/find/ahead';
import { held } from '@/phone/find/answer';
import { Disc, usePlay } from '@/phone/find/cards';
import { FromDatabase } from '@/phone/find/data';
import { useDots } from '@/phone/find/dots';
import { H2, Section } from '@/phone/find/heads';
import { Held } from '@/phone/find/OnShot';
import { opening } from '@/phone/find/opening';
import { markOf, seasonIs, seasonSays, tagOf, underOf, useAway, useGoing, type Away } from '@/phone/find/season';
import { beginsAt, cardOf, seasonTitle } from '@/phone/find/tells';
import { useMark } from '@/phone/find/todo';
import { fresh } from '@/phone/find/watch';
import { Light } from '@/phone/parts/Light';
import { Within } from '@/phone/parts/Within';

const WIDTH = 264, CARD = 300, GAP = 20;

/** The answer for the season that is open. While another one is on its way the one before stays there, a little back. */
function useOpen(t: TitleView, season: number) {
  const s = t.seasons.find((x) => x.number === season) ?? t.seasons[0]!, q = useSeason(t.id, s.number), list = q.data, before = q.isPlaceholderData, of = t.seasons.find((x) => x.number === (list?.[0]?.season ?? s.number)) ?? s;
  return { s, q, list, before, /* whose episodes these are */ of };
}

/** The row on the page. It begins with what this person watches next, and otherwise at its start. */
export function Episodes({ of: t, season, onSeason }: { of: TitleView; season: number; onSeason: (season: number) => void }) {
  const { s, q, list, before, of } = useOpen(t, season), p = usePlayTitle(t.id, held(t)).data, [waited] = useState(!list), router = useRouter(), begun = !!p && !fresh(p);
  return (
    <Section>
      <Head of={t} season={s} list={before ? undefined : list} onSeason={onSeason}>
        <Button height={DROID ? 48 : 44} words={16} onPress={() => router.push({ pathname: '/episodes/[id]', params: { id: t.id, season: String(s.number) } })}>All episodes</Button>
      </Head>
      {!list && q.error ? <FromDatabase of={q}>{() => null}</FromDatabase> : (
        <Flow>{list ? <Animated.View key={of.number} entering={waited || before ? coming() : undefined} exiting={leaving()}><Before on={before}><Row of={t} season={of} list={list} at={begun && p.next?.season === of.number ? beginsAt(of.number, list, p) : 0} begun={begun} /></Before></Animated.View> : <Animated.View exiting={leaving()}><Awaited /></Animated.View>}</Flow>
      )}
      <Follows of={t} />
    </Section>
  );
}
/** It is put where it begins once, and after that it stays where a finger left it. */
function Row({ of: t, season: s, list, at, begun }: { of: TitleView; season: SeasonView; list: EpisodeView[]; at: number; begun: boolean }) {
  const edge = useEdge(), large = useLarge(), width = large ? 320 : WIDTH, away = useAway(t, s, list), lead = away ? CARD + GAP : 0, key = `${s.number} ${begun} ${!!away}`, [first, setFirst] = useState({ key, at: away ? 0 : at });
  if (first.key !== key) setFirst({ key, at: away ? 0 : at });
  const from = first.key === key ? first.at : at, spot = (i: number) => lead + (width + GAP) * i;
  return (
    <FlatList
      key={first.key} horizontal data={list} keyExtractor={(e) => `${e.season}-${e.number}`} showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToOffsets={[0, ...list.map((_, i) => spot(i)).filter(Boolean)]} style={{ marginHorizontal: -edge }} contentContainerStyle={{ paddingHorizontal: edge, paddingTop: 2, paddingBottom: 4 }}
      ListHeaderComponent={away ? <Absent of={away} title={t} style={{ width: CARD, marginRight: GAP }} /> : undefined} ListHeaderComponentStyle={{ alignSelf: 'stretch' }} ItemSeparatorComponent={Space}
      contentOffset={from ? { x: spot(from), y: 0 } : undefined} initialNumToRender={Math.max(6, from + 5)} windowSize={5}
      renderItem={({ item }) => <Episode of={item} title={t} width={width} />}
    />
  );
}
const Space = () => <View style={{ width: GAP }} />;

/** The season, how it stands, and what can be done with it. The season is a menu: all of them, and a tick for this one. */
function Head({ of: t, season: s, list, onSeason, all, children }: { of: TitleView; season: SeasonView; list: EpisodeView[] | undefined; onSeason: (season: number) => void; /** On the page with all of them */ all?: boolean; children?: ReactNode }) {
  const c = useColours(), large = useLarge(), subs = useMute(t.id, true), p = usePlayTitle(t.id, held(t)).data, mark = useMark(t, p, true), seen = markOf(p, s.number), gone = s.marks.includes('missing'), look = useActions(t.id, true).all.find((x) => x.key === 'gaps'), far = useReach() === 'gone', name = seasonTitle(s.number), high = DROID ? 48 : 44;
  const turn = () => seen && mark.set(!seen.done, s.number, null, seen.said), groups = [t.seasons.map((x) => ({ key: `s${x.number}`, label: seasonTitle(x.number), sub: seasonIs(t, x, subs.season(x.number)), on: x === s, onPress: () => { haptic.choose(); prepareSeason(t.id, x.number); onSeason(x.number); } })), seen ? [{ key: 'seen', label: seen.label, icon: seen.done ? 'checkcircle' as const : 'check' as const, onPress: turn }] : []];
  return (
    <View style={{ flexDirection: 'row', flexWrap: large ? 'wrap' : 'nowrap', alignItems: 'center', columnGap: 14, rowGap: 8, minHeight: high, marginBottom: all ? 20 : 12 }}>
      {t.seasons.length > 1
        ? <Menu groups={groups} label={`${name}, ${seasonIs(t, s, subs.season(s.number))}. Choose a season`} round={high / 2}>{(on) => <View style={{ minHeight: high, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 14, borderRadius: high / 2, backgroundColor: on ? c.fill2 : c.fill }}><H2 bare>{name}</H2><Icon name="down" size={16} tone="label2" bold={3} grows /></View>}</Menu>
        : <H2 bare>Episodes</H2>}
      {list ? <T style={{ flex: large ? undefined : 1, fontSize: 16, lineHeight: 21, color: gone ? c.need : c.label2 }}>{seasonSays(t, s, subs.season(s.number), list)}</T> : <View style={{ flex: 1 }} />}
      {!all && gone && look && held(t) && <Button height={high} words={16} icon={look.icon} busy={look.busy} disabled={far} onPress={look.onPress}>{look.label}</Button>}
      {all && seen && <Button height={high} words={16} icon="check" chosen={seen.done} busy={mark.busy} onPress={turn}>{seen.label}</Button>}
      {children}
    </View>
  );
}

/** One episode: its picture, its number and name, how long it is or how much is left, and what happens. All of it plays the episode, and three dots beside the name hold the rest. A watched one has a tick on its picture. whole: on the page with all of them, with its day and its whole text. */
function Episode({ of: e, title: t, width, whole }: { of: EpisodeView; title: TitleView; width: number; whole?: boolean }) {
  const c = useColours(), dark = useDark(), large = useLarge(), admin = runs(usePerson()), play = usePlay(), p = usePlayTitle(t.id, held(t)).data, ask = useTitleAsk(t.id, true).data, gaps = useGaps(ask), far = useReach() === 'gone', [broken, setBroken] = useState(false), x = cardOf(e, t, p, useMute(t.id, true).mute(e.season, e.number)), { menu, tick } = useDots(t, e, x), high = Math.round((width * 9) / 16), tag = tagOf(e, t, x), under = underOf(e, x, whole), weak = e.mark === 'none' || e.mark === 'missing' ? 0.55 : e.mark === 'soon' ? 0.75 : 1, img = e.picture && !broken, may = x.gap && ask?.mayAsk && !t.request;
  const inside = (
    <>
      <View style={{ width, height: high, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
        {img ? <View style={{ position: 'absolute', inset: 0, opacity: weak }}><Wide id={t.id} season={e.season} episode={e.number} onMissing={() => setBroken(true)} style={{ position: 'absolute', inset: 0 }} /></View> : <T kind="name" tone="label2" style={{ fontSize: 26, lineHeight: 30 }}>{String(e.number)}</T>}
        {x.can && <Disc size={42} />}
        {x.at > 0 && <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}><Bar at={x.at} high={4} over /></View>}
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0, borderRadius: 12, borderWidth: 0.5, borderColor: dark ? 'rgba(255,255,255,.12)' : 'rgba(14,15,18,.1)' }} />
      </View>
      <T tone={e.mark === 'none' || e.mark === 'soon' ? 'label2' : 'label'} numberOfLines={whole || large ? undefined : 2} style={{ marginTop: 10, paddingRight: menu.length ? 38 : 4, fontSize: 16, lineHeight: 21, fontWeight: '600' }}>{`${e.number}. ${e.name}`}</T>
      {under !== '' && <T kind="small" tone="label2" style={{ lineHeight: 20 }}>{under}</T>}
      {x.text !== '' && <T kind="small" tone="label2" numberOfLines={whole ? undefined : 3} style={{ marginTop: 4, lineHeight: 20 }}>{x.text}</T>}
      {x.mute !== '' && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}><Icon name="captions" size={14} tone="label2" /><T kind="small" tone="label2" style={{ flex: 1, lineHeight: 20 }}>{x.mute}</T></View>}
    </>
  );
  return (
    <View style={{ width }}>
      {x.can ? <Press round={12} sink={DROID ? 1 : 0.985} label={x.aloud} onPress={() => play(t.id, { season: e.season, episode: e.number })} onLongPress={tick} atOnce hold={x.watched ? 'Not watched' : 'Mark as watched'}>{inside}</Press> : <View accessible accessibilityLabel={x.aloud}>{inside}</View>}
      {may ? <InTheDark><Tinted by={ON}><View style={{ position: 'absolute', left: 8, top: 8 }}><Button height={DROID ? 48 : 44} words={15} busy={gaps.busy} disabled={far} label={`${admin ? 'Look for' : 'Ask for'} episode ${e.number}`} onPress={() => gaps.get([{ season: e.season, number: e.number }])}>{admin ? 'Look for it' : 'Ask for it'}</Button></View></Tinted></InTheDark>
        : tag && <InTheDark><Tinted by={ON}><View pointerEvents="none" style={{ position: 'absolute', left: 8, top: 8 }}><Tag tone={tag.tone} icon={tag.icon}>{tag.text}</Tag></View></Tinted></InTheDark>}
      {x.can && x.watched && <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', right: 11, top: 11, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}><Icon name="check" size={15} color="#111316" bold={3} /></View>}
      {menu.length > 0 && <Menu groups={menu} label={`More about episode ${e.number}`} round={14} style={{ position: 'absolute', right: -12, top: high - 3 }}>{(on) => <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>{on && <Held colour={c.fill} />}<Icon name="more" size={21} tone="label2" /></View>}</Menu>}
    </View>
  );
}
/** What lies on the picture of an episode has its own dark under it. */
const ON = { ...OVER, card: '#17181c', fill: 'rgba(12,13,16,.8)', fill2: 'rgba(44,46,52,.9)' };

/** A season that isn't here says so where its episodes would be, and that is where it can be asked for. */
function Absent({ of: x, title: t, style }: { of: Away; title: TitleView; style: object }) {
  const c = useColours(), dark = useDark(), router = useRouter(), far = useReach() === 'gone';
  return (
    <View style={[{ flexGrow: 1, alignItems: 'flex-start', paddingVertical: 18, paddingHorizontal: 20, borderRadius: CORNER.card(18), backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }, style]}>
      <View accessible style={{ flexGrow: 1, paddingBottom: 14 }}><T style={{ fontSize: 18, lineHeight: 23, fontWeight: '700' }}>{x.head}</T><T tone="label2" style={{ marginTop: 4, fontSize: 16, lineHeight: 21 }}>{x.text}</T></View>
      {x.steps && t.request && <View style={{ marginBottom: 14 }}><Frames of={t.request} /></View>}
      {x.act && <Button height={DROID ? 48 : 44} words={16} icon={x.act.icon} disabled={far && 'ask' in x.act.to} onPress={() => { const { to } = x.act!; router.push('ask' in to ? { pathname: '/sheet/ask', params: { id: t.id, seasons: to.ask.join(',') } } : { pathname: '/request/[id]', params: { id: to.request } }); }}>{x.act.label}</Button>}
    </View>
  );
}

/** New episodes of a series that goes on. */
function Follows({ of: t }: { of: TitleView }) {
  const x = useGoing(t);
  if (!x) return null;
  return (
    <Flow comes style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 26, marginTop: 20 }}>
      {x.rows.map((r) => <Press key={r.key} role="switch" label={r.label} hint={r.key === 'tell' ? `${x.where.charAt(0).toUpperCase()}${x.where.slice(1)}` : undefined} state={{ checked: r.on }} sink={1} round={10} onPress={() => { haptic.choose(); r.turn(); }}><View style={{ minHeight: DROID ? 48 : 44, flexDirection: 'row', alignItems: 'center', gap: 16 }}><T style={{ fontSize: 16, lineHeight: 21, fontWeight: '600', flexShrink: 1 }}>{r.label}</T><View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Knob on={r.on} /></View></View></Press>)}
      <T kind="small" tone="label2" style={{ lineHeight: 20, flexShrink: 1 }}>{x.foot}</T>
    </Flow>
  );
}

/** The places of the episodes while they are on their way. */
const lines = (fill: string) => <View style={{ height: 125, paddingTop: 14, gap: 11 }}>{(['62%', '26%', '94%', '80%'] as const).map((w) => <View key={w} style={{ width: w, height: 11, borderRadius: 6, backgroundColor: fill }} />)}</View>;
function Awaited({ wide, columns }: { wide?: number; columns?: number }) {
  const c = useColours(), breath = useBreath(), edge = useEdge(), width = wide ?? WIDTH;
  return <Animated.View entering={coming(220, 180)} accessible accessibilityRole="progressbar" accessibilityLabel="Loading the episodes" style={wide ? undefined : { marginHorizontal: -edge, overflow: 'hidden' }}><Animated.View style={[{ flexDirection: 'row', flexWrap: wide ? 'wrap' : 'nowrap', columnGap: wide ? 22 : GAP, rowGap: 30, paddingTop: 2, paddingBottom: 4, paddingHorizontal: wide ? 0 : edge }, breath]}>{Array.from({ length: wide ? columns! * 3 : 5 }, (_, n) => <View key={n} style={{ width }}><View style={{ width, aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: c.fill2 }} />{lines(c.fill2)}</View>)}</Animated.View></Animated.View>;
}

// ---------- All of them ----------

/** So many rows are there from the first moment. The others come when the page stands, or it would be late. */
const FEW = 3;
export function EpisodesPage({ id, season }: { id: string; season?: number }) {
  const q = useTitleView(id), t = q.data;
  return (
    <Page title={t?.name ?? ''} large wide>
      <Light within of={id} much={0.8} />
      <Within of={id} much={0.8}>{t?.seasons.length ? <All of={t} typed={season} /> : t ? <Empty icon="tv" title="No episodes yet">The movie database doesn't know of any.</Empty> : <FromDatabase of={q}>{() => null}</FromDatabase>}</Within>
    </Page>
  );
}
function All({ of: t, typed }: { of: TitleView; typed?: number }) {
  const p = usePlayTitle(t.id, held(t)).data, [picked, setPicked] = useState<number | null>(typed ?? null), { s, q, list, before, of } = useOpen(t, picked ?? opening(t, p)), away = useAway(t, of, list), phase = usePhase(), pane = usePane().width, edge = useEdge(), three = useBeside(), columns = pane < 600 ? 1 : three ? 3 : 2, width = Math.floor((pane - 2 * edge - 22 * (columns - 1)) / columns), rows = Array.from({ length: Math.ceil((list?.length ?? 0) / columns) }, (_, i) => list!.slice(i * columns, (i + 1) * columns)), few = phase === 'stands' ? undefined : FEW;
  return (
    <View style={{ paddingTop: 6 }}>
      <Head of={t} season={s} list={before ? undefined : list} onSeason={setPicked} all />
      {!list ? (q.error ? <FromDatabase of={q}>{() => null}</FromDatabase> : <Awaited wide={width} columns={columns} />) : (
        <Animated.View key={of.number} entering={coming()}><Before on={before}>
          {away && <Absent of={away} title={t} style={{ maxWidth: 460, marginBottom: 26 }} />}
          <View style={{ gap: 30 }}>{rows.slice(0, few).map((r) => <View key={r[0]!.number} style={{ flexDirection: 'row', gap: 22 }}>{r.map((e) => <Episode key={e.number} of={e} title={t} width={width} whole />)}</View>)}</View>
          <Follows of={t} />
        </Before></Animated.View>
      )}
    </View>
  );
}
