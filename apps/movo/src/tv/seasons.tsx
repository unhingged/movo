/* The episodes of a series in one row, and over it the names of its seasons. The sizes are an Apple TV's own. */
import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, TVFocusGuideView, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { problem, runs, usePerson } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { failed, useTitleAsk } from '@/api/requests';
import { useMute } from '@/api/subs';
import { prepareSeason, useSeason } from '@/api/titles';
import type { EpisodeMark, EpisodeView, SeasonView, TitleView } from '@/api/types';
import { Wide } from '@/kit';
import { say, useCalm } from '@/look';
import { useGaps } from '@/phone/find/actions';
import { held } from '@/phone/find/answer';
import { isAway, markOf, seasonIs, seasonSays, tagOf, useAway, type Away } from '@/phone/find/season';
import { signOf, type SmallSign } from '@/phone/find/signs';
import { SmallSigns } from '@/phone/find/SmallSigns';
import { cardOf, seasonTitle } from '@/phone/find/tells';
import { fresh, seen } from '@/phone/find/watch';
import { date } from '@/phone/find/words';
import { watch } from './go';
import { openSeason } from './menus';
import { B } from './stage/B';
import { Far } from './stage/Cover';
import { SNAP } from './stage/curves';
import { LINE as STAYS } from './stage/focus';
import { Five } from './stage/Five';
import { frame } from './stage/keep';
import { Group, Pill, Row } from './stage/lists';
import { lay, type Laid } from './stage/laid';
import { LongRow, Slot, type Runs } from './stage/Runs';
import { Note } from './stage/Note';
import { Plate, Plates } from './stage/Plate';
import { FADES } from './stage/move';
import { C, pt, ROUND, SIDE, WIDE as SCREEN } from './stage/pt';
import { OnDark, Quiet, Said, Slab, Turns } from './stage/Quiet';
import { Block, Rises } from './stage/Room';
import { Shade } from './stage/Shade';
import { openSheet, Sheet } from './stage/Sheet';
import { Names } from './stage/Shelf';
import { SMALL } from './stage/signs';
import { ROW } from './stage/sizes';
import { Sign } from './stage/Sign';
import { Lower, PALE, Spot, THIN, Upward } from './stage/Spot';
import { useWithin } from './stage/Step';
import { Undone, useUndo } from './stage/Undone';
import { Title, useStrong, W } from './stage/W';
import { Way } from './stage/Way';
import { openText, type Place } from './top';
import { useMark } from './todo';
import { aloud, answered, dayOf, holdSays, longOf } from './facts';
import { openAsk, openRequest } from './ways';

const SOFT = '#cfd2d8', LEAD = 300;
/** A picture, what is between two, how far its words stand in from its edge, how high the line of names is, and from there to the pictures. In points of the drawing. */
const WIDTH = 205, HIGH = 115.5, GAP = 20, INTO = 9, LINE = 33, APART = 15;
/** How long it is, in its picture. */
const FAINT = 'rgba(255,255,255,.7)';
/** White that isn't said first: as much of it as this page's picture needs. */
const usePaler = () => `rgba(255,255,255,${useStrong()(useContext(Names))})`;
/** Somebody stops on a season for so long, and the row runs there. A little before that its episodes are asked for. The ones beside the open one get ready when nothing moves any more. */
const DROID = Platform.OS === 'android', RESTS = DROID ? 350 : 280, NEARS = 80, AHEAD = 600, /** The line cuts off what stands over it, and an Android TV draws a ring around the chosen name */ RING = DROID ? 8 : 4;
/** The place of an episode's words is always the same height, and larger letters make it higher. ends: so far under the picture the row ends for what comes after it. */
function useTall() { const by = Math.max(1, Math.min(1.3, useWindowDimensions().fontScale)), more = 121 * (by - 1); return { by, words: 138 + more, ends: 124.5 + more }; }

/** begin: what somebody gets to who comes down from the buttons: the next episode, or the button of a season that isn't here. All seasons are one long row. The name over it is that of the season one is in, and stopping on a name lets the row run to where that season begins. */
export function Seasons({ of: t, season, onSeason, begin, lower = true }: { of: TitleView; season: number; onSeason: (n: number) => void; begin: (v: Place) => void; /** Only for an Android TV, which judges by where things lie: the focus is down here, and not at the buttons any more. Until then nobody gets to the seasons, because the way down is the next episode */ lower?: boolean }) {
  const up = useContext(Upward), s = t.seasons.find((x) => x.number === season) ?? t.seasons[0]!, n = s.number, more = t.seasons.length > 1, lack = useMute(t.id, true).season(n), here = held(t), play = usePlayTitle(t.id, here), p = play.data, eps = useSeason(t.id, n), tall = useTall(), paler = usePaler();
  // The one before is still in the answer while another season is on its way. It isn't shown under a name that isn't its own
  const list = eps.isPlaceholderData || (here && !answered(play)) ? undefined : eps.data;
  const parts = t.seasons.map((x) => ({ of: x.number, count: x.marks.length, card: isAway(t, x) })), laid = useMemo(() => lay(parts, { wide: WIDTH, card: LEAD, gap: GAP }), [parts.map((x) => `${x.of} ${x.count} ${x.card}`).join()]);
  const [pick, setPick] = useState<Place>(null), [first, setFirst] = useState<Place>(null), inside = useWithin((on) => { if (!on) stands(); }), runs = useRef<Runs>(null), views = useRef(new Map<string, Place>()).current;
  /** Where a season begins for this person: with what comes next for them, and otherwise at its start */
  const startOf = (k: number) => { const i = laid.begins.get(k) ?? 0, next = p?.next && !fresh(p) && p.next.season === k ? p.next.episode : 1; return laid.all[i]?.n === 0 ? i : Math.min(laid.all.length - 1, i + Math.min(Math.max(1, next), t.seasons.find((x) => x.number === k)?.marks.length ?? 1) - 1); };
  const start = startOf(n), now = useRef({ open: n, laid, /** Down from the names leads to this one: where somebody was last, or where the season begins */ at: laid.all[start]?.key ?? '', /** Somebody has been in the row, or went to another season */ moved: false, begin, onSeason }).current;
  now.open = n; now.laid = laid; now.begin = begin; now.onSeason = onSeason;
  /** A card without a button can't be chosen, and then it is the first episode behind it */
  const ways = () => { const i = now.laid.all.findIndex((x) => x.key === now.at); return now.laid.all.slice(i, i + (now.laid.all[i]?.n === 0 ? 2 : 1)).map((x) => x.key); };
  const stands = () => { const v = ways().map((k) => views.get(k)).find(Boolean) ?? null; setFirst(v); now.begin(v); };
  const hold = useCallback((key: string, v: Place) => { if (v) views.set(key, v); else views.delete(key); if (ways().includes(key)) stands(); }, []);
  /** The focus is on this one: the name over it is that of its season */
  const on = useCallback((i: number) => { const x = now.laid.all[i]!; now.at = x.key; now.moved = true; if (x.of !== now.open) { now.open = x.of; now.onSeason(x.of); } }, []);
  const next = (k: number) => { const i = startOf(k); now.moved = true; now.at = laid.all[i]?.key ?? ''; if (k !== n) onSeason(k); stands(); runs.current?.run(i); };
  // What comes next is known a moment after the page, or is another one after watching. As long as nobody has touched the row, it begins there
  useLayoutEffect(() => { if (now.moved) return; now.at = laid.all[start]?.key ?? ''; runs.current?.stand(start); stands(); }, [n, start]);
  // Nothing moves any more: the seasons beside this one are asked for, before somebody gets to them
  useEffect(() => { if (!list) return; const i = t.seasons.indexOf(s), wait = setTimeout(() => [t.seasons[i + 1], t.seasons[i - 1]].forEach((x) => x && prepareSeason(t.id, x.number)), AHEAD); return () => clearTimeout(wait); }, [n, !list]);
  const says = list ? <Turns of={`${n}`}><Line of={t} season={s} lack={lack} eps={list} /></Turns> : eps.error && !eps.data ? null : <Quiet key="quiet"><Said wide={190} high={21} /></Quiet>;
  return (
    <Block pictures={{ above: LINE + APART, high: HIGH }} style={{ marginHorizontal: -SIDE, marginBottom: pt(ROW.after) }}>
      <Rises style={{ height: pt(LINE), marginBottom: pt(APART) }}>
        {more ? <SeasonLine of={t} open={n} onSeason={next} hand={setPick} lower={lower}>{says}</SeasonLine>
          : <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(14), marginHorizontal: SIDE, height: pt(19), marginTop: pt(LINE + APART - 16 - 9.5 - (DROID ? 4 : 0)) }}><W size={15.5} high={19} weight="600" accessibilityRole="header" style={{ color: paler }}>Episodes</W>{says}</View>}
      </Rises>
      <View collapsable={false} {...{ onFocus: inside.onFocus, onBlur: inside.onBlur }} style={{ height: pt(HIGH + tall.ends) }}>
        <Upward value={more ? null : up}><View style={{ marginTop: pt(-16) }}>
          <LongRow of={laid} begins={start} high={HIGH + tall.words} label="Episodes" few={!DROID} runs={runs} draw={(k, near) => { const x = t.seasons.find((y) => y.number === k); return x && <Stretch key={k} of={t} season={x} laid={laid} near={near} hold={hold} on={on} />; }} />
        </View></Upward>
        {/* Up from an episode is its season, wherever one was in the row. Down from there is the episode one was on, or what comes next in this season */}
        <Way to={inside.on ? pick : first} style={{ position: 'absolute', left: 0, right: 0, top: pt(-9), height: pt(4) }} />
      </View>
    </Block>
  );
}
interface InRow { hold: (key: string, v: Place) => void; on: (i: number) => void }
/** What is near of one season. near: the first and the last of it, and of a second stretch too while the row runs far. It asks for its episodes as soon as the first of them is near, and until they are there each of them is a place in which one can already be. */
const Stretch = memo(function Stretch({ of: t, season: s, laid, near, hold, on }: { of: TitleView; season: SeasonView; laid: Laid; near: number[] } & InRow) {
  const here = held(t), play = usePlayTitle(t.id, here), eps = useSeason(t.id, s.number), list = eps.isPlaceholderData || (here && !answered(play)) ? undefined : eps.data, card = useAway(t, s, list), age = useMemo(() => { const x = signOf(t.age); return x ? [x] : []; }, [t]), wrong = eps.error && !eps.data ? `${failed(eps.error) ?? 'The episodes could not be loaded.'} Press OK to try again.` : '', again = useCallback(() => void eps.refetch(), [eps.refetch]), all: ReactNode[] = [];
  for (let k = 0; k < near.length; k += 2) for (let i = near[k]!; i <= near[k + 1]!; i++) {
    const x = laid.all[i]!;
    all.push(<Slot key={x.key} i={i} onFocus={() => on(i)}>{x.n ? <Shot id={x.key} n={x.n} season={s.number} mark={s.marks[x.n - 1]!} of={list && (list[x.n - 1]?.number === x.n ? list[x.n - 1] : list.find((e) => e.number === x.n))} title={t} age={age} wrong={wrong} again={again} hold={hold} /> : <Absent id={x.key} of={card} season={s} title={t} hold={hold} />}</Slot>);
  }
  return <>{all}</>;
}, (a, b) => a.of === b.of && a.season === b.season && a.laid === b.laid && a.near.length === b.near.length && a.near.every((x, i) => x === b.near[i]));

/** On an Android TV it can keep the focus out of everything in it. Of a line that scrolls it has to: when nothing in that can have the focus, the line itself gets it. */
const Closes = DROID ? TVFocusGuideView : View;
/** The names of the seasons in one line. Stopping on one is enough, and its episodes are there. Many of them run to the side. hand: the one that is open. children: how the open one stands, right of them, and under that what holding OK does. */
function SeasonLine({ of: t, open, onSeason, hand, lower, children }: { of: TitleView; open: number; onSeason: (n: number) => void; hand: (v: Place) => void; lower: boolean; children: ReactNode }) {
  const subs = useMute(t.id, true), calm = useCalm(), paler = usePaler(), p = usePlayTitle(t.id, held(t)).data, waits = useRef<ReturnType<typeof setTimeout>[]>([]), stop = () => waits.current.forEach(clearTimeout), at = useRef(new Map<number, Place>()), [on, setOn] = useState<number | null>(null), all = markOf(p, open), tells = !!all && on === open;
  const run = useAnimatedRef<Animated.ScrollView>(), gone = useSharedValue(0), wide = useSharedValue(pt(SCREEN)), scroll = useAnimatedScrollHandler((e) => { gone.value = e.contentOffset.x; }), room = useRef(0), begun = useRef(false), stand = useRef(new Map<number, [x: number, w: number]>()).current;
  useEffect(() => stop, []);
  const rests = (n: number) => { stop(); setOn(n); if (n !== open) waits.current = [setTimeout(() => prepareSeason(t.id, n), NEARS), setTimeout(() => onSeason(n), RESTS)]; };
  // A late season is far at the right. The line begins there, before anybody sees it
  const begins = (x: number, w: number) => { if (begun.current || !room.current) return; begun.current = true; if (x + w > room.current - pt(60)) run.current?.scrollTo({ x: x - room.current / 2 + w / 2, animated: false }); };
  // Another season is open because somebody got there in the row below: its name comes into the line
  useEffect(() => { const p = stand.get(open); if (on !== null || !begun.current || !p) return; const [x, w] = p, left = gone.value; if (x < left + pt(10) || x + w > left + room.current - pt(60)) run.current?.scrollTo({ x: Math.max(0, x - room.current / 2 + w / 2), animated: !calm }); }, [open]);
  return (
    <Closes {...STAYS} {...(DROID ? { focusable: lower } : {})} style={{ flexDirection: 'row' }}>
      <Animated.ScrollView ref={run} horizontal showsHorizontalScrollIndicator={false} onScroll={scroll} scrollEventThrottle={16} onLayout={(e) => { room.current = e.nativeEvent.layout.width; wide.value = e.nativeEvent.layout.width; }} style={{ flexGrow: 0, flexShrink: 1, marginVertical: pt(-RING) }} contentContainerStyle={{ paddingVertical: pt(RING), paddingLeft: SIDE, paddingRight: pt(4), gap: pt(4) }}>
        {t.seasons.map((s) => {
          const is = seasonIs(t, s, subs.season(s.number));
          return <Whole key={s.number} gone={gone} wide={wide} onPlace={(x, w) => { stand.set(s.number, [x, w]); if (s.number === open) begins(x, w); }}><SeasonName name={seasonTitle(s.number)} is={is} open={s.number === open} ref={s.number === open ? hand : undefined} own={(v) => at.current.set(s.number, v)} onFocus={() => rests(s.number)} onBlur={() => { stop(); setOn((was) => (was === s.number ? null : was)); }} onPress={() => { stop(); if (s.number !== open) onSeason(s.number); }} onHold={markOf(p, s.number) ? () => { stop(); openSeason(() => at.current.get(s.number), t, s); } : undefined} /></Whole>;
        })}
      </Animated.ScrollView>
      <View style={{ height: pt(LINE), flexShrink: 0, marginLeft: pt(10), marginRight: SIDE, justifyContent: 'center' }}>
        <Animated.View style={{ transform: [{ translateY: all && !tells ? pt(8) : 0 }], ...(calm ? {} : { transitionProperty: 'transform', transitionDuration: 240, transitionTimingFunction: SNAP }) }}>{children}</Animated.View>
        {all && <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: tells ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 240, transitionTimingFunction: 'ease' }}><W size={11.5} high={16} weight="500" numberOfLines={1} style={{ color: paler }}>{holdSays(all)}</W></Animated.View>}
      </View>
    </Closes>
  );
}
/** One name of the line. Where the line ends in the middle of one, that one fades before it is cut off. It never quite goes: what can't be seen at all, the focus never finds. */
function Whole({ gone, wide, onPlace, children }: { gone: SharedValue<number>; wide: SharedValue<number>; onPlace: (x: number, w: number) => void; children: ReactNode }) {
  const x = useSharedValue(0), w = useSharedValue(0), seen = useAnimatedStyle(() => ({ opacity: w.value ? Math.max(0.02, Math.min(1, ((wide.value - x.value + gone.value) / w.value - 0.6) / 0.4)) : 1 }));
  return <Animated.View style={seen} onLayout={(e) => { const at = e.nativeEvent.layout; x.value = at.x; w.value = at.width; onPlace(at.x, at.width); }}>{children}</Animated.View>;
}
function SeasonName({ name, is, open, own, ref, ...does }: { name: string; is: string; open: boolean; own: (v: Place) => void; ref?: (v: Place) => void; onFocus: () => void; onBlur: () => void; onPress: () => void; onHold?: () => void }) {
  const calm = useCalm(), paler = usePaler(), share = useContext(Plates), hand = useCallback((v: Place) => { own(v); ref?.(v); }, [ref]), fades = (seen: boolean, quick: boolean) => ({ opacity: seen ? 1 : 0, transitionProperty: 'opacity', transitionDuration: quick ? 60 : 300, transitionTimingFunction: 'ease-out' }) as const;
  return (
    <Spot ref={hand} look="own" role="tab" round={pt(LINE / 2)} label={[name, is].filter(Boolean).join(', ')} state={{ selected: open }} hold="Mark all of it as watched, or take that back" {...does} inner={{ height: pt(LINE), justifyContent: 'center', paddingHorizontal: pt(15) }}>
      {(on) => <>
        <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: pt(LINE / 2), backgroundColor: `rgba(255,255,255,${0.34 * share})` }, fades(open, open)]} />
        <Animated.View style={[{ position: 'absolute', left: pt(-2), right: pt(-2), top: pt(-2), bottom: pt(-2), borderRadius: pt(LINE / 2 + 2), backgroundColor: PALE, boxShadow: THIN }, fades(on, on)]} />
        <Animated.View style={{ transform: [{ scale: on && !calm ? 1.045 : 1 }], transitionProperty: 'transform', transitionDuration: on ? 100 : 300, transitionTimingFunction: 'ease-out' }}><W size={14.5} high={19} weight="600" numberOfLines={1} style={{ color: on ? '#000' : open ? '#fff' : paler }}>{name}</W></Animated.View>
      </>}
    </Spot>
  );
}
const Line = ({ of: t, season: s, lack, eps }: { of: TitleView; season: SeasonView; lack: string; eps: EpisodeView[] }) => <W size={12.5} high={16} weight="500" numberOfLines={1} style={{ color: s.marks.includes('missing') ? C.need : SOFT }}>{seasonSays(t, s, lack, eps)}</W>;
/** The place of its words. */
const Lines = () => <OnDark value={GREY}><Said wide={56} high={15} /><Said wide={130} high={16} /><Said wide={180} high={15} /><Said wide={170} high={15} /><Said wide={110} high={15} /></OnDark>;
/** The places of the episodes, before movo has said which ones there are. */
const Places = () => <OnDark value="rgba(255,255,255,.12)"><View style={{ marginLeft: SIDE, flexDirection: 'row', gap: pt(GAP) }}>{[0, 1, 2, 3, 4].map((n) => <View key={n}><Slab wide={WIDTH} high={HIGH} round={ROUND.wide} /><View style={{ marginLeft: pt(INTO), marginTop: pt(8) }}><Lines /></View></View>)}</View></OnDark>;
/** The same for all of this part, before movo has said what the seasons are. */
export const QuietSeasons = () => { const tall = useTall(); return <OnDark value="rgba(255,255,255,.12)"><View style={{ marginHorizontal: -SIDE, height: pt(LINE + APART + HIGH + tall.ends) }}><View style={{ flexDirection: 'row', gap: pt(4), marginLeft: SIDE, marginBottom: pt(APART) }}><Slab wide={75} high={LINE} round={LINE / 2} /><Slab wide={77} high={LINE} round={LINE / 2} /></View><Places /></View></OnDark>; };

// ---------- A season that isn't here: a card where its episodes would be, and there one asks for it ----------

function Absent({ id, of: x, season: s, title: t, hold }: { id: string; of: Away | null; season: SeasonView; title: TitleView; hold: InRow['hold'] }) {
  const begin = useCallback((v: Place) => hold(id, v), [id]);
  return (
    <View style={{ width: pt(LEAD), minHeight: pt(HIGH), paddingTop: pt(14), paddingHorizontal: pt(18), paddingBottom: pt(16), borderRadius: pt(16), backgroundColor: 'rgba(255,255,255,.11)', alignItems: 'flex-start', justifyContent: 'space-between' }}>
      {/* A season can be announced before anybody knows its episodes */}
      <View accessible><W size={14.5} high={19} weight="700">{x?.head ?? seasonTitle(s.number)}</W><W size={11.5} high={15} weight="500" style={{ marginTop: pt(2), marginBottom: pt(11), color: SOFT }}>{x?.text ?? 'Nothing more is known yet. The movie database fills up when the day comes closer.'}</W></View>
      {x?.steps && t.request && <View style={{ marginLeft: pt(-2), marginBottom: pt(x.act ? 11 : 0) }}><Five of={t.request} /></View>}
      {x?.act && <B ref={begin} look="act" icon={x.act.icon} ground="rgba(255,255,255,.2)" onPress={() => { const to = x.act!.to; if ('ask' in to) openAsk(t.id, to.ask); else openRequest(to.request); }}>{x.act.label}</B>}
    </View>
  );
}

// ---------- One episode ----------

const GREY = 'rgba(255,255,255,.12)';
/** One light for the picture and the words of an episode that comes later. It is a value and no `entering`: on an Android TV some of those never ended when a whole season came at once, and then the episode stayed empty. */
function useCame(is: boolean) {
  const seen = useSharedValue(is ? 1 : 0.02);
  useEffect(() => { if (is && seen.value < 1) seen.value = withTiming(1, { duration: 240, reduceMotion: FADES }); }, [is]);
  return useAnimatedStyle(() => ({ opacity: seen.value }));
}
/** Two things to choose. On its picture OK plays it, and holding OK shows what else there is. On its words, right below, OK shows that too. What isn't here says so, and OK shows what can be done.
 * of: what movo says about it. Before that it is a place in its shape, and one can be in it already. wrong: why nothing comes. age: that of the series, because nobody says one for an episode. */
const Shot = memo(function Shot({ id, n, season, mark, of, title: t, age, wrong, again, hold }: { id: string; n: number; season: number; mark: EpisodeMark; of: EpisodeView | undefined; title: TitleView; age: SmallSign[]; wrong: string; again: () => void; hold: InRow['hold'] }) {
  const [broken, setBroken] = useState(false), [on, setOn] = useState<'picture' | 'words' | null>(null), came = useCame(!!of), calm = useCalm(), paler = usePaler(), tall = useTall(), e = of ?? { season, number: n, name: '', airs: null, minutes: null, picture: false, mark }, p = usePlayTitle(t.id, held(t)).data, x = cardOf(e, t, p, useMute(t.id, true).mute(season, n)), img = e.picture && !broken, weak = e.mark === 'none' || e.mark === 'missing' ? 0.55 : e.mark === 'soon' ? 0.75 : 1;
  const mine = (what: string) => `${what} of ${id}`, shot = useUndo(mine('picture'), `Episode ${n} is as it was`), told = useUndo(mine('words'), `Episode ${n} is as it was`), took = x.watched ? 'Watched' : 'Not watched';
  const play = () => watch(t.id, { season, episode: n }), more = (what: 'picture' | 'words') => (of ? () => openEpisode(t, of, mine(what)) : wrong ? again : () => {}), tag = tagOf(e, t, x), long = longOf(e, x), day = dayOf(e, x, date), quiet = on === 'words' ? 'rgba(255,255,255,.88)' : paler, hand = useCallback((v: Place) => hold(id, v), [id]);
  const here = (what: 'picture' | 'words') => ({ onFocus: () => setOn(what), onBlur: () => setOn((was) => (was === what ? null : was)) });
  return (
    <View collapsable={false}>
      <Spot ref={hand} look="scene" round={pt(ROUND.wide)} label={of ? `${x.aloud}${shot.on ? '. Undo' : ''}` : `Episode ${n}${wrong ? `. ${wrong}` : ''}`} state={{ busy: !of && !wrong }} onPress={shot.on ? shot.takes : x.can ? play : more('picture')} onPlay={x.can ? play : undefined} onHold={of && x.can && !shot.on ? more('picture') : undefined} hold="More about it" {...here('picture')}
        above={(lit) => of && <>
          {/* It is there from the start: an Apple TV doesn't draw what comes into a picture while that is lifted */}
          {x.can && <Lower on={lit} by={0} quick style={{ position: 'absolute', right: pt(8), top: pt(8), opacity: x.watched && !shot.on ? 1 : 0 }}><View style={{ width: pt(24), height: pt(24), borderRadius: pt(12), alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}><Sign name="check" size={14} color="#111316" bold={3} /></View></Lower>}
          {tag && <Lower on={lit} by={0} quick style={{ position: 'absolute', left: pt(8), top: pt(8), opacity: shot.on ? 0 : 1 }}><Pill tone={tag.tone} icon={tag.icon as never} over>{tag.text}</Pill></Lower>}
        </>}>
        {(lit) => (
          <View style={{ width: pt(WIDTH), height: pt(HIGH), borderRadius: pt(ROUND.wide), overflow: 'hidden', backgroundColor: GREY }}>
            {of && <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: C.fill }, came]}>
              {img ? <View style={[StyleSheet.absoluteFill, { opacity: lit ? 1 : weak }]}><Wide id={t.id} season={season} episode={n} onMissing={() => setBroken(true)} style={StyleSheet.absoluteFill} /></View> : <Title size={26} high={30} style={{ color: C.label2 }}>{String(n)}</Title>}
              {long !== '' && <Shade colour="#000000" stops={[[0, 0], [0.2, 0.45], [0.55, 1]]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%' }} />}
              {long !== '' && <View style={{ position: 'absolute', left: pt(INTO), bottom: pt(5), minHeight: pt(15), flexDirection: 'row', alignItems: 'center', gap: pt(4.5) }}>{x.can && <Sign name="play" solid size={8} color={on ? '#fff' : FAINT} />}<W size={10.5} high={15} weight="500" num numberOfLines={1} style={{ color: on ? '#fff' : FAINT }}>{long}</W></View>}
              {x.can && x.at > 0 && <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}><Far at={x.at} /></View>}
            </Animated.View>}
            <Undone on={shot.on} round={pt(ROUND.wide)}>{took}</Undone>
          </View>
        )}
      </Spot>
      {/* The words make room for the picture that grows, and grow a little with it. When they are chosen themselves they come closer again and grow more */}
      <Animated.View style={{ transform: [{ translateY: calm ? 0 : pt(on === 'picture' ? 15 : on === 'words' ? 10 : 0) }, { scale: calm ? 1 : on === 'picture' ? 1.048 : on === 'words' ? 1.085 : 1 }], ...(calm ? {} : { transitionProperty: 'transform', transitionDuration: 240, transitionTimingFunction: SNAP }) }}>
        <Upward value={null}><Spot look="own" round={pt(ROUND.wide)} label={of ? told.on ? `Episode ${n}. ${took}. Undo` : aloud([`About episode ${n}, ${of.name}`, x.text && brief(x.text), day, age[0]?.aloud, x.mute]) : `About episode ${n}${wrong ? `. ${wrong}` : ''}`} onPress={told.on ? told.takes : more('words')} onPlay={x.can ? play : undefined} {...here('words')} inner={{ height: pt(tall.words), paddingTop: pt(8), paddingHorizontal: pt(INTO) }}>
          <Plate bare on={on === 'words'} near={on === 'picture'} round={pt(ROUND.wide)} />
          <Undone bare on={told.on} round={pt(ROUND.wide)}>{took}</Undone>
          {of ? <Animated.View style={[came, told.on && { opacity: 0 }]}>
            <W size={10.5} high={15} weight="500" numberOfLines={1} style={{ color: quiet }}>{`Episode ${n}`}</W>
            <W size={12.5} high={16} weight="500" numberOfLines={1} style={{ color: on || mark === 'here' || mark === 'onTheWay' ? '#fff' : C.label2 }}>{of.name || `Episode ${n}`}</W>
            <View style={{ height: pt(15 * (x.mute ? 4 : 5) * tall.by) }}>{x.text !== '' && <W size={11.5} high={15} weight="500" numberOfLines={x.mute ? 4 : 5} style={{ color: quiet }}>{x.text}</W>}</View>
            {x.mute !== '' && <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(5) }}><Sign name="captions" size={12} color={quiet} /><W size={11.5} high={15} weight="500" numberOfLines={1} style={{ color: quiet }}>{x.mute}</W></View>}
            {(day !== '' || age.length > 0) && <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(7) }}>{day !== '' && <W size={11.5} high={15} weight="500" num numberOfLines={1} style={{ color: quiet, flexShrink: 1 }}>{day}</W>}<SmallSigns of={age} size={SMALL} ink={quiet} /></View>}
          </Animated.View> : wrong ? <W size={11.5} high={15} weight="500" numberOfLines={5} style={{ marginTop: pt(15), color: quiet }}>{wrong}</W> : <Quiet><Lines /></Quiet>}
        </Spot></Upward>
      </Animated.View>
    </View>
  );
});
/** from: its name for Undo, on the picture or on the words */
export const openEpisode = (t: TitleView, e: EpisodeView, from: string) => openSheet(() => <Episode title={t} of={e} from={from} />);
/** So much of a text fits into the sheet above what can be done. The rest opens with OK. */
const LONG = 220;
/** What is said aloud about an episode: whole sentences, about as much as stands under its picture. All of it is in its sheet. */
const brief = (text: string) => text.length <= 160 ? text : (text.slice(0, 160).match(/^.*[.!?](?=\s)/s)?.[0] ?? `${text.slice(0, 150).replace(/\s+\S*$/, '')}…`);
/** More about one episode: what happens in it, and what can be done with it. */
function Episode({ title: t, of: e, from }: { title: TitleView; of: EpisodeView; from: string }) {
  const [under] = useState(() => frame.now.over.at(-1)?.under);
  const me = usePerson(), admin = runs(me), all = usePlayTitle(t.id, held(t)).data, p = seen(all, e), mark = useMark(t.id, all), ask = useTitleAsk(t.id, true).data, gaps = useGaps(ask), r = t.request, can = e.mark === 'here' && p.known, day = e.airs ? date(e.airs) : '', then = (does: () => void) => () => { frame.shut(); does(); };
  const says = `Season ${e.season}, episode ${e.number}. ${e.mark === 'soon' ? (day ? `It comes on ${day}.` : 'There is no date yet.') : [day, e.minutes && `${e.minutes} min`].filter(Boolean).join(', ') + (day || e.minutes ? '.' : '')}`;
  const state = { here: '', onTheWay: `${r ? `${say(r).text}. ` : ''}You hear when it's here.`, missing: 'This episode is missing.', none: `${seasonTitle(e.season)} isn't here.`, soon: "movo gets it when it's out." }[e.mark];
  const tick = () => mark.set(!p.watched, e.season, e.number, p.watched ? `Episode ${e.number} isn't marked any more` : `Episode ${e.number} is marked as watched`, { key: from, view: under }), may = !!ask?.mayAsk && !r;
  const rows = can ? [
    <Row key="play" first icon="play" title={p.left ? `Carry on, ${p.left}` : 'Watch'} chevron={false} onPress={then(() => watch(t.id, { season: e.season, episode: e.number }))} />,
    p.left ? <Row key="again" icon="undo" title="From the start" chevron={false} onPress={then(() => watch(t.id, { season: e.season, episode: e.number, from: 0 }))} /> : null,
    <Row key="seen" icon="check" title={p.watched ? "I haven't watched it" : 'Mark as watched'} chevron={false} onPress={then(tick)} />,
  ] : may && e.mark === 'missing' ? [<Row key="gap" first icon="search" title={`${admin ? 'Look for' : 'Ask for'} this episode`} chevron={false} state={{ busy: gaps.busy }} onPress={() => { if (!gaps.busy) gaps.get([{ season: e.season, number: e.number }]); }} />]
    : may && e.mark === 'none' && e.season > 0 ? [<Row key="ask" first icon="plus" title={`${admin ? 'Get' : 'Ask for'} season ${e.season}`} chevron={false} onPress={then(() => openAsk(t.id, [e.season]))} />] : [];
  // It closes once movo has said yes. A no stands here
  const asked = useRef(false);
  useEffect(() => { if (gaps.busy) asked.current = true; else if (asked.current) { asked.current = false; if (!gaps.error) frame.shut(); } }, [gaps.busy]);
  return <Sheet title={e.name || `Episode ${e.number}`} reads={!rows.length}>{problem(gaps.error) && <Note tone="fail" title={problem(gaps.error)!} after={14} />}{!!e.overview && (rows.length && e.overview.length > LONG ? <Spot look="say" round={pt(16)} label={e.overview} hint="Reads all of it" onPress={() => openText(e.name || `Episode ${e.number}`, e.overview!)} style={{ marginHorizontal: pt(-14), marginBottom: pt(6) }} inner={{ paddingVertical: pt(6), paddingHorizontal: pt(14) }}><W size={14.5} high={20} weight="500" numberOfLines={5}>{e.overview}</W></Spot> : <W size={14.5} high={20} weight="500" style={{ marginBottom: pt(12) }}>{e.overview}</W>)}<W size={14.5} high={19} weight="500" style={{ marginBottom: pt(16) }}>{`${says}${state ? ` ${state}` : ''}`}</W>{rows.length > 0 && <Group>{rows}</Group>}</Sheet>;
}
