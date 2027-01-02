/* The episodes of a season in a row, after prototype/title/more.js. The heading is the menu of the seasons, the row begins where somebody goes on, and a season that isn't here is asked for exactly where it would stand. */
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { runs, usePerson, useReach } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { failed, useFollow, useFollowing, useTitleAsk } from '@/api/requests';
import { useMute } from '@/api/subs';
import { useSeason } from '@/api/titles';
import type { EpisodeView, SeasonView, TitleView } from '@/api/types';
import { Bar, Button, Flow, Frames, Knob, Menu, Press, toneOf, Wide } from '@/kit';
import { Blend } from '@/kit/Blend';
import { useBreath } from '@/kit/Bones';
import { Before } from '@/kit/Flow';
import { DROID } from '@/kit/Droid';
import { coming, leaving } from '@/kit/soft';
import { CORNER, gb, haptic, Icon, LIFT, many, say, T, useColours, useDark, useEdge, useLarge, veil } from '@/look';
import { absent, useGaps } from './actions';
import { boss, count, held, real } from './answer';
import { usePlay } from './cards';
import { FromDatabase } from './data';
import { useDots } from './dots';
import { H2, Section } from './heads';
import { CARD, Foot, Held, OnShot, useInk } from './OnShot';
import { markOf } from './season';
import { beginsAt, cardOf, footOf, holds, seasonHas, seasonTitle } from './tells';
import { useMark, useWindow } from './todo';
import { Under } from './Under';
import { fresh } from './watch';
import { seasons as named, span, when } from './words';

const GAP = CARD.gap, WIDE = CARD.wide, LARGE = CARD.large;
type Item = { key: string; e: EpisodeView } | { key: string; lacks: SeasonView };

export function Strip({ of: t, season, onSeason }: { of: TitleView; season: number; onSeason: (season: number) => void }) {
  const s = t.seasons.find((x) => x.number === season) ?? t.seasons[0], subs = useMute(t.id, true), p = usePlayTitle(t.id, held(t)).data, mark = useMark(t, p, true), window = useWindow(t.id), q = useSeason(t.id, s?.number ?? 1), [waited] = useState(!q.data), large = useLarge();
  if (!s) return null;
  const all = markOf(p, s.number), list = q.data, before = q.isPlaceholderData, begun = p ? !fresh(p) : null;
  const groups = [t.seasons.map((x) => ({ key: `s${x.number}`, label: seasonTitle(x.number), sub: seasonHas(x, subs.season(x.number)), on: x === s, onPress: () => { haptic.choose(); onSeason(x.number); } })), all ? [{ key: 'seen', label: all.label, icon: all.done ? 'checkcircle' as const : 'check' as const, onPress: () => mark.set(!all.done, s.number, null, all.said) }] : []];
  return (
    <Section>
      <View style={{ flexDirection: 'row', flexWrap: large ? 'wrap' : 'nowrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, marginHorizontal: 4 }}>
        {t.seasons.length > 1
          ? <Menu groups={groups} label={`${seasonTitle(s.number)}. Choose another season`} round={8}>{() => <View style={{ minHeight: DROID ? 48 : 44, flexDirection: 'row', alignItems: 'center', gap: 5 }}><H2 bare>{seasonTitle(s.number)}</H2><View style={{ marginTop: 3 }}><Icon name="down" size={18} tone="label2" bold={2.8} grows /></View></View>}</Menu>
          : <View style={{ minHeight: 44, justifyContent: 'center' }}><H2 bare>Episodes</H2></View>}
        <Press label="All episodes" round={8} onPress={() => window('episodes', { season: String(s.number) })}><View style={{ minHeight: DROID ? 48 : 44, justifyContent: 'center', paddingHorizontal: 2 }}><T tone="label2" style={{ fontSize: 16, fontWeight: '500' }}>All episodes</T></View></Press>
      </View>
      {/* Only when something of it isn't here. Otherwise the row says it */}
      {count(s, 'here') < s.marks.length && <T kind="small" tone="label2" style={{ marginTop: -2, marginHorizontal: 4, marginBottom: 10 }}>{holds(s)}</T>}
      {!list && q.error ? <FromDatabase of={q}>{() => null}</FromDatabase> : (
        <Flow>
          {list ? <Animated.View key={list[0]?.season ?? s.number} entering={waited || before ? coming() : undefined} exiting={leaving()}><Before on={before}><Cards of={t} season={t.seasons.find((x) => x.number === (list[0]?.season ?? s.number)) ?? s} list={list} at={beginsAt(list[0]?.season ?? s.number, list, p)} begun={begun} lack={subs.mute} /></Before></Animated.View>
            : <Animated.View exiting={leaving()}><Awaited /></Animated.View>}
        </Flow>
      )}
      <Flats of={t} />
    </Section>
  );
}

/** The row itself. It begins where somebody goes on, once, and after that it stays where it was put. */
function Cards({ of: t, season: s, list, at, begun, lack }: { of: TitleView; season: SeasonView; list: EpisodeView[]; at: number; /** Null: not known yet */ begun: boolean | null; lack: (season: number, episode: number) => string }) {
  const large = useLarge(), edge = useEdge(), width = large ? LARGE : WIDE, step = width + GAP, away = !count(s, 'here') && !count(s, 'missing'), next = away ? undefined : t.seasons.find((x) => x.number === s.number + 1 && s.number > 0 && !count(x, 'here') && !count(x, 'missing'));
  const items: Item[] = [...(away && s.number > 0 ? [{ key: `lacks ${s.number}`, lacks: s }] : []), ...list.map((e) => ({ key: `${e.season}-${e.number}`, e })), ...(next ? [{ key: `lacks ${next.number}`, lacks: next }] : [])];
  // Once movo knows where somebody is, the row goes there. It isn't moved again when they watch on, or mark something
  const [met, setMet] = useState(begun); if (met === null && begun !== null) setMet(begun);
  const key = `${s.number} ${!!(met ?? begun)}`, [first, setFirst] = useState({ key, at: away ? 0 : at });
  if (first.key !== key) setFirst({ key, at: away ? 0 : at });
  const from = first.key === key ? first.at : at;
  return (
    <FlatList
      key={first.key} horizontal data={items} keyExtractor={(x) => x.key} showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={step} style={{ marginHorizontal: -edge }} contentContainerStyle={{ paddingLeft: edge + 4, paddingRight: edge + 4 - GAP, paddingVertical: 4 }}
      // The one before it is there from the start too, because its edge can be seen
      initialScrollIndex={from > 1 ? from - 1 : undefined} contentOffset={from ? { x: from * step, y: 0 } : undefined} initialNumToRender={4} windowSize={5} getItemLayout={(_, i) => ({ length: step, offset: step * i, index: i })}
      /* The gap belongs to the card. As a gap of the list it would count twice for the cards that aren't drawn yet, and the row would jerk when they come */
      renderItem={({ item }) => <View style={{ marginRight: GAP }}>{'e' in item ? <Card of={item.e} title={t} width={width} lack={lack(item.e.season, item.e.number)} /> : <Lacks of={t} season={item.lacks} width={width} />}</View>}
    />
  );
}

/** On the dark of a picture. With large text the words stand on the page, and have its colours. */
const INKS = { need: '#ffb867', run: '#8fc4ff', fail: '#ff9d92' } as const;
/** Its number, its name, two lines about it, and how long it is or how much is left, on its own picture. All of it plays the episode, and three dots hold the rest. */
function Card({ of: e, title: t, width, lack }: { of: EpisodeView; title: TitleView; width: number; lack: string }) {
  const c = useColours(), ink = useInk(), me = usePerson(), play = usePlay(), p = usePlayTitle(t.id, held(t)).data, ask = useTitleAsk(t.id, true).data, gaps = useGaps(ask), far = useReach() === 'gone', [broken, setBroken] = useState(false), x = cardOf(e, t, p, lack), { menu, tick } = useDots(t, e, x), foot = footOf(x), admin = runs(me), pictured = !!e.picture && !broken, back = !x.can ? 0.42 : foot.icon === 'check' ? 0.28 : 0;
  const tint = foot.ink ? (ink.large ? toneOf(c, foot.ink) : INKS[foot.ink]) : ink.one, one = { season: e.season, episode: e.number };
  return (
    <OnShot
      width={width} high={CARD.high} aloud={x.aloud} over={`Episode ${e.number}`} name={e.name} text={x.text} onPress={x.can ? () => play(t.id, one) : undefined} onLongPress={tick} atOnce hold={x.watched ? 'Not watched' : 'Mark as watched'}
      under={<>
        {pictured ? (ink.large ? <><Wide id={t.id} {...one} onMissing={() => setBroken(true)} style={StyleSheet.absoluteFill} />{back > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: veil('#0a0b0e', back) }]} />}</> : <Under id={t.id} {...one} width={width} quiet={back} onMissing={() => setBroken(true)} />) : <Bare />}
        {x.fresh && <View style={{ position: 'absolute', left: 11, top: 11, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: '#fff' }}><T kind="tinyStrong" maxFontSizeMultiplier={1.6} style={{ fontSize: 12, lineHeight: 18, color: '#111316' }}>New</T></View>}
      </>}
      foot={<>
        {foot.icon && <Icon name={foot.icon} size={foot.icon === 'play' ? 13 : 16} color={tint} solid={foot.icon === 'play'} bold={foot.icon === 'check' ? 3 : 2.4} grows />}
        {foot.bar > 0 && <View style={{ width: 58 }}><Bar at={foot.bar} high={4} over={!ink.large} /></View>}
        <Foot color={tint}>{foot.text}{foot.more !== '' && <T kind="small" style={{ fontSize: 14, lineHeight: 18, color: ink.two }}>{`${foot.text ? ', ' : ''}${foot.more}`}</T>}</Foot>
      </>}
      end={x.can ? menu.length > 0 && <Menu groups={menu} label={`More about episode ${e.number}`} round={14} style={{ marginVertical: DROID ? -4 : -2, marginRight: -12 }}>{(on) => <View style={{ width: 48, height: DROID ? 48 : 44, alignItems: 'center', justifyContent: 'center' }}>{on && <Held colour={ink.large ? c.fill : 'rgba(255,255,255,.16)'} />}<Icon name="more" size={21} color={ink.large ? c.label2 : '#ffffff'} /></View>}</Menu>
        : x.gap && ask?.mayAsk && !t.request && (
          <Press label={`${admin ? 'Look for' : 'Ask for'} episode ${e.number}`} state={{ busy: gaps.busy }} disabled={far || gaps.busy} round={17} slop={{ top: 7, bottom: 7, left: 6, right: 6 }} onPress={() => gaps.get([{ season: e.season, number: e.number }])} style={{ marginRight: -4, marginBottom: 4 }}>
            {({ pressed }) => <View style={{ minHeight: 34, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 17, opacity: far || gaps.busy ? 0.5 : 1, backgroundColor: ink.large ? (pressed ? c.fill2 : c.fill) : pressed ? 'rgba(255,255,255,.34)' : 'rgba(255,255,255,.22)' }}><T kind="small" style={{ fontSize: 14, lineHeight: 18, fontWeight: '600', color: ink.one }}>{admin ? 'Look for it' : 'Ask for it'}</T></View>}
          </Press>
        )}
    />
  );
}
/** An episode without a picture. */
const Bare = () => <Blend colors={['#2a2e36', '#17191e']} style={StyleSheet.absoluteFill} />;

/** A season that isn't here, exactly where it would stand. */
function Lacks({ of: t, season: s, width }: { of: TitleView; season: SeasonView; width: number }) {
  const c = useColours(), dark = useDark(), router = useRouter(), me = usePerson(), admin = runs(me), viewer = me.role === 'viewer', far = useReach() === 'gone', ask = useTitleAsk(t.id, true).data, r = t.request, on = !!r && (r.seasons.includes(s.number) || count(s, 'onTheWay') > 0 || (!r.seasons.length && !r.episodes.length)), soon = count(s, 'soon') === s.marks.length, no = ask ? absent(ask) : [], n = `Season ${s.number}`;
  const year = s.airs?.slice(0, 4), about = `${many(s.marks.length || s.episodes, 'episode')}${year ? `, ${year}` : ''}.`, /* What movo looked up is for all that isn't here. It is only true for this one when nothing else is missing */ size = no.length === 1 && no[0] === s.number && ask?.forecast?.offer ? ask.forecast.size : 0, open = on && (admin || ask?.mine), may = !on && !viewer && ask?.mayAsk && no.includes(s.number);
  return (
    <View style={{ width, flexGrow: 1, alignItems: 'flex-start', padding: 18, borderRadius: CORNER.card(22), backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>
      <T kind="head" style={{ fontSize: 19, lineHeight: 24, letterSpacing: -0.38 }}>{on ? `${n} ${r!.state === 'asked' ? 'is asked for' : 'is on its way'}` : soon ? `${n} isn't out yet` : `${n} isn't here`}</T>
      <T kind="small" tone="label2" style={{ marginTop: 5, marginBottom: 14 }}>{`${about}${on ? ` ${say(r!).text}.` : viewer ? ` ${boss(t)} can get it.` : size ? ` It would take ${gb(size)}.` : ''}`}</T>
      {on && <View style={{ marginBottom: 14 }}><Frames of={r!} /></View>}
      <View style={{ flexGrow: 1, justifyContent: 'flex-end' }}>
        {open ? <Button height={48} onPress={() => router.push({ pathname: '/request/[id]', params: { id: r!.id } })}>{admin ? 'Open the request' : "See how it's going"}</Button>
          : may ? <Button main height={48} icon={admin ? 'download' : 'plus'} disabled={far} onPress={() => router.push({ pathname: '/sheet/ask', params: { id: t.id, seasons: String(s.number) } })}>{`${admin ? 'Get' : 'Ask for'} season ${s.number}`}</Button> : null}
      </View>
    </View>
  );
}

/** What belongs to all seasons: episodes that are missing, and new ones of a series that goes on. */
function Flats({ of: t }: { of: TitleView }) {
  const admin = runs(usePerson()), far = useReach() === 'gone', ask = useTitleAsk(t.id, true).data, gaps = useGaps(ask), f = useFollow(t.id), change = useFollowing(t.id), gone = real(t).flatMap((s) => s.marks.flatMap((m, i) => (m === 'missing' ? [{ season: s.number, number: i + 1 }] : []))), follows = !!f?.running && !!ask?.seasons.some((s) => s.here > 0);
  // The numbers movo itself names, where it knows them: a season may leave one out
  const known = ask?.seasons.filter((s) => s.number > 0 && s.here > 0).flatMap((s) => s.missing.map((number) => ({ season: s.number, number }))) ?? [], all = known.length === gone.length ? known : gone, of = [...new Set(all.map((e) => e.season))], n = all.length, rows: ReactNode[] = [];
  if (n && !t.request && held(t)) rows.push(<Flat key="gone" tone="need" title={`${many(n, 'episode')} ${n > 1 ? 'are' : 'is'} missing`} sub={failed(gaps.error) ?? (of.length === 1 ? `Episode${n > 1 ? 's' : ''} ${span(all.map((e) => e.number))} of season ${of[0]}` : `In ${named(of)}`)} end={ask?.mayAsk && <Button height={DROID ? 48 : 44} busy={gaps.busy} disabled={far} onPress={() => gaps.get(all)}>{`${admin ? 'Look for' : 'Ask for'} ${n === 1 ? 'it' : n === 2 ? 'both' : `all ${n}`}`}</Button>} />);
  if (follows && f.mayGet) rows.push(<Flat key="get" title="Get new episodes automatically" sub="As soon as each one is out in good quality" on={f.get} onChange={(get) => change.mutate({ get })} />);
  if (follows) rows.push(<Flat key="tell" title="Tell me when a new one is here" sub={f.next ? `Next: episode ${f.next.number}${f.nextAirs ? `, ${when(f.nextAirs)}` : ''}` : 'More is announced, without a date yet'} on={f.tell} onChange={(tell) => change.mutate({ tell })} />);
  const wrong = change.error && failed(change.error);
  if (!rows.length) return null;
  return <Flow comes style={{ marginTop: 14, marginHorizontal: 4 }}>{rows.map((x, i) => <Line key={i} first={!i}>{x}</Line>)}{wrong && <T kind="small" tone="fail" accessibilityLiveRegion="polite">{wrong}</T>}</Flow>;
}
function Line({ first, children }: { first: boolean; children: ReactNode }) { const c = useColours(); return <View style={first ? undefined : { borderTopWidth: 1, borderTopColor: c.sep }}>{children}</View>; }
function Flat({ title, sub, tone, end, on, onChange }: { title: string; sub: string; tone?: 'need'; end?: ReactNode; on?: boolean; onChange?: (on: boolean) => void }) {
  const large = useLarge(), inside = (
    <View style={{ minHeight: 60, flexDirection: large && end ? 'column' : 'row', alignItems: large && end ? 'flex-start' : 'center', gap: large && end ? 8 : 14, paddingVertical: 9 }}>
      <View style={large && end ? undefined : { flex: 1, minWidth: 0 }}><T tone={tone ?? 'label'} style={{ fontSize: 16, lineHeight: 21, fontWeight: '600' }}>{title}</T><T kind="small" tone="label2" style={{ fontSize: 14, lineHeight: 18 }}>{sub}</T></View>
      {onChange ? <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Knob on={!!on} /></View> : end}
    </View>
  );
  return onChange ? <Press role="switch" label={title} hint={sub} state={{ checked: on }} sink={1} round={10} onPress={() => { haptic.choose(); onChange(!on); }}>{inside}</Press> : inside;
}

/** The places of the episodes while they are on their way. */
function Awaited() {
  const c = useColours(), breath = useBreath(), large = useLarge(), edge = useEdge(), width = large ? LARGE : WIDE;
  return (
    <Animated.View entering={coming(220, 180)} accessible accessibilityRole="progressbar" accessibilityLabel="Loading the episodes" style={{ marginHorizontal: -edge, overflow: 'hidden' }}><Animated.View style={[{ flexDirection: 'row', gap: GAP, paddingHorizontal: edge + 4, paddingVertical: 4 }, breath]}>
      {[1, 2].map((n) => <View key={n} style={{ width, height: CARD.high, borderRadius: CARD.round, backgroundColor: c.fill }} />)}
    </Animated.View></Animated.View>
  );
}
