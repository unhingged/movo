/* The top of a page about one title, after prototype/title/tv.js: its name, what it is about, how it stands, and the row of buttons. */
import { useContext, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { usePerson, useReach } from '@/api/client';
import { useCarryOn, usePlayTitle } from '@/api/play';
import { useTitleAsk } from '@/api/requests';
import type { Score, TitleCard, TitleView } from '@/api/types';
import { many, useCalm } from '@/look';
import { held, real } from '@/phone/find/answer';
import { signOf, signsOf, type SmallSign } from '@/phone/find/signs';
import { SmallSigns } from '@/phone/find/SmallSigns';
import { asked, lineOf } from '@/phone/find/tells';
import { date, kindOf, length, score, years } from '@/phone/find/words';
import { Told } from './below';
import { answered } from './facts';
import { openMore } from './menus';
import { B } from './stage/B';
import { OVER_FILM } from './stage/bright';
import { Far } from './stage/Cover';
import { Five } from './stage/Five';
import { LINE } from './stage/focus';
import { frame, InRoom } from './stage/keep';
import { FADES, FOLDS, SOFT } from './stage/move';
import { Name } from './stage/Name';
import { openText } from './stage/Panel';
import { ART, DIM, HEM, pt, SIDE } from './stage/pt';
import { Comes, Fold, Late, OnDark, Quiet, Said, Slab } from './stage/Quiet';
import { AtRight, Block, Far as Moved, useGone } from './stage/Room';
import { openSheet, Sheet } from './stage/Sheet';
import { KNOB, TITLE, TOP } from './stage/sizes';
import { Sign, type SignName } from './stage/Sign';
import { Lower, Spot } from './stage/Spot';
import { usePageLight } from './stage/Star';
import { useWithin } from './stage/Step';
import { Moving, Ups } from './stage/silent';
import { SMALL } from './stage/signs';
import { OnArt, useOn, useStrong, W } from './stage/W';
import { BESIDE, Beside, Besides, BESIDES, Deeper, Dusk, DUSK } from './stage/Wall';
import { Way } from './stage/Way';
import { Why } from './stage/Why';
import { CANT, useTodo, type Deed } from './todo';
import { folkOf, prizeOf } from './who';

export type Known = Pick<TitleCard, 'id' | 'name' | 'hasPoster' | 'hasBackdrop' | 'hasLettering'> & Partial<Pick<TitleCard, 'kind' | 'year' | 'minutes' | 'overview'>>;
export type Place = ComponentRef<typeof View> | null;
/** Longer than this it may not fit into its four lines, so all of it can be opened */
const LONG = 220;

export { openText };
/** With less motion everything goes at one speed. */
const MORE = TITLE.more, S = TITLE.state, F = TITLE.facts, X = TITLE.text, ON = TITLE.scores;
const white = (ink: number) => `rgba(255,255,255,${ink})`;

/** onMain: the button that everything below leads back to. steps: so far the page goes with the first press down. */
export function Top({ of: t, known, steps, onMain }: { of: TitleView | undefined; known: Known; steps: number; onMain: (v: Place) => void }) {
  const [early] = useState(!t && !known.hasLettering), todo = useTodo(known.id, known.name, t), [say, setSay] = useState<Place>(null), [told, setTold] = useState<Place>(null), [main, setMain] = useState<Place>(null), acts = useWithin(), hand = (v: Place) => { setMain(v); onMain(v); }, up = told ?? say, [early_] = useState(!t), prize = prizeOf(t?.awards);
  const text = t ? t.overview || 'The movie database has no description yet.' : known.overview, /* With nothing else to press, the text is where the page begins */ alone = !!t && !todo.waits && !todo.main && !todo.small.length && !todo.more.length;
  const right = useContext(AtRight), stands = useAnimatedStyle(() => ({ transform: [{ translateX: right ? right.value : 0 }] })), calm = useCalm(), moved = useContext(Moved), gone = useGone(), most = pt(steps), goes = useAnimatedStyle(() => ({ transform: [{ translateY: calm || !moved ? 0 : -MORE * Math.max(0, Math.min(most, moved.value)) }] })), rises = useAnimatedStyle(() => ({ opacity: gone ? gone.value : 0 })), sinks = useAnimatedStyle(() => ({ opacity: gone ? 1 - gone.value : 1 })),
    /* With less motion the words don't get out of the way of the seasons by going faster, so they fade. Never to nothing: the focus has to find the buttons from below */ leaves = useAnimatedStyle(() => ({ opacity: calm && gone ? Math.max(0.02, 1 - 2 * gone.value) : 1 }));
  const name = (wide: number, high: number, sizes: [number, number][], place: number) => <Name id={known.id} title={known.name} none={!known.hasLettering} width={wide} height={high} sizes={sizes} place={place} wide={TITLE.wide} waited={early} />;
  return (
    <Block top style={{ minHeight: pt(TITLE.looks), marginHorizontal: -SIDE }}>
      <Animated.View style={[{ flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: SIDE, paddingTop: pt(TITLE.middle.top), paddingBottom: pt(TITLE.under) }, goes]}>
        <OnArt value><OnDark value="rgba(255,255,255,.14)"><Animated.View style={[{ alignItems: 'flex-start', alignSelf: 'stretch' }, leaves]}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: pt(DUSK.left), width: pt(TITLE.wide - DUSK.left - DUSK.right), top: pt(DUSK.top), bottom: pt(DUSK.bottom + TITLE.buttons.high) }, sinks]}><Under id={known.id} /></Animated.View>
          {/* All of this hangs from the buttons, so a prize that comes with the rest of the title moves nothing */}
          {prize && <Comes now={!early_} style={{ zIndex: 1, marginLeft: pt(-1), marginBottom: pt(TOP.why.after) }}><Why>{prize}</Why></Comes>}
          {/* A card of a row doesn't know whether there is a lettering, and says no. Its place is kept until the title says so itself */}
          {t || known.hasLettering ? <View style={{ /* Over the dark behind the signs, which reaches up to here */ zIndex: 1 }}>{name(TITLE.name.wide, TITLE.name.high, TITLE.name.fonts, TITLE.name.place)}</View> : <Quiet><Slab wide={TITLE.name.wide} high={TITLE.name.place} round={8} /></Quiet>}
          <Words of={t} known={known} text={text} alone={alone} onSay={alone ? (v) => { setSay(v); onMain(v); } : setSay} />
          {/* What only movo says stands over the lower line, so neither that nor the buttons ever move */}
          {t && <View style={{ width: pt(TITLE.wide * 1.4) }}><Told of={t} begin={setTold} /></View>}
          {todo.why !== '' && <W size={S.size} high={S.line} weight="500" style={{ marginTop: pt(S.over), color: white(S.ink) }}>{todo.why}</W>}
          <Fold open={!!todo.wrong}><W size={S.size} high={S.line} weight="500" tone="fail" accessibilityLiveRegion="polite" style={{ marginTop: pt(S.over) }}>{todo.wrong}</W></Fold>
          <Over of={t} known={known} />
          {!alone && <Ups><View onFocus={acts.onFocus} onBlur={acts.onBlur} style={{ alignSelf: 'stretch' }}><Acts of={todo} onMain={hand} id={known.id} t={t} />
            {/* Up from the buttons is what stands over them, and down from there is the large button, wherever one was in the row */}
            <Way to={up ? (acts.on ? up : main) : null} style={{ position: 'absolute', left: -SIDE, right: -SIDE, top: pt(6), height: pt(4) }} />
          </View></Ups>}
          {t && <Animated.View pointerEvents="none" style={[{ position: 'absolute', right: 0, bottom: 0, width: pt(ON.wide) }, stands]}><Behind id={known.id} /><Late ready high={2 * F.line} quiet={null}><Aside of={t} /></Late></Animated.View>}
        </Animated.View></OnDark></OnArt>
        {/* The lettering comes again over the rows, where the buttons were. It has been read once, so nobody has to hear it a second time */}
        <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', left: 0, right: 0, top: pt(TITLE.middle.top + steps * (calm ? 1 : 1 + MORE)), alignItems: 'center' }, rises]}>{(t || known.hasLettering) && name(TITLE.middle.wide, TITLE.middle.high, TITLE.middle.fonts, TITLE.middle.high)}</Animated.View>
      </Animated.View>
    </Block>
  );
}
/** Dark behind the words, and more of it on a very bright picture. As at the top of Home. */
function Under({ id }: { id: string }) {
  const { deeper } = usePageLight(id), film = useContext(Moving)?.film, /* With all of it the words can stay as pale as they are, also on a white film */ more = useAnimatedStyle(() => ({ opacity: deeper + (1 - deeper) * (film ? film.value : 0) }));
  return <><Dusk />{(deeper > 0 || film) && <Animated.View style={[StyleSheet.absoluteFill, more]}><Deeper /></Animated.View>}</>;
}

/** What a card said about it is there at once. The rest comes to a place of its size. All of this hangs from the buttons, so they stay where they are. In the order of the Apple TV app: what it is and for whom, what it is about, and on the line over the buttons when and how long. */
function Words({ of: t, known, text, alone, onSay }: { of: TitleView | undefined; known: Known; text: string | undefined; alone: boolean; onSay: (v: Place) => void }) {
  const long = !!text && (text.length > LONG || alone), ink = useStrong()(Math.max(X.ink, usePageLight(known.id).words)), age = signOf(t?.age);
  return (
    <View style={{ width: pt(TITLE.wide), alignItems: 'flex-start' }}>
      <Facts id={known.id} over={F.over} wide={TITLE.wide} of={[kindOf(known.kind ?? (known.id.startsWith('s-') ? 'series' : 'movie')), t && t.genres.join(', ')]} signs={age ? [age] : []} />
      <Late ready={!!text} high={X.over + 3 * X.line} quiet={<View style={{ marginTop: pt(X.over) }}><Said wide={325} high={X.line} /><Said wide={310} high={X.line} /><Said wide={200} high={X.line} /></View>}>
        {long ? (
          <Spot ref={onSay} first={alone} look="say" round={pt(12)} label={text!} hint="Reads all of it" onPress={() => openText(known.name, text!)} style={{ marginTop: pt(X.over - 6), marginHorizontal: pt(-10), marginBottom: pt(-6) }} inner={{ paddingVertical: pt(6), paddingHorizontal: pt(10) }}>{(on) => <Text ink={on ? 1 : ink}>{text!}</Text>}</Spot>
        ) : <View style={{ marginTop: pt(X.over) }}><Text ink={ink}>{text ?? ''}</Text></View>}
      </Late>
      {t?.oldSince && <W size={X.size} high={X.line} weight="500" style={{ marginTop: pt(S.over), color: white(ink) }}>{`The movie database doesn't answer right now. This is from ${date(t.oldSince.slice(0, 10))}.`}</W>}
    </View>
  );
}
/** How white it is changes softly, because the light of the picture is known a moment after the page. */
const Text = ({ ink, children }: { ink: number; children: string }) => <Animated.View style={{ opacity: ink, transitionProperty: 'opacity', transitionDuration: 300 }}><W size={X.size} high={X.line} weight="500" numberOfLines={X.lines}>{children}</W></Animated.View>;
/** The line over the buttons: the year, how long it is, and what the file has. Behind that, where Apple has nothing, one quiet sentence: whether it can be watched, where somebody stopped, and if it isn't here, how it stands. */
function Over({ of: t, known }: { of: TitleView | undefined; known: Known }) {
  const here = !!t && held(t), ask = useTitleAsk(known.id, true), play = usePlayTitle(known.id, here), carry = useCarryOn(), can = !!t && answered(ask) && (!here || (answered(play) && answered(carry))), lies = !!useContext(AtRight), series = known.kind === 'series' || t?.kind === 'series', n = t ? real(t).length : 0, minutes = (t ?? known).minutes;
  const facts = [t ? years(t) : known.year && String(known.year), series ? n && many(n, 'season') : minutes && length(minutes)], [early] = useState(!can);
  if (!t && !facts.some(Boolean)) return <Quiet><Said wide={250} high={S.line} style={{ marginTop: pt(S.over) }} /></Quiet>;
  return <Facts id={known.id} over={S.over} wide={lies ? F.card : F.wide} of={facts} signs={t ? signsOf({ ...t, age: null }) : []}>{can && <Comes now={!early}><Stands of={t!} lies={lies} /></Comes>}</Facts>;
}
function Stands({ of: t, lies }: { of: TitleView; /** On a card: two lines at most. Large text has one more */ lies: boolean }) {
  const large = useWindowDimensions().fontScale > 1, me = usePerson(), here = held(t), asks = useTitleAsk(t.id, true), ask = asked(asks, useReach() === 'gone'), play = usePlayTitle(t.id, here).data, going = useCarryOn().data?.find((c) => c.titleId === t.id), l = lineOf(t, me, { ask, play, going }), ink = l.tone ? ART[l.tone] : undefined, rest = white(useStrong()(Math.max(S.ink, usePageLight(t.id).words))),
    // It couldn't ask, so it isn't looking for it either
    says = !here && !t.request && !ask && answered(asks) && me.role !== 'viewer' ? CANT : l.rest;
  return (
    <View accessible={!l.steps} accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: pt(6) }}>
      {l.icon && <Sign name={l.icon as SignName} size={16} color={ink} />}
      <W size={S.size} high={S.line} weight="500" numberOfLines={lies ? (large ? 3 : 2) : undefined} style={{ color: rest, flexShrink: 1 }}><W size={S.size} high={S.line} weight="600" style={{ color: ink ?? '#fff' }}>{l.head.replace(/(eason|pisode) (?=\d)/g, '$1\u00a0')}</W>{says ? ` ${says}` : ''}</W>
    </View>
  );
}
/** Somebody asked for it: the five frames, at the right of the buttons and as high as they are. */
function Steps({ of: t }: { of: TitleView }) {
  const me = usePerson(), ask = useTitleAsk(t.id, true).data, large = useWindowDimensions().fontScale > 1;
  return t.request && lineOf(t, me, { ask }).steps ? <View style={{ marginTop: pt(-3), marginLeft: pt(S.steps.before), width: pt(S.steps.wide * (large ? 1.1 : 1)) }}><Five of={t.request} big small /></View> : null;
}

/** One line: words with dots between them, then small signs, and what follows them. What a card knew already stands first, and what comes after it doesn't move it. */
function Facts({ id, over, wide, of: parts, signs, children }: { id: string; over: number; wide: number; of: (string | null | 0 | undefined)[]; signs: SmallSign[]; children?: ReactNode }) {
  const all = parts.filter((x): x is string => !!x), [sure] = useState(all.length), [bare] = useState(!signs.length), [end, setEnd] = useState(0), [far, setFar] = useState(0), [late] = useState(!children), large = useWindowDimensions().fontScale > 1, light = usePageLight(id), ink = useStrong()(Math.max(TITLE.signs.ink, light.words));
  // Every part brings the dot before it, and the one that begins a line stands outside of what is seen: large text needs two lines, and no dot stays alone there
  const row = { flexDirection: 'row', alignItems: 'center', /* Not 100%: a year that stands alone would be measured without its dot, and break */ maxWidth: pt(F.words + F.dot) } as const, to = Math.max(end, far), long = wide > TITLE.wide && to > pt(TITLE.wide + 8), dark = long ? light.beside((SIDE + to) / pt(960)) : 0, most = long ? OVER_FILM.beside((SIDE + to) / pt(960)) : 0, film = useContext(Moving)?.film, seen = useAnimatedStyle(() => ({ opacity: dark + Math.max(0, most - dark) * (film ? film.value : 0) })), small = signs.length > 0 && <View onLayout={({ nativeEvent: { layout: l } }) => setEnd(l.x + l.width)} style={{ flexShrink: 1 }}><SmallSigns of={signs} size={SMALL} ink={white(ink)} /></View>;
  return (
    <View style={{ width: pt(wide), marginTop: pt(over), flexDirection: 'row', flexWrap: large || !children ? 'wrap' : 'nowrap', alignItems: children ? 'flex-start' : 'center', columnGap: pt(large && children ? 10 + S.before : 10), rowGap: pt(5) }}>
      {long && (dark > 0 || film) && <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: pt(TITLE.wide - BESIDE.before), width: to + pt(BESIDE.after + BESIDE.before - TITLE.wide), top: pt(-BESIDE.high), bottom: pt(-BESIDE.high) }, seen]}><Beside long={to / pt(1) - TITLE.wide} /></Animated.View>}
      {all.length > 0 && <View style={{ maxWidth: pt(F.words), flexShrink: children ? 0 : 1, overflow: 'hidden' }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginLeft: pt(-F.dot) }}>{all.map((text, i) => { const one = <><W size={F.size} high={F.line} weight="500" center accessible={false} style={{ width: pt(F.dot) }}>·</W><View style={{ flexShrink: 1 }}><W size={F.size} high={F.line} weight="500">{text}</W></View></>; return i >= sure ? <Comes key={i} style={row}>{one}</Comes> : <View key={i} style={row}>{one}</View>; })}</View></View>}
      {small && <View style={children ? { height: pt(F.line) * (large ? SMALL.most! : 1), justifyContent: 'center' } : { flexShrink: 1 }}>{bare ? <Comes style={{ flexShrink: 1 }}>{small}</Comes> : small}</View>}
      {children && <View onLayout={({ nativeEvent: { layout: l } }) => setFar(l.x + l.width)} style={[{ flexShrink: 1, /* Large text begins a line of its own, and that one stands under the others */ marginLeft: pt(!large && (all.length || small) ? S.before : 0) }]}>{large ? children : <Lines late={late}>{children}</Lines>}</View>}
    </View>
  );
}
/** A sentence that may need a second line. The last one stands where a single one would, clear of the buttons, and what is over it goes up by as much as that needs: softly, when the sentence comes after the page. late: it does. */
function Lines({ late, children }: { late: boolean; children: ReactNode }) {
  const calm = useCalm(), [holds, setHolds] = useState(late), to = useRef(pt(S.line)), tall = useSharedValue(pt(S.line)), box = useAnimatedStyle(() => ({ height: holds ? tall.value : 'auto' }));
  const size = (h: number) => {
    if (Math.abs(h - to.current) >= 1) { to.current = h; tall.value = holds ? withTiming(h, { duration: calm ? 0 : FOLDS, easing: SOFT, reduceMotion: FADES }) : h; }
    setHolds(true);
  };
  // Text that may have only so many lines takes no more of them than it is given room for
  return <Animated.View style={box}><View style={holds && { minHeight: pt(6 * S.line) }}><View onLayout={(e) => size(e.nativeEvent.layout.height)}>{children}</View></View></Animated.View>;
}
/** At the right, down to the line the buttons stand on: what others think of it, who is in it, and who directed a movie. */
function Aside({ of: t }: { of: TitleView }) {
  const large = useWindowDimensions().fontScale > 1, ink = useStrong()(Math.max(large ? 0.9 : X.ink, usePageLight(t.id).scores)), folk = folkOf(t), lines = large ? 4 : 3;
  return (
    <>
      {/* The names of the scores stand highest, where a white film is brightest. They are so white from the start, so nothing changes its colour when it begins */}
      {t.scores.length > 0 && <Scores of={t.scores} ink={t.glimpse ? Math.max(ink, OVER_FILM.scores + 0.03) : ink} />}
      {folk.length > 0 && <View style={{ marginTop: t.scores.length ? pt(ON.over) : 0 }}>{folk.map((x) => <W key={x.head} size={F.size} high={F.line} weight="500" numberOfLines={lines} style={{ color: '#fff' }}><W size={F.size} high={F.line} weight="500" style={{ color: white(ink) }}>{`${x.head} `}</W>{x.names}</W>)}</View>}
    </>
  );
}
/** Dark behind it, for a bright picture. */
function Behind({ id }: { id: string }) {
  const light = usePageLight(id).aside, /* Large text reaches up to where the picture is still bright */ large = useWindowDimensions().fontScale > 1, aside = large ? 1 : light, film = useContext(Moving)?.film, seen = useAnimatedStyle(() => ({ opacity: aside + (1 - aside) * (film ? film.value : 0) }));
  return aside > 0 || film ? <Animated.View style={[{ position: 'absolute', left: pt(-BESIDES.side), right: pt(-BESIDES.side), top: pt(-BESIDES.high * (large ? 1.6 : 1)), bottom: pt(-BESIDES.high) }, seen]}><Besides /></Animated.View> : null;
}
/** A number is never made into another one. */
function Scores({ of: all, ink }: { of: Score[]; ink: number }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: pt(ON.between) }}>{all.map((s) => { const x = score(s); return <W key={s.from} size={F.size} high={F.line} weight="500" accessibilityLabel={x.aloud} style={{ color: white(ink) }}><W size={F.size} high={F.line} weight="600" num style={{ color: '#fff' }}>{x.value}</W>{` ${x.name}`}</W>; })}</View>;
}

/** The large button is there from the start and stays while its words change, so the focus never falls out of the page. Right beside it the small ones, as high as it is: a sign in a circle. Only the chosen one says below it what it does, and the room for that is always there. */
function Acts({ of: todo, onMain, id, t }: { of: ReturnType<typeof useTodo>; onMain: (v: Place) => void; id: string; t: TitleView | undefined }) {
  const { main, small, more, part: far, waits } = todo, room = useContext(InRoom), early = useRef(waits).current, late = (key: string, b: ReactNode) => <Comes key={key} now={!early}>{b}</Comes>, menu = useRef<ComponentRef<typeof View>>(null), big = main ?? (waits ? { key: 'wait', label: ' ', say: 'One moment', busy: true, onPress: () => {} } as Deed : null);
  const play = big?.key === 'watch' ? big.onPress : undefined;
  return (
    <>
      <View collapsable={false} {...LINE} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: pt(TITLE.buttons.between), marginTop: pt(TITLE.buttons.over), height: pt(TITLE.buttons.high) }}>
        {big && <View key="main"><B ref={onMain} first main over icon={big.icon} busy={big.busy} label={big.say ?? big.label} onPress={big.onPress} onPlay={play}>{big.label}</B><Fold open={far > 0}><View style={{ marginTop: pt(9), marginHorizontal: pt(20) }}><Far at={far} ground="rgba(255,255,255,.32)" /></View></Fold></View>}
        {small.map((x, i) => late(x.key, <Small ref={!big && !i ? onMain : undefined} first={!big && !i} of={x} />))}
        {more.length > 0 && late('more', <Small ref={menu} of={{ key: 'more', label: 'More', icon: 'more', onPress: () => openMore(() => menu.current, id, t?.name ?? '') }} />)}
        {t && <Steps of={t} />}
        {/* It is as wide as nothing, and knows where the buttons end */}
        <View pointerEvents="none" onLayout={({ nativeEvent: { layout: l } }) => { if (room) frame.buttons(room, SIDE + l.x); }} />
      </View>
    </>
  );
}
function Small({ of: x, first, ref }: { of: Deed; first?: boolean; ref?: ((v: Place) => void) | { current: Place } }) {
  // White is only what is chosen. One that is on says so with its sign
  return (
    <Spot ref={ref as never} look="round" first={first} round={pt(16.5)} label={x.say ?? x.label} state={{ busy: !!x.busy, ...(x.on === undefined ? {} : { selected: x.on }) }} onPress={x.busy ? () => {} : x.onPress} ground={DIM} edge={HEM} style={{ width: pt(33), height: pt(54) }} inner={{ width: pt(33), height: pt(33), alignItems: 'center', justifyContent: 'center' }}
      under={(on) => <Lower on={on} by={3} quick style={{ position: 'absolute', top: pt(36), /* Wider than the button, so no word is cut off */ left: pt(-73.5), width: pt(180) }}><Animated.View style={{ opacity: on ? 1 : 0, transitionProperty: 'opacity', /* It goes before the next one is there: two words side by side can be too wide */ transitionDuration: on ? 160 : 70, transitionTimingFunction: 'ease' }}><W size={11.5} high={15} weight="700" center numberOfLines={1} style={{ color: '#fff' }}>{x.label}</W></Animated.View></Lower>}>
      <Within of={x} />
    </Spot>
  );
}
function Within({ of: x }: { of: Deed }) {
  const ink = useOn() ? '#111316' : '#fff';
  if (x.busy) return <ActivityIndicator size="small" color={ink} />;
  if (!x.icon) return null;
  if (x.on === undefined) return <Sign name={x.icon} size={KNOB.size} bold={KNOB.bold} color={ink} />;
  // Both signs lie on each other, and one becomes the other
  const either = (on: boolean) => ({ position: 'absolute', opacity: on === x.on ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 160 }) as const;
  return <><Animated.View style={either(false)}><Sign name={x.icon} size={KNOB.size} bold={KNOB.bold} color={ink} /></Animated.View><Animated.View style={either(true)}>{x.icon === 'check' ? <Sign name="ticked" size={KNOB.size + 2} color={ink} /> : <Sign name={x.icon} size={KNOB.size} bold={KNOB.bold} color={ink} solid />}</Animated.View></>;
}
