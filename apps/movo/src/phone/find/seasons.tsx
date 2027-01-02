import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { runs, usePerson } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { failed, useTitleAsk } from '@/api/requests';
import { useMute } from '@/api/subs';
import { useSeason } from '@/api/titles';
import type { EpisodeView, SeasonView, TitleView } from '@/api/types';
import { Bar, Button, Flow, ON_ART, Press, Tag, Wide, WrongHere } from '@/kit';
import { useBreath } from '@/kit/Bones';
import { coming, FADES, leaving } from '@/kit/soft';
import { Blend } from '@/kit/Blend';
import { CORNER, haptic, Icon, LIFT, many, mix, say, SIZE, T, useColours, useDark, useEdge, useLarge, usePad, usePane, useWide } from '@/look';
import { absent, useGaps } from './actions';
import { prepareSeason } from './ahead';
import { count, held } from './answer';
import { Disc, usePlay } from './cards';
import { FromDatabase } from './data';
import { FIRST, LONG, rowsOf } from './opening';
import { markOf } from './season';
import { useMark } from './todo';
import { seen } from './watch';
import { date, when } from './words';

/* The seasons and episodes of a series, after web/src/slices/catalogue/Seasons.tsx. */
const name = (s: SeasonView) => (s.number ? `Season ${s.number}` : 'Specials');
function short(s: SeasonView) {
  const here = count(s, 'here');
  return here === s.marks.length ? 'All here' : here ? `${here} of ${s.marks.length} here` : count(s, 'onTheWay') ? 'On its way' : count(s, 'soon') === s.marks.length ? 'Not out yet' : 'Not here';
}
/** A mark for every episode: here, on its way, missing, not out yet. The words under it say the same. */
export function Ticks({ of, percent, mute, high = 16 }: { of: SeasonView['marks']; percent: number; mute?: boolean[]; high?: number }) {
  const c = useColours(), close = of.length > 24;
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ flexDirection: 'row', gap: close ? 1 : 2.5, height: high }}>
      {of.map((m, i) => (
        <View key={i} style={{ flex: 1, maxWidth: 14, borderRadius: close ? 1 : 2.5, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: m === 'here' ? (mute?.[i] ? mix(c.ready, c.card, 0.38) : c.ready) : m === 'onTheWay' ? mix(c.run, c.card, 0.34) : m === 'none' ? c.fill2 : 'transparent', borderWidth: m === 'missing' ? 1.5 : m === 'soon' ? 1 : 0, borderColor: m === 'missing' ? c.need : c.label3 }}>
          {m === 'onTheWay' && <View style={{ height: `${percent}%`, backgroundColor: c.run }} />}
        </View>
      ))}
    </View>
  );
}

/** alone: in a window of its own, which says what it is. */
export function Seasons({ of: t, season, onSeason, alone }: { of: TitleView; season: number; onSeason: (season: number) => void; alone?: boolean }) {
  const pad = usePad(), s = t.seasons.find((x) => x.number === season) ?? t.seasons[0], [all, setAll] = useState(false), subs = useMute(t.id, true), c = useColours(), dark = useDark(), wide = useWide(), large = useLarge(), edge = useEdge(), strip = useRef<ComponentRef<typeof ScrollView>>(null), { width: pane } = usePane(), /* As many as fit share the width, none wider than 250 */ share = (pane - 2 * edge + 14 - 8 * (t.seasons.length - 1)) / t.seasons.length, size = large ? 200 : pad ? Math.max(128, Math.min(250, Math.floor(share))) : wide ? 190 : /* They share the width, as drawn: 181 for two on an iPhone of 402, 160 on an Android phone of 360 */ Math.max(132, Math.floor(share - 14 / t.seasons.length)), at = t.seasons.findIndex((x) => x.number === season);
  // The one that is open is seen in the strip, also when it is the ninth
  useEffect(() => { if (at > 1) strip.current?.scrollTo({ x: (at - 1) * (size + 8), animated: false }); }, []);
  if (!s) return null;
  const more = t.seasons.length > 1;
  return (
    <View style={{ marginBottom: pad ? 44 : 28 }}>
      {!alone && <T kind={pad ? 'name' : 'head'} accessibilityRole="header" style={pad ? ON_ART : { marginHorizontal: 4, marginBottom: 10 }}>{more ? 'Seasons' : 'Episodes'}</T>}
      {more && (
        <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Seasons" style={{ marginHorizontal: -edge, marginVertical: -4 }} contentContainerStyle={{ paddingHorizontal: edge, ...(pad ? { paddingLeft: edge - 14 } : {}), paddingVertical: 4, gap: 8 }}>
          {t.seasons.map((x) => {
            const gone = count(x, 'missing'), says = gone ? `${gone} missing` : subs.season(x.number) || short(x), on = x === s;
            return (
              <Press key={x.number} role="tab" label={`${name(x)}, ${says}`} state={{ selected: on }} round={16} onNear={() => prepareSeason(t.id, x.number)} onPress={() => { haptic.choose(); onSeason(x.number); setAll(false); }}>
                <View collapsable={false} style={{ width: size, minHeight: 90, gap: 9, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 11, borderRadius: 14, backgroundColor: on ? c.card : 'transparent', boxShadow: on ? LIFT.card[dark ? 'dark' : 'light'] : undefined }}>
                  <T style={{ fontWeight: '600', color: on ? c.label : c.label2 }}>{name(x)}</T>
                  <Ticks of={x.marks} percent={t.request?.percent ?? 0} mute={subs.ticks(x.number, x.marks)} />
                  <T kind={gone ? 'tinyStrong' : 'tiny'} tone={gone ? 'need' : 'label2'}>{says}</T>
                </View>
              </Press>
            );
          })}
        </ScrollView>
      )}
      <Episodes of={t} season={s} alone={!more} sheet={alone} all={all} onAll={() => setAll(!all)} />
    </View>
  );
}

/** Pictures beside each other, or rows on one card: a tablet that stands has no room for the first. */
function useGrid() { const wide = useWide(), pad = usePad(), { width } = useWindowDimensions(); return pad ? width >= 900 : wide; }
/** How wide one of them is on a tablet: as many as fit, at least 236 each. */
function useTile() { const pad = usePad(), edge = useEdge(), room = usePane().width - 2 * edge, n = Math.max(1, Math.floor((room + 20) / 256)); return pad ? Math.floor((room - 20 * (n - 1)) / n) : 0; }

function Episodes({ of: t, season: s, alone, sheet, all, onAll }: { of: TitleView; season: SeasonView; alone: boolean; /** In a window of its own, what one can do with the season has a line for itself */ sheet?: boolean; all: boolean; onAll: () => void }) {
  const pad = usePad(), wide = useGrid(), /* Room for the word "episodes" beside the button */ slim = usePane().width < 380, eps = useSeason(t.id, s.number), c = useColours(), dark = useDark(), large = useLarge(), here = held(t), p = usePlayTitle(t.id, here).data, mark = useMark(t, p), whole = markOf(p, s.number);
  // The season before stays until this one is there, a little back, and then one fades into the other
  const list = eps.data, before = eps.isPlaceholderData, back = useAnimatedStyle(() => ({ opacity: withTiming(before ? 0.4 : 1, { duration: 200, ...FADES }) })), [waited] = useState(!list);
  if (!list && eps.error) return <FromDatabase of={eps}>{() => null}</FromDatabase>;
  const own = before ? undefined : list, n = own?.length ?? s.marks.length, years = [...new Set(own?.map((e) => e.airs?.slice(0, 4)).filter(Boolean))], long = n > LONG, shown = list?.slice(0, before && list.length > LONG ? FIRST : rowsOf(list.length, all)), tiles = { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, rowGap: pad ? 26 : 20 } as const;
  return (
    <>
      <View style={{ flexDirection: large || sheet ? 'column' : 'row', alignItems: sheet ? 'stretch' : large ? 'flex-start' : 'center', justifyContent: 'space-between', gap: 10, minHeight: 44, marginLeft: pad ? 0 : 4, marginRight: pad || slim ? 0 : 4, marginVertical: 12 }}>
        <T tone="label2" style={large || sheet ? undefined : { flex: 1 }}>{[many(n, 'episode'), years.length > 1 ? `${years[0]} to ${years.at(-1)}` : years[0]].filter(Boolean).join(', ')}{alone ? `. ${short(s)}` : ''}</T>
        <Whole of={t} season={s.number} />
        {whole && <Button icon="check" tight={slim} wide={sheet} busy={mark.busy} chosen={whole.done} onPress={() => mark.set(!whole.done, s.number, null, whole.said)}>{whole.label}</Button>}
      </View>
      <WrongHere wrong={mark.wrong} style={{ marginHorizontal: 4, marginTop: -4, marginBottom: 12 }} />
      {/* The card stands from the start and becomes as high as what is on it */}
      <Flow style={wide ? undefined : { backgroundColor: c.card, borderRadius: SIZE.card, overflow: 'hidden', boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>
        {shown ? <Animated.View key={shown[0]?.season ?? s.number} entering={waited || before ? coming() : undefined} exiting={leaving()}><Animated.View style={[wide && tiles, back]}>{shown.map((e, i) => <Episode key={`${e.season}-${e.number}`} of={e} title={t} first={!i} />)}</Animated.View></Animated.View>
          : <Animated.View exiting={leaving()}><Awaited n={rowsOf(s.marks.length, all)} style={wide ? tiles : undefined} /></Animated.View>}
      </Flow>
      {long && <Flow style={{ marginTop: 18, alignItems: 'center' }}><Button onPress={onAll}>{all ? 'Show fewer' : `Show all ${n} episodes`}</Button></Flow>}
    </>
  );
}

/** The places of the episodes while they are on their way, as many as there will be. */
function Awaited({ n, style }: { n: number; style?: ViewStyle }) {
  const wide = useGrid(), tile = useTile(), c = useColours(), breath = useBreath(), bar = (width: `${number}%`) => <View style={{ width, height: 12, borderRadius: 6, backgroundColor: c.fill2 }} />, beside = wide && tile > 0;
  return (
    <Animated.View entering={coming(220, 180)} accessible accessibilityRole="progressbar" accessibilityLabel="Loading the episodes"><Animated.View style={[style, breath]}>
      {Array.from({ length: n }, (_, i) => wide ? <View key={i} style={{ ...(beside ? { width: tile } : { width: 236, flexGrow: 1, maxWidth: 320 }), gap: 9 }}><View style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: c.fill2 }} /><View style={{ height: 44, gap: 8, paddingTop: 4 }}>{bar('62%')}{bar('38%')}</View></View>
        : <View key={i}>{i > 0 && <View style={{ height: 1 }} />}<View style={{ height: 78.5, flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 10, paddingRight: 14 }}><View style={{ width: 104, aspectRatio: 16 / 9, borderRadius: CORNER.cover(8), backgroundColor: c.fill2 }} /><View style={{ flex: 1, gap: 9 }}>{bar('62%')}{bar('38%')}</View></View></View>)}
    </Animated.View></Animated.View>
  );
}

/** One season, above its episodes. The only season that isn't here has its button at the top of the page already. */
function Whole({ of: { id }, season }: { of: TitleView; season: number }) {
  const router = useRouter(), admin = runs(usePerson()), t = useTitleAsk(id, true).data, no = t ? absent(t) : [];
  if (!t?.mayAsk || t.request || !no.includes(season) || (t.seasons.some((s) => s.here > 0) && no.length < 2) || t.seasons.filter((s) => s.number > 0).length < 2) return null;
  return <Button icon="plus" onPress={() => router.push({ pathname: '/sheet/ask', params: { id, seasons: String(season) } })}>{`${admin ? 'Get' : 'Ask for'} season ${season}`}</Button>;
}

/** On air for less than eight days. */
const fresh = (e: EpisodeView) => { const n = e.airs ? (Date.now() - Date.parse(e.airs)) / 86_400_000 : -1; return n >= 0 && n < 8; };
const SAYS = { here: 'Here', onTheWay: 'On its way', soon: 'Not out yet', missing: 'Missing', none: 'Not here' } as const;

/** The whole row plays it. The tick stands beside it. */
function Episode({ of: e, title: t, first }: { of: EpisodeView; title: TitleView; first: boolean }) {
  const c = useColours(), me = usePerson(), wide = useGrid(), tile = useTile(), [aside, setAside] = useState(46), large = useLarge(), play = usePlay(), [broken, setBroken] = useState(false), now = usePlayTitle(t.id, held(t)).data, p = seen(now, e), mark = useMark(t, now), ask = useTitleAsk(t.id, true).data, gaps = useGaps(ask), r = t.request, s = r && say(r), lack = useMute(t.id, true).mute(e.season, e.number);
  const can = e.mark === 'here' && p.known, mute = e.mark === 'here' && lack ? `No ${lack} subtitles yet` : '', time = e.mark === 'soon' ? (e.airs ? `Comes ${when(e.airs)}` : 'No date yet') : [e.airs && date(e.airs), e.minutes && `${e.minutes}\u00a0min`].filter(Boolean).join(', '), quiet = e.mark === 'none' || e.mark === 'soon', admin = runs(me);
  const tick = () => mark.set(!p.watched, e.season, e.number, p.watched ? `Episode ${e.number} isn't marked any more` : `Episode ${e.number} is marked as watched`);
  const still = (
    <View style={{ width: wide ? '100%' : 104, aspectRatio: 16 / 9, borderRadius: wide ? 12 : CORNER.cover(8), overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, opacity: e.mark === 'none' || e.mark === 'missing' ? 0.7 : 1 }}>
      {e.picture && !broken && <Wide id={t.id} season={e.season} episode={e.number} little={!wide} onMissing={() => setBroken(true)} style={{ position: 'absolute', inset: 0 }} />}
      {e.picture && !broken ? <Blend colors={['rgba(0,0,0,0)', 'rgba(0,0,0,.66)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: wide ? 26 : 14, paddingLeft: wide ? 11 : 7, paddingBottom: (wide ? 9 : 5) + (p.at ? 4 : 0) }}><T kind="tinyStrong" num maxFontSizeMultiplier={1.3} style={[{ color: '#fff', lineHeight: 14 }, wide && { fontSize: 15, lineHeight: 18 }]}>{e.number}</T></Blend> : !can && <T kind="head" num accessibilityRole="none" tone="label2" maxFontSizeMultiplier={1.4}>{e.number}</T>}
      {can && <Disc size={wide ? 44 : 30} />}
      {p.at > 0 && can && <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}><Bar at={p.at} high={4} over /></View>}
    </View>
  );
  const trail = e.mark === 'onTheWay' && r && s ? <Tag tone={s.tone} icon={s.icon}>{r.state === 'downloading' && !r.stuck ? `${Math.round(r.percent)}%` : r.state === 'asked' ? 'Asked' : r.stuck ? 'Delayed' : 'On its way'}</Tag>
    : e.mark === 'missing' ? (!ask?.mayAsk || r ? <Tag tone="need" icon="warn">Missing</Tag> : <Button busy={gaps.busy} label={`${admin ? 'Look for' : 'Ask for'} episode ${e.number}`} onPress={() => gaps.get([{ season: e.season, number: e.number }])}>{admin ? 'Look for it' : 'Ask for it'}</Button>)
      : e.mark === 'here' && fresh(e) && !p.watched ? <Tag tone="ready">New</Tag> : null;
  const words = (
    <View style={{ flex: 1, minWidth: 0 }}>
      <T style={{ fontWeight: '600', color: quiet ? c.label2 : c.label }}>{e.name}</T>
      {!!(p.left || time) && <T kind="small" tone="label2">{(can && p.left) || time}</T>}
      <WrongHere wrong={mark.wrong ?? failed(gaps.error)} />
      {mute !== '' && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Icon name="captions" size={14} tone="label2" grows /><T kind="small" tone="label2" style={{ flexShrink: 1 }}>{mute}</T></View>}
    </View>
  );
  // On a tablet the tick stands beside the name, under the picture
  const beside = wide && tile > 0, inner = <View style={beside ? { gap: 9, paddingBottom: 2 } : wide ? { gap: 9 } : { flexDirection: large ? 'column' : 'row', alignItems: large ? 'flex-start' : 'center', gap: large ? 8 : 14, flex: 1, minHeight: 76, paddingVertical: 10, paddingLeft: 10 }}>{still}{beside ? <View style={{ flexDirection: 'row', paddingLeft: 2, paddingRight: trail || can ? aside : 2 }}>{words}</View> : words}</View>;
  const aloud = `episode ${e.number}, ${e.name}. ${p.left || [time, mute].filter(Boolean).join('. ')}`;
  return (
    <View style={beside ? { width: tile } : wide ? { width: 236, flexGrow: 1, maxWidth: 320 } : undefined}>
      {!first && !wide && <View style={{ height: 1, marginLeft: large ? 10 : 128, backgroundColor: c.sep }} />}
      <View style={{ flexDirection: wide ? 'column' : 'row', alignItems: wide ? 'stretch' : 'center', paddingRight: wide ? 0 : can ? 4 : 14 }}>
        {can ? <Press round={12} sink={0.985} label={`${p.left ? 'Carry on with' : 'Watch'} ${aloud}${p.watched ? '. Watched' : ''}`} onPress={() => play(t.id, { season: e.season, episode: e.number })} onLongPress={tick} atOnce hold={p.watched ? 'Not watched' : 'Mark as watched'} style={wide ? undefined : { flex: 1 }}>{inner}</Press>
          : <View accessible accessibilityLabel={`E${aloud.slice(1)}${/[.]$/.test(aloud) ? '' : '.'} ${e.mark === 'onTheWay' ? s?.text ?? SAYS.onTheWay : SAYS[e.mark]}`} style={wide ? undefined : { flex: 1 }}>{inner}</View>}
        {(trail || can) && (
          <View onLayout={beside ? (e) => setAside(Math.round(e.nativeEvent.layout.width) + 2) : undefined} style={beside ? { position: 'absolute', right: can ? -8 : 0, top: Math.round((tile * 9) / 16) + (can ? 4 : 9), flexDirection: 'row', alignItems: 'center' } : { flexDirection: 'row', alignItems: 'center', alignSelf: wide ? 'flex-start' : 'auto', marginTop: wide ? 6 : 0 }}>
            {trail}
            {can && <Press role="checkbox" label={`Episode ${e.number} is watched`} state={{ checked: p.watched }} round={22} disabled={mark.busy} onPress={() => { haptic.choose(); tick(); }}><View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', ...(p.watched ? { backgroundColor: c.label2 } : { borderWidth: 1.5, borderColor: c.label3 }) }}>{p.watched && <Icon name="check" size={14} color={c.ground} bold={3} />}</View></View></Press>}
          </View>
        )}
      </View>
    </View>
  );
}
