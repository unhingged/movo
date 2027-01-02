import { useFocusEffect, useNavigation, usePathname, useRouter } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import Animated, { LayoutAnimationConfig, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useScrollOffset, useSharedValue, withTiming, type AnimatedRef, type SharedValue, type AnimatedStyle } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { FlatList, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { BackView } from '../../../modules/couch';
import { usePlaying } from '../play/now';
import { pageBack } from './first';
import { END, LINE } from './focus';
import { frame, InRoom, RoomState, useFrame } from './keep';
import { Glow, Lit } from './Glow';
import { Ground } from './Ground';
import { Rest } from './Line';
import { FADES, LEAVES } from './move';
import { C, HIGH, pt, SIDE, UNDER } from './pt';
import { Rounds } from './Shade';
import { HEADED, ONTO } from './sizes';
import { Comes, COMES, GOES, Page, Quiet } from './Quiet';
import { Title } from './W';

export interface RoomProps {
  /** Large at the top. On a page that begins with a picture (star) it lies on that, at the same place */
  title?: string;
  /** It begins with a picture, at the very top of the screen */
  star?: boolean;
  /** It lies over another page: no menu, and it begins higher */
  deep?: boolean;
  /** The title whose poster lights the page, and how much */
  light?: string | null;
  much?: number;
  /** How long it takes until the room is lit by another one */
  over?: number;
  /** The page scrolls by itself, in parts */
  still?: boolean;
  /** It fills the screen, also under the title */
  full?: boolean;
  /** A page that is a long list: only what is near is drawn. The children stand over it */
  list?: Listed;
  /** It lies behind the page and stays where it is, like the picture of a title. far: 0 at the start of the page, 1 when it is scrolled (steps) */
  behind?: (far: SharedValue<number>) => ReactNode;
  /** So far the page goes with the first press down, in points of the drawing. `behind` and Rises change as far as it has gone of that, with no clock of their own, and Back goes to the start of the page first */
  steps?: number;
  /** What is chosen stays on the screen, whatever there is to read below it */
  stays?: boolean;
  /** Under the last thing, in points of the drawing */
  ends?: number;
  /** It lies over the page and stays where it is */
  aside?: ReactNode;
  /** movo hasn't answered yet: the places of what will stand here, in their shape (Quiet.tsx). What comes instead of them fades in */
  quiet?: ReactNode;
  /** What the page lies on, where that isn't the soft ground of the others (Ground.tsx). A page with a picture behind it lies on the dark */
  ground?: string;
  /** It lies in the window of a large card (large.tsx), which has the ground, the light and the picture. It comes up when the card is opened, and not by itself */
  card?: { state: RoomState; far: SharedValue<number> };
  /** What the page knows about itself, when it needs that too */
  state?: RoomState;
  /** How much of everything that scrolls is seen: a film behind it can have the whole screen */
  words?: SharedValue<number>;
  children?: ReactNode;
}
export interface Listed { rows: unknown[]; of: (row: never, i: number) => string; draw: (row: never, i: number) => ReactNode; /** Between two rows, in points of the drawing */ gap: number; after?: ReactNode; /** The end is near, so more is needed */ end?: () => void; /** Which list this is. When it becomes another one, the rows go and the new ones come */ turn?: string; /** The other one is still on its way */ busy?: boolean }

/** How far the page is scrolled, in points of the screen, for what moves with it at a speed of its own. Only where a page begins with a picture. */
export const Far = createContext<SharedValue<number> | null>(null);
/** So far what stands at the right of a page has to go, while the page lies in a large card (large.tsx). In points of the screen */
export const AtRight = createContext<SharedValue<number> | null>(null);
/** The same as a part of the first step down, 0 to 1. Only on a page that has one (steps). */
const Gone = createContext<SharedValue<number> | null>(null);
/** How far the page has gone of its first step, 0 to 1. null: it has none. */
export const useGone = () => useContext(Gone);
/** The first row of such a page stands here after that step, from the top of the screen to its pictures. 0: it isn't the first one. */
export const Leads = createContext(0);
/** What isn't there in the first view and comes with the scrolling: the name of the first row, or the seasons. Anywhere else it is simply there. */
export function Rises({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const gone = useGone(), leads = useContext(Leads) > 0, seen = useAnimatedStyle(() => ({ opacity: leads && gone ? gone.value : 1 }));
  return <Animated.View collapsable={false} style={[style, seen]}>{children}</Animated.View>;
}
/** What this page does with Back before an Apple TV closes it: it goes to its start, or opens the menu. Home isn't closed by the TV, and on an Android TV Side.tsx does all of it. */
function BackHere({ of: here }: { of: RoomState }) {
  const router = useRouter(), home = usePathname() === '/', plays = !!usePlaying(), does = useFrame((n) => pageBack({ mine: frame.room === here, deep: n.deep, tops: n.tops, away: n.away, menu: !!n.menu, over: n.over.length, plays })), at = useRef<{ heard: () => Promise<void> }>(null);
  // It takes one press and leaves the next one to the TV, so for the next thing it is a new one
  return BackView && !(home && !here.deep) && <BackView key={does} ref={at} on={!!does} onBack={() => { void at.current?.heard(); if (does === 'start' && frame.start()) return; if (here.deep) router.back(); else frame.opens('back'); }} />;
}
function Sees({ at, children }: { at: SharedValue<number>; children: ReactNode }) { const seen = useAnimatedStyle(() => ({ opacity: at.value })); return <Animated.View style={[{ flex: 1 }, seen]}>{children}</Animated.View>; }
function Dims({ at, children }: { at: SharedValue<number>; children: ReactNode }) { const seen = useAnimatedStyle(() => ({ opacity: at.value })); return <Animated.View style={seen}>{children}</Animated.View>; }
/** It says how far the page around it is scrolled. In here, because a long list and a page that stands still have nothing to follow. */
function Follows({ of, at, far, steps }: { of: AnimatedRef<Animated.ScrollView>; at: SharedValue<number>; /** Part of the first step */ far?: SharedValue<number>; steps: number }) {
  useScrollOffset(of, at);
  useAnimatedReaction(() => Math.max(0, Math.min(1, at.value / steps)), (is) => { if (far) far.value = is; });
  return null;
}

/** What scrolls in a long list. The list needs to know it, and so does what moves with it at a speed of its own. */
function Scrolls({ into, ref, ...rest }: ScrollViewProps & { into: AnimatedRef<Animated.ScrollView>; ref?: Ref<ScrollView> }) {
  const both = useCallback((v: ScrollView | null) => { into(v as never); if (typeof ref === 'function') ref(v); else if (ref) ref.current = v; }, [into, ref]);
  return <Animated.ScrollView {...rest as object} ref={both as never} />;
}

/** A page of the TV: the light of a poster, and over it what one can scroll. The menu lies over all pages (Side.tsx). */
export function Room({ title, star, deep, light, much = 0.42, over, still, full, list, behind, steps, stays, ends = 56, aside, quiet, ground, card, state, words, children }: RoomProps) {
  const room = useRef<RoomState>(null);
  room.current ??= card?.state ?? state ?? new RoomState(!!deep);
  const here = room.current, own = useSharedValue(0), far = card?.far ?? own, soft = !ground && !behind && !card, under = ground ?? (soft ? UNDER : C.ground);
  here.stays = !!stays; here.tops = !!steps;
  useFocusEffect(useCallback(() => {
    if (!card && !here.covered) frame.enter(here);
  }, [here]));
  const nav = useNavigation();
  useEffect(() => (card ? undefined : nav.addListener('transitionEnd' as never, ((e: { data?: { closing?: boolean } }) => { if (e.data?.closing) frame.hides(here); }) as never)), [nav, here]);
  // Only what somebody waited for fades in, and once. What is drawn later in a long list is simply there
  const waited = useRef(false), came = useRef(0);
  if (quiet) { waited.current = true; came.current = 0; } else if (waited.current && !came.current) came.current = Date.now();
  const late = waited.current && Date.now() - came.current < 500, body = quiet ? <Quiet key="quiet" page>{quiet}</Quiet> : waited.current ? <Page key="body">{children}</Page> : <Comes key="body" now>{children}</Comes>;
  const all = <>{title && !star && <View style={{ paddingHorizontal: SIDE, paddingBottom: pt(deep ? HEADED.after : 16) }}>{deep ? <Title size={HEADED.size} high={HEADED.line} tight={-0.02} accessibilityRole="header" numberOfLines={1}>{title}</Title> : <Title size={28.5} high={33} tight={-0.04} accessibilityRole="header" numberOfLines={1}>{title}</Title>}</View>}<View style={{ paddingHorizontal: SIDE }}>{body}</View>{title && star && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: pt(ONTO.high), paddingTop: pt(HEADED.top), paddingHorizontal: SIDE }}><Rounds of={[ONTO.dark]} style={StyleSheet.absoluteFill} /><Title size={HEADED.size} high={HEADED.line} tight={-0.02} accessibilityRole="header" numberOfLines={1} style={{ color: '#fff' }}>{title}</Title></View>}</>;
  const scroll = {
    showsVerticalScrollIndicator: false, contentInsetAdjustmentBehavior: 'never' as const, snapToAlignment: 'item' as never, snapToItemPadding: pt(12), scrollEventThrottle: 16, removeClippedSubviews: false,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { here.far = e.nativeEvent.contentOffset.y; here.scrolls(); const away = e.nativeEvent.contentOffset.y > pt(30); if (away !== here.away) frame.scrolled(here, away); }, onContentSizeChange: (_w: number, h: number) => { here.most = Math.max(0, h - pt(HIGH)); here.scrolls(); },
    contentContainerStyle: { paddingTop: star ? 0 : pt(deep ? (title ? HEADED.top : 44) : 76), paddingBottom: pt(ends) },
  };
  const seen = useSharedValue(1), turned = useRef(list?.turn), waits = useRef(false);
  useEffect(() => {
    if (turned.current === undefined || list?.turn === undefined) { turned.current = list?.turn; return; }
    if (list.busy) seen.value = withTiming(0.12, { duration: LEAVES, reduceMotion: FADES });
    else if (turned.current !== list.turn || waits.current) { if (!waits.current) seen.value = 0.12; seen.value = withTiming(1, { duration: 240, reduceMotion: FADES }); turned.current = list.turn; }
    waits.current = !!list.busy;
  }, [list?.turn, list?.busy]);
  const scrolls = useAnimatedRef<Animated.ScrollView>(), moved = useSharedValue(0);
  const page = still ? <View style={{ flex: 1, paddingTop: star ? 0 : pt(deep ? (title ? HEADED.top : 44) : 76) }}>{all}</View>
    : list ? <FlatList ref={(v) => { here.halts = v ? (on) => v.setNativeProps({ scrollEnabled: !on }) : null; here.jump = v ? (y) => v.scrollToOffset({ offset: y, animated: false }) : null; here.glides = v ? () => v.scrollToOffset({ offset: 0, animated: true }) : null; }} {...scroll} renderScrollComponent={star ? (p) => <Scrolls {...p} into={scrolls} /> : undefined} data={list.rows as never[]} keyExtractor={list.of} initialNumToRender={4} windowSize={7} onEndReachedThreshold={1.5} onEndReached={list.end} ListHeaderComponent={star ? <><Follows of={scrolls} at={moved} steps={pt(1)} />{all}</> : all} ListFooterComponent={list.after ? <View style={{ paddingHorizontal: SIDE }}>{list.after}</View> : undefined}
      renderItem={({ item, index }) => <View {...END} style={{ paddingHorizontal: SIDE, marginTop: index ? pt(list.gap) : 0 }}><Dims at={seen}><Comes now={!late}>{list.draw(item, index)}</Comes></Dims></View>} />
    : <Animated.ScrollView ref={(v: ComponentRef<typeof ScrollView> | null) => { scrolls(v as never); here.rolls = v && scrolls; here.halts = v ? (on) => v.setNativeProps({ scrollEnabled: !on }) : null; here.to = v ? (y) => v.scrollTo({ y, animated: true }) : null; here.jump = v ? (y) => v.scrollTo({ y, animated: false }) : null; }} {...scroll}><Follows of={scrolls} at={moved} far={steps ? far : undefined} steps={pt(steps ?? 1)} />{all}</Animated.ScrollView>;
  // A page that is left goes as a whole: nothing in it says goodbye by itself
  return (
    <InRoom value={here}><Far value={moved}><Gone value={steps ? far : null}><LayoutAnimationConfig skipExiting>
      <Lit of={light} much={much} ground={under}>
        <View ref={(v) => { here.box = v; }} {...LINE} style={{ flex: 1, backgroundColor: card ? undefined : under }}>
          {soft && <Ground />}
          {!card && <Glow of={light} much={much} ground={under} over={over} />}
          {behind?.(far)}
          {full ? <>{children}{title && <View pointerEvents="none" style={{ position: 'absolute', left: SIDE, right: SIDE, top: pt(HEADED.top) }}><Title size={HEADED.size} high={HEADED.line} tight={-0.02} accessibilityRole="header" numberOfLines={1} style={{ textShadowColor: 'rgba(0,0,0,.8)', textShadowRadius: pt(18), textShadowOffset: { width: 0, height: pt(2) } }}>{title}</Title></View>}</> : words ? <Sees at={words}>{page}</Sees> : page}
          {aside}
          {(steps || !deep) && !card && <BackHere of={here} />}
        </View>
      </Lit>
    </LayoutAnimationConfig></Gone></Far></InRoom>
  );
}

/** What comes to a calm place when the focus is in it. top: the page goes back to its start for it. pictures: where they are in it, from its upper edge, and how high. Then their middle comes to the middle of the screen, whatever stands over and under them; without it the middle of all of it. */
export function Block({ top, pictures: p, style, children }: { top?: boolean; pictures?: { above: number; high: number }; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const leads = useContext(Leads);
  if (top) return <Top style={style}>{children}</Top>;
  // In the first row the lettering of the page decides. What stands over its pictures reaches up into the first view, where nobody sees it yet
  return <View collapsable={false} {...(p ? { scrollSnapOffset: pt((leads || HIGH / 2 - p.high / 2) - p.above) } : { scrollSnapAlign: 'center' as const })} style={[style, !!leads && !!p && { marginTop: pt(-p.above) }]}>{children}</View>;
}
function Top({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  // Where it is on a page that isn't scrolled: there it comes back to
  const room = useContext(InRoom), box = useRef<ComponentRef<typeof View>>(null), [y, setY] = useState(0), look = () => box.current?.measureInWindow((_x, at) => setY(Math.max(0, Math.round(at + (room?.far ?? 0)))));
  return <View ref={box} collapsable={false} onLayout={look} scrollSnapOffset={y} style={style}>{children}</View>;
}

/** How far below the top of the screen the part begins that scrolls. A place in it counts from there. */
const Above = createContext(0);
/** The same for one line of a list or a cover of many: as long as it can be seen well, the page stays where it is. */
export function Calm({ at, style, children }: { /** Where it comes to when it has to move, from the top in points of the drawing. Without it a little above the middle */ at?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const room = useContext(InRoom), over = useContext(Above), box = useRef<ComponentRef<typeof View>>(null), [stay, setStay] = useState<number>();
  const look = () => box.current?.measureInWindow((_x, y, _w, h) => setStay(y > pt(70) && y + h < pt(HIGH - 70) ? y : undefined));
  useEffect(() => room?.hear((still) => { if (still) look(); else setStay(undefined); }), [room]);
  return <View ref={box} collapsable={false} onLayout={look} {...(stay === undefined ? (at === undefined ? { scrollSnapAlign: 'center' as const } : { scrollSnapOffset: pt(at) }) : { scrollSnapOffset: stay - over })} style={style}>{children}</View>;
}

/** A part of a page that scrolls by itself. The empty rest below what is in it leads to the last thing, so nobody gets stuck beside it. */
export function Pane({ left, width, top, begins, children }: { /** All in points of the drawing */ left: number; width: number; top: number; /** From its upper edge to the first thing */ begins: number; children: ReactNode }) {
  const room = useContext(InRoom), out = 16;
  return (
    <Animated.View entering={COMES} exiting={GOES} style={{ position: 'absolute', left: pt(left - out), width: pt(width + 2 * out), top: pt(top), bottom: 0, overflow: 'hidden' }}>
      <ScrollView showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never" snapToAlignment={'item' as never} {...{ snapToItemPadding: pt(12) }} scrollEventThrottle={16} removeClippedSubviews={false} onScroll={() => room?.scrolls()} onContentSizeChange={() => room?.scrolls()} contentContainerStyle={{ flexGrow: 1 }}>
        <Rest style={{ paddingTop: pt(begins), paddingHorizontal: pt(out), paddingBottom: pt(40) }}><Above value={pt(top)}>{children}</Above></Rest>
      </ScrollView>
    </Animated.View>
  );
}
