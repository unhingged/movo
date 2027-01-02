/* The top of a title's page on a phone, after prototype/title/page.js: the picture, what it is, one narrow button that says what starts, round ones beside it, two lines about it, the year and the signs. One line on how it stands only when something is going on. A tablet has its own (phone/pad), and a TV too. */
import { useContext, useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View, type TextStyle } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Score, TitleCard, TitleView } from '@/api/types';
import { Bar, Button, Flow, Frames, Menu, Note, Press, toneOf } from '@/kit';
import { Blend } from '@/kit/Blend';
import { useBreath } from '@/kit/Bones';
import { DROID } from '@/kit/Droid';
import { FADES, leaving } from '@/kit/soft';
import { Scrolled, Stretch } from '@/kit/Stretch';
import { Icon, many, OVER, T, Tinted, useColours, useDark, useEdge, useLarge, usePane, veil, type IconName } from '@/look';
import { real } from './answer';
import { Cut } from './Cut';
import { Name } from './name';
import { out } from './out';
import { Behind, FOOT, OnDark, OnPicture, Room, useDeep, useFlat, useShades } from './room';
import { signsOf } from './signs';
import { SmallSigns } from './SmallSigns';
import { calm, type Quietly } from './tells';
import { useLine, useTodo, useWindow, type Deed, type Todo } from './todo';
import { Aside, Dim, TubeHere } from './tube/Tube';
import type { Known } from './top';
import { here as isHere, length, score, years } from './words';

/** From there on the picture and the name on it are gone, and the bar says the name. high: how high the top is. */
export function useGone(high: number) { const flat = useFlat(), dark = useDark(); return flat || /* Dark letters over the dark of the picture: later there */ (!DROID && !dark) ? undefined : high - 240; }
/** From the top of the screen to where the page goes on, at least. So the name of the season and the first pictures are on the first screen, also on a small phone. */
export function useFace() { const { height } = usePane(), flat = useFlat(); return flat ? height : Math.round(height * (DROID ? 0.66 : 0.735)); }

interface FaceProps { of: TitleView | undefined; known: Known; card?: TitleCard; /** Everything that decides how its words lie is known */ whole: boolean; /** Its words were on their way, and now they stand there */ onCame: () => void; /** How high all of it is */ onHigh?: (high: number) => void }
export function Face({ of: t, known, card, whole, onCame, onHigh }: FaceProps) {
  const flat = useFlat(), edge = useEdge(), high = useFace(), { width } = usePane(), [late] = useState(!whole), shades = useShades(high), side = edge + 4;
  return (
    <View onLayout={(e) => onHigh?.(Math.round(e.nativeEvent.layout.height))} style={{ minHeight: high, marginHorizontal: -edge, paddingHorizontal: side, /* Beside the arrow back, which Android puts lower and further in than the iPhone */ ...(flat && DROID ? { paddingLeft: edge + 48 } : {}), paddingTop: flat ? 60 : DROID ? 104 : 120, paddingBottom: FOOT, justifyContent: 'flex-end' }}>
      <Stretch high={high}><Room of={known} high={high} shades={flat ? undefined : shades} /><Dim of={known} /></Stretch>
      <OnPicture>
        <Aside style={{ alignSelf: flat ? 'flex-start' : 'center', width: '100%', maxWidth: flat ? 520 : 480, alignItems: flat ? 'flex-start' : 'center' }}>
          {!flat && <Behind of={known} side={Math.max(side, (width - 480) / 2)} />}
          <Flow style={{ alignSelf: 'stretch', alignItems: flat ? 'flex-start' : 'center' }}><Name id={known.id} title={known.name} none={!known.hasLettering} width={Math.min(270, width * 0.74)} height={flat ? /* So the button under it stays above the tabs */ 54 : 92} left={flat} /></Flow>
          {t && whole ? /* The name goes to its place first */ <Flow comes={late} after={90} onCame={onCame} style={{ alignSelf: 'stretch' }}><Words of={t} flat={flat} room={Math.min(flat ? 520 : 480, width - 2 * side)} /></Flow> : <Quiet of={card} flat={flat} />}
        </Aside>
        {t && <TubeHere of={t} high={high} />}
      </OnPicture>
      {!flat && <Veil of={known} />}
    </View>
  );
}

/** What passes under the clock gets dark first, in the colour of the picture. */
function Veil({ of }: { of: Known }) {
  const at = useContext(Scrolled), deep = useDeep(of), { top } = useSafeAreaInsets(), high = top + 69, seen = useAnimatedStyle(() => { const y = at?.value ?? 0; return { opacity: interpolate(y, [90, 190], [0, 1], 'clamp'), transform: [{ translateY: Math.max(0, y) }] }; });
  if (!at) return null;
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: high }, seen]}><Blend colors={[deep, deep, veil(deep, 0.78), veil(deep, 0)]} locations={[0, 0.6, 0.76, 1]} style={{ flex: 1 }} /></Animated.View>;
}

/** The words while they are on their way: the same lines and buttons without anything in them. They come after a moment, so a quick answer has no flash before it. */
function Quiet({ of: k, flat }: { of?: TitleCard; flat: boolean }) {
  const breath = useBreath(), on = useSharedValue(0), seen = useAnimatedStyle(() => ({ opacity: on.value })), here = !!k && isHere(k), steps = !here && !!k && k.standing.kind === 'onTheWay' && !!k.standing.state, side = flat ? 'flex-start' as const : 'center' as const;
  useEffect(() => { on.value = withDelay(180, withTiming(1, { duration: 220, ...FADES })); }, []);
  const bar = (width: number | `${number}%`, high: number, top: number) => <View style={{ alignSelf: 'stretch', height: high, marginTop: top, alignItems: side, justifyContent: 'center' }}><View style={{ width, maxWidth: '100%', height: 13, borderRadius: 6, backgroundColor: 'rgba(255,255,255,.14)' }} /></View>, disc = <View style={{ width: ROUND, height: ROUND, borderRadius: ROUND / 2, backgroundColor: 'rgba(255,255,255,.14)' }} />;
  return (
    <Animated.View exiting={leaving()} accessible accessibilityRole="progressbar" accessibilityLabel="Loading" style={{ alignSelf: 'stretch' }}><Animated.View style={seen}><Animated.View style={breath}>
      {bar(190, 20, 12)}{!flat && bar(230, HIT, 0)}
      {!here && bar(210, 20, 2)}{steps && <View style={{ height: 45, marginTop: 16, borderRadius: 10, backgroundColor: 'rgba(255,255,255,.14)' }} />}
      <View style={{ flexDirection: 'row', justifyContent: side, gap: 12, marginTop: here ? 0 : 14 }}><View style={{ width: 205, height: ROUND, borderRadius: ROUND / 2, backgroundColor: 'rgba(255,255,255,.2)' }} />{here && <>{disc}{disc}</>}</View>
      <View style={{ alignItems: 'flex-start' }}>{bar('100%', 20, 16)}{bar('92%', 20, 0)}{bar(210, 20, 10)}</View>
    </Animated.View></Animated.View></Animated.View>
  );
}

/** A round button, and the main one beside it. */
const ROUND = 50, HIT = DROID ? 48 : 44;
function Words({ of: t, flat, room }: { of: TitleView; flat: boolean; /** How wide its lines may be */ room: number }) {
  const can = useTodo(t), says = useLine(t), side = flat ? 'flex-start' as const : 'center' as const, window = useWindow(t.id), still = calm(t, says);
  return (
    <>
      <Flow style={{ alignItems: side }}>
        <What of={t} flat={flat} />
        {/* On a phone that lies down there is no room for them above the button */}
        {!flat && t.scores.length > 0 ? <Scores of={t.scores} /> : <View style={{ height: 14 }} />}
        {!still && <Line of={t} says={says} flat={flat} />}
      </Flow>
      <Flow style={{ alignSelf: 'stretch' }}>
        <Do of={can} flat={flat} room={room} />
        {can.part > 0 && <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', justifyContent: side, alignItems: 'center', gap: 9, marginTop: 12 }}><View style={{ width: 92 }}><Bar at={can.part} high={4} over /></View>{can.left !== '' && <T kind="small" num tone="label2" style={{ fontSize: 14, lineHeight: 18 }}>{can.left}</T>}</View>}
        {can.why !== '' && <T kind="small" tone="label2" center={!flat} style={{ marginTop: 12 }}>{can.why}</T>}
        {can.again && <View style={{ marginTop: 12, alignItems: side }}><Button icon="refresh" busy={can.trying} style={{ alignSelf: side }} onPress={can.again}>Try again</Button></View>}
        {can.wrong && <View style={{ marginTop: 12 }}><Note tone="fail" title={can.wrong} /></View>}
      </Flow>
      <Flow>
        {!!t.overview && <View style={{ marginTop: 16 }}><Cut text={t.overview} lines={2} grown={3} style={TEXT} onMore={() => window('about')} /></View>}
        <Facts of={t} />
      </Flow>
    </>
  );
}

/** One narrow button that says what starts, and round ones beside it. When there is no room for its words, it says fewer of them, and with very large text it stands alone in its line. */
function Do({ of: can, flat, room }: { of: Todo; flat: boolean; room: number }) {
  const scale = useWindowDimensions().fontScale, m = can.main, n = can.small.length + (can.menu.length ? 1 : 0), gap = n > 2 ? 10 : 12, most = room - n * (ROUND + gap), tight = most < 156, needs = (text: string) => text.length * (tight ? 8 : 8.4) * scale + /* The sign grows with the words */ (m?.icon ? 26 * Math.max(1, scale) : 0) + 24;
  const words = !m ? '' : needs(m.label) > Math.min(most, Math.max(205, needs(m.label))) && m.short ? m.short : m.label, alone = !!m && needs(words) > most, width = alone ? room : Math.min(most, Math.max(205, needs(words))), side = flat ? 'flex-start' as const : 'center' as const;
  if (!m && !n) return null;
  return (
    <View accessibilityLabel="What you can do" style={{ flexDirection: 'row', flexWrap: alone ? 'wrap' : 'nowrap', justifyContent: side, alignItems: 'center', gap }}>
      {m && <View style={{ width }}><Button main big wide height={ROUND} tight words={tight ? 16 : undefined} icon={m.icon} solid={m.icon === 'play'} busy={m.busy} disabled={m.off} label={m.say} onPress={m.onPress}>{words}</Button></View>}
      {can.small.map((a) => <Press key={a.key} ref={a.ref} label={a.say ?? a.label} role={a.on === undefined ? 'button' : 'switch'} state={{ busy: !!a.busy, ...(a.on === undefined ? {} : { checked: a.on }) }} round={ROUND / 2} sink={1} disabled={a.off || a.busy} onPress={a.onPress} style={a.off && { opacity: 0.42 }}>{({ pressed }) => <Disc of={ROUND} icon={a.icon ?? 'more'} on={a.on} held={pressed} />}</Press>)}
      {can.menu.length > 0 && <Menu groups={can.menu} label="More" round={ROUND / 2}>{(held) => <Disc of={ROUND} icon="more" held={held} />}</Menu>}
    </View>
  );
}

const Dot = ({ wide = 18 }: { wide?: number }) => <T kind="small" tone="label2" accessible={false} style={{ width: wide, textAlign: 'center' }}>·</T>;
const LIES = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' } as const;
/** Words with a dot between them. A line that is full goes on in the next. */
const Row = ({ of: all, dot, style }: { of: string[]; dot?: number; style: TextStyle }) => <>{all.map((text, i) => <View key={text} style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}><T kind="small" tone="label2" style={[{ fontWeight: '500', flexShrink: 1 }, style]}>{text}</T>{i < all.length - 1 && <Dot wide={dot} />}</View>)}</>;
/** "Series, Drama, Mystery" */
const What = ({ of: t, flat }: { of: TitleView; flat: boolean }) => <View accessible accessibilityLabel={[t.kind === 'series' ? 'Series' : 'Movie', ...t.genres.slice(0, 2)].join(', ')} style={[LIES, { marginTop: flat ? 8 : 12, justifyContent: flat ? 'flex-start' : 'center' }]}><Row of={[t.kind === 'series' ? 'Series' : 'Movie', ...t.genres.slice(0, 2)]} style={{ fontSize: 15, lineHeight: 20 }} /></View>;
/** "2022, 2 seasons", and the small signs behind it as long as all of them have room. Otherwise they stand in the next line together. ink: of the signs. */
export function Facts({ of: t }: { of: TitleView }) {
  const n = real(t).length, all = [years(t), t.kind === 'series' ? n && many(n, 'season') : t.minutes && length(t.minutes)].filter((x): x is string => !!x), signs = signsOf(t), ink = useColours().label2, cut = useColours().ground;
  if (!all.length && !signs.length) return null;
  return (
    <View accessible accessibilityLabel={[...all, ...signs.map((x) => x.aloud)].join(', ')} style={[LIES, { marginTop: 10, columnGap: 9, rowGap: 7 }]}>
      {all.length > 0 && <View style={[LIES, { flexShrink: 1 }]}><Row of={all} dot={14} style={{ fontSize: 13, lineHeight: 20 }} /></View>}
      <SmallSigns of={signs} ink={ink} cut={useContext(OnDark) ? undefined : cut} />
    </View>
  );
}

/** "8.7 IMDb". The number and whose it is, the same on every device. Each leads to its own page. */
function Scores({ of: all }: { of: Score[] }) {
  const size = DROID ? 13.5 : 14;
  return (
    <View accessibilityLabel="Scores" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
      {all.map((s) => {
        const x = score(s), words = (at: boolean) => <View style={{ minHeight: HIT, paddingHorizontal: DROID ? 5 : 8, borderRadius: 10, justifyContent: 'center', backgroundColor: at ? 'rgba(255,255,255,.14)' : undefined }}><T kind="small" tone="label2" num center style={{ fontSize: size, letterSpacing: DROID ? -0.27 : -0.14 }}><T kind="small" num style={{ fontSize: size, fontWeight: '700' }}>{x.value}</T>{` ${x.name}`}</T></View>;
        return s.url ? <Press key={s.from} role="link" label={x.aloud} hint="Opens its page" round={10} onPress={() => out(s.url!)}>{({ pressed }) => words(pressed)}</Press> : <View key={s.from} accessible accessibilityLabel={x.aloud}>{words(false)}</View>;
      })}
    </View>
  );
}

/** One quiet line, only when something is going on or it isn't here. It has a colour and a sign when somebody should know. */
function Line({ of: t, says: l, flat }: { of: TitleView; says: Quietly; flat: boolean }) {
  const c = useColours(), ink = l.tone ? toneOf(c, l.tone) : c.label;
  return (
    <>
      <View accessible accessibilityLabel={`${l.head} ${l.rest}`.trim()} accessibilityLiveRegion="polite" style={{ maxWidth: flat ? 400 : 350, marginTop: 2, marginBottom: 14 }}>
        <T kind="small" tone="label2" center={!flat} textBreakStrategy="balanced">
          {/* The first sign decides where an iPhone puts the line, and a picture isn't centred */}{l.icon && '\u200B'}{l.icon && <View style={{ width: 23, height: 17, transform: [{ translateY: DROID ? 1 : 3 }] }}><Icon name={l.icon} size={17} color={ink} bold={2.4} /></View>}
          <T kind="small" style={{ fontWeight: '600', color: ink }}>{l.head}</T>{l.rest !== '' && ` ${l.rest}`}
        </T>
      </View>
      {l.steps && t.request && <View style={{ alignSelf: 'stretch', marginTop: 2, marginHorizontal: 1, marginBottom: 18 }}>{/* A card lets the picture through here, and the signs on the steps have its colour */}<Tinted by={{ ...OVER, card: '#17181b' }}><Frames of={t.request} big /></Tinted></View>}
    </>
  );
}

/** The small round ones of a tablet. The word belongs to the button, so both are pressed. */
export function Acts({ of: all, menu }: { of: Deed[]; menu: Deed[][] }) {
  const large = useLarge(), one = { ...(large ? { flex: 1, maxWidth: 104 } : { minWidth: DROID ? 74 : 78 }) } as const;
  if (!all.length && !menu.length) return null;
  return (
    <View accessibilityLabel="What you can do" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: large ? 4 : DROID ? 0 : 6, flexShrink: 1 }}>
      {all.map((a) => <Press key={a.key} ref={a.ref} label={a.say ?? a.label} role={a.on === undefined ? 'button' : 'switch'} state={{ busy: !!a.busy, ...(a.on === undefined ? {} : { checked: a.on }) }} round={16} sink={1} disabled={a.off || a.busy} onPress={a.onPress} style={[one, a.off && { opacity: 0.42 }]}>{({ pressed }) => <Named icon={a.icon ?? 'more'} word={a.label} on={a.on} held={pressed} />}</Press>)}
      {menu.length > 0 && <Menu groups={menu} label="More" round={16} style={one}>{(held) => <Named icon="more" word="More" held={held} />}</Menu>}
    </View>
  );
}
const Named = ({ word, ...disc }: { icon: IconName; word: string; on?: boolean; held: boolean }) => <View style={{ alignItems: 'center', gap: 6 }}><Disc of={52} {...disc} /><T kind="tiny" center maxFontSizeMultiplier={1.5} style={{ fontSize: 14, lineHeight: 18, fontWeight: '600', color: '#ffffff' }}>{word}</T></View>;
/**
 * What such a button looks like. On an iPhone it has the rim of glass and swells under a finger, on Android it is a calm surface that loses its roundness.
 * It isn't the device's own glass: that stands on one even dark here, so there is nothing to see through it, and it can't fade in with the words around it.
 */
function Disc({ of: D, icon, on, held }: { of: number; icon: IconName; on?: boolean; held: boolean }) {
  const ground = on ? '#ffffff' : DROID ? (held ? 'rgba(66,68,74,.9)' : 'rgba(44,46,51,.92)') : held ? 'rgba(255,255,255,.3)' : 'rgba(255,255,255,.13)';
  return (
    <Animated.View style={{ width: D, height: D, borderRadius: DROID && held ? D * 0.34 : D / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: ground, transform: [{ scale: !DROID && held ? 1.08 : 1 }], transitionProperty: ['backgroundColor', 'transform', 'borderRadius'], transitionDuration: held ? 90 : 320 }}>
      {!DROID && !on && <Rim of={D} />}
      <Icon name={icon} size={D > ROUND ? 23 : 22} color={on ? '#111316' : '#ffffff'} bold={icon === 'check' ? 2.6 : 2} />
    </Animated.View>
  );
}
/** The light on the edge of glass: strong at the top, and a little of it at the bottom. */
const Rim = ({ of: D }: { of: number }) => (
  <Svg width={D} height={D} style={StyleSheet.absoluteFill} pointerEvents="none">
    <Defs><LinearGradient id="rim" x1={0} y1={0} x2={0} y2={1}><Stop offset={0} stopColor="#fff" stopOpacity={0.6} /><Stop offset={0.2} stopColor="#fff" stopOpacity={0.15} /><Stop offset={0.5} stopColor="#fff" stopOpacity={0.06} /><Stop offset={0.8} stopColor="#fff" stopOpacity={0.11} /><Stop offset={1} stopColor="#fff" stopOpacity={0.4} /></LinearGradient></Defs>
    <Circle cx={D / 2} cy={D / 2} r={D / 2 - 0.5} fill="none" stroke="url(#rim)" strokeWidth={1} />
  </Svg>
);

const TEXT = { fontSize: 15, lineHeight: 20 } as const;
