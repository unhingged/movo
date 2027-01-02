import { Stack, useIsFocused, useNavigation, useRootNavigationState } from 'expo-router';
import { useRoute, type NavigationState } from 'expo-router/react-navigation';
import { Image } from 'expo-image';
import { createContext, useCallback, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { Platform, StatusBar, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type StyleProp, useWindowDimensions, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming, type AnimatedStyle } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, G, Image as Picture, LinearGradient as Fade, Mask, Rect, Stop } from 'react-native-svg';
import { art } from '@/api/client';
import { Holds, Poster, useBarOver, useHeld } from '@/kit';
import { coming, FADES } from '@/kit/soft';
import { Blend } from '@/kit/Blend';
import { cover } from '@/kit/opening';
import { InTheDark, OVER, RIM_PAD, Side, Tinted, useCalm, useColours, useDark as useNight, useHeights, usePane, useWide, veil } from '@/look';
import { clock } from '@/phone/parts/clock';
import { tabsOf } from '@/phone/parts/tabs';
import { DEEP } from './colour';
import { deepOf, softOf, useLit } from './lit';
import { isReady, READS, useWidePicture } from './wide';

export interface Pictured { id: string; name: string; hasPoster: boolean; hasBackdrop: boolean }

/** The dark that carries the words on a picture. It has the hue of the poster at one fixed lightness, as in the web app, so white on it keeps 4.5 to 1. */
export const useDeep = (of: Pictured) => { const k = useLit(of.id, of.hasPoster, !of.hasBackdrop); return useHeld(k ? deepOf(k) : DEEP); };
export const OnPicture = ({ children }: { children: ReactNode }) => <OnDark.Provider value><InTheDark><Tinted by={OVER}>{children}</Tinted></InTheDark></OnDark.Provider>;
/** Whether something stands on a picture. */
export const OnDark = createContext(false);

/** What a soft shadow leaves between two places: `edge` is where half of it is left. As many steps as the eye needs. */
const ramp = (deep: string, most: number, from: number, to: number, edge: number, up: boolean) => {
  const steps = Array.from({ length: 9 }, (_, i) => i / 8), left = (y: number) => 1 / (1 + Math.exp(((up ? edge - y : y - edge) / 52) * 1.7));
  return { colors: steps.map((n) => veil(deep, +(most * left(from + (to - from) * n)).toFixed(3))) as [string, string, ...string[]], locations: steps as [number, number, ...number[]] };
};
/** Nothing of it is left at its last place, or a line would show where the picture ends. */
const gone = (r: ReturnType<typeof ramp>) => { const last = Number(/([\d.]+)\)$/.exec(r.colors.at(-1)!)![1]); return { ...r, colors: r.colors.map((c) => c.replace(/([\d.]+)\)$/, (_, n: string) => `${Math.max(0, (+n - last) / (1 - last)).toFixed(3)})`)) as typeof r.colors }; };
/** The words bring their own darkness, wherever they end up and however long they are. First thing in the view that holds them. over, under: how far it reaches past them. foot: what is left under them until the picture ends. */
export function Shade({ of, over, under, foot, most = 0.74 }: { of: Pictured; over: number; under: number; foot: number; most?: number }) {
  const start = Math.max(-104 + under, -104);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -80, right: -80, top: -over - 104, bottom: -foot }}>
      <Toned deep={useDeep(of)}>{(deep) => <><Blend {...ramp(deep, most, 0, 208, 104, true)} style={{ height: 208 }} /><View style={{ flex: 1, backgroundColor: veil(deep, most) }} /><Blend {...gone(ramp(deep, most, start, foot, under, false))} style={{ height: foot - start }} /></>}</Toned>
    </View>
  );
}

/** The same dark on a tablet, soft on all four sides: it lies behind the words only. */
const SOFT: [number, number][] = [[0, 0], [45, 0.06], [80, 0.24], [108, 0.5], [138, 0.78], [175, 0.95], [210, 1]];
export function Soft({ of, lead, wide }: { of: Pictured; lead?: boolean; /** How wide the words may get, when what holds them is wider */ wide?: number }) {
  const deep = useDeep(of), name = useId().replace(/\W/g, ''), [box, setBox] = useState({ w: 0, h: 0 }), { w, h } = box;
  const stops = (all: number) => [...SOFT.map(([at, much]) => [at / all, much] as const), ...[...SOFT].reverse().map(([at, much]) => [1 - at / all, much] as const)].map(([at, much], i) => <Stop key={i} offset={Math.max(0, Math.min(1, at))} stopColor="#fff" stopOpacity={much} />);
  return (
    <View pointerEvents="none" onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setBox((b) => (b.w === width && b.h === height ? b : { w: width, h: height })); }} style={{ position: 'absolute', left: -218, ...(wide ? { width: 218 + wide + 198 } : { right: lead ? -218 : -198 }), top: -180, bottom: lead ? -164 : -84, opacity: lead ? 0.72 : 0.74 }}>
      {w > 0 && (
        <Toned deep={deep}>{(deep) => <Svg width={w} height={h}>
          <Defs>
            <Fade id={`${name}x`} x1={0} y1={0} x2={w} y2={0} gradientUnits="userSpaceOnUse">{stops(w)}</Fade>
            <Fade id={`${name}y`} x1={0} y1={0} x2={0} y2={h} gradientUnits="userSpaceOnUse">{stops(h)}</Fade>
            <Mask id={`${name}a`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={h}><Rect width={w} height={h} fill={`url(#${name}x)`} /></Mask>
            <Mask id={`${name}b`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={h}><Rect width={w} height={h} fill={`url(#${name}y)`} /></Mask>
          </Defs>
          <G mask={`url(#${name}a)`}><Rect width={w} height={h} fill={deep} mask={`url(#${name}b)`} /></G>
        </Svg>}</Toned>
      )}
    </View>
  );
}

/**
 * How dark a picture gets for the words on it, as drawn for the page of a title on a phone: places are points from the top, and how much of the dark lies there. Below the last one it is all dark.
 * pic: how high the wide picture is. melt: without one, where the poster is still whole, where a third of it is left, and where it is gone.
 */
export interface Shades { pic: number; top: [at: number, much: number][]; words: [at: number, much: number][]; melt: [number, number, number] }
/** The heights of the page as drawn, for an iPhone and for a small Android phone with its three buttons. A taller one gets more of the picture, as much as leaves the short text above the tabs. */
export const useDrawn = () => { const { height } = useWindowDimensions(), { bottom } = useSafeAreaInsets(), k = Platform.OS === 'android' ? Math.max(0, Math.min(1, (height - bottom - 799) / 70)) : 1; return (iphone: number, android: number) => Math.round(android + (iphone - android) * k); };
/** After prototype/title/page.css (.tn-top). high: how high the top is at least. */
export function useShades(high: number): Shades {
  const by = useDrawn(), droid = Platform.OS === 'android', pic = Math.min(droid ? 500 : 600, high - FOOT), at = (l: [number, number, number][]) => l.map(([iphone, android, much]) => [droid ? android : iphone, much] as [number, number]);
  return { pic, top: at([[0, 0, 0.6], [70, 60, droid ? 0.32 : 0.36], [150, 120, 0]]), words: [[pic - (droid ? 130 : 150), 0], /* All dark where the picture ends, or its end would be a line */ [pic, 1]], melt: [by(130, 100), by(225, 180), by(285, 235)] };
}
/** So much of the top is left under its last words, and there the picture goes over into the page. */
export const FOOT = 38;
/** The dark of the words on a phone. It comes with them, however much there is to say, and begins a little over the name. White on it keeps 4.5 to 1 on a white picture too. First thing in the view that holds them. */
export function Behind({ of, side }: { of: Pictured; /** From the words to the edge of the screen */ side: number }) {
  const OVER = 150, END = 430;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -side - 20, right: -side - 20, top: -OVER, bottom: 0 }}>
      <Toned deep={useDeep(of)}>{(deep) => { const d = (much: number) => veil(deep, much); return (
        <View style={{ flex: 1, overflow: 'hidden' }}>
          <Blend colors={[d(0), d(0.3), d(0.66), d(0.8), d(0.92), d(1)]} locations={[0, 90 / END, 165 / END, 225 / END, 320 / END, 1]} style={{ height: END }} />
          <View style={{ flex: 1, backgroundColor: deep }} />
        </View>
      ); }}</Toned>
    </View>
  );
}
/** Under the bar, and then behind the words. */
function Dark({ of: s, deep, bar = true }: { of: Shades; deep: string; bar?: boolean }) {
  const end = s.words.at(-1)![0], lay = (l: [number, number][], from = 0) => { const all = l.at(-1)![0] - from; return <Blend colors={l.map(([, much]) => veil(deep, much)) as [string, string]} locations={l.map(([at]) => (at - from) / all) as [number, number]} style={{ position: 'absolute', left: 0, right: 0, top: from, height: all }} />; };
  return <>{bar && lay(s.top)}{lay(s.words, s.words[0]![0])}<View style={{ position: 'absolute', left: 0, right: 0, top: end, bottom: 0, backgroundColor: deep }} /></>;
}

/** No wide picture: the poster at the top, as wide as the phone, and it melts into itself out of focus. fade: from where to where, of its height. */
function Tall({ of: t, high, fade, words, deep, shades, onReady, onGone }: { shades?: Shades; of: Pictured; high: number; fade: [number, number]; words: [number, number]; deep: string; onReady?: () => void; onGone?: () => void }) {
  const { width: w } = useWindowDimensions(), tall = w * 1.5, name = useId().replace(/\W/g, ''), soft = softOf(t.id), at = `url(#${name})`, big = Math.max(w * 1.24 * 1.5, high * 1.24);
  const melts = shades ? [[0, 0], [(shades.melt[1] - shades.melt[0]) / (shades.melt[2] - shades.melt[0]), 0.65], [1, 1]] as const : [[0, 0], [1, 1]] as const, carries = shades ? shades.words.map(([y, much]) => [y / high, much] as const) : [[words[0], 0], [words[1], 0.6], [1, 0.86]] as const;
  return (
    <>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0 }}><Poster id={t.id} title="" quiet none={!t.hasPoster} round={0} onShown={onReady} onMissing={onGone} style={{ width: '100%' }} /></View>
      <Blend colors={['rgba(8,9,11,.5)', 'rgba(8,9,11,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: tall * 0.3 }} />
      <Svg width={w} height={high} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Defs>
          <Fade id={`${name}f`} x1={0} y1={tall * fade[0]} x2={0} y2={tall * fade[1]} gradientUnits="userSpaceOnUse">{melts.map(([y, much]) => <Stop key={y} offset={y} stopColor="#fff" stopOpacity={much} />)}</Fade>
          <Fade id={`${name}w`} x1={0} y1={0} x2={0} y2={high} gradientUnits="userSpaceOnUse">{carries.map(([y, much]) => <Stop key={y} offset={y} stopColor={deep} stopOpacity={much} />)}</Fade>
          <Mask id={name} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={high}><Rect width={w} height={high} fill={`url(#${name}f)`} /></Mask>
        </Defs>
        <G mask={at}>
          <Rect width={w} height={high} fill={deep} />
          {soft && <Picture href={soft} x={(w - big / 1.5) / 2} y={-0.12 * high - (big - high * 1.24) * 0.3} width={big / 1.5} height={big} preserveAspectRatio="none" />}
          <Rect width={w} height={high} fill={`url(#${name}w)`} />
        </G>
      </Svg>
    </>
  );
}

/** What has the colour of a title. When that becomes known only later, the new one comes while the old one goes, and nothing changes in one step. */
function Toned({ deep, children }: { deep: string; children: (deep: string) => ReactNode }): ReactNode {
  const [all, setAll] = useState([deep]), last = all.at(-1);
  if (last !== deep) setAll([...all.filter((x) => x !== deep), deep].slice(-2));
  const gone = useCallback((x: string) => setAll((a) => (a.at(-1) === x ? a : a.filter((y) => y !== x))), []);
  return all.map((x, i) => <Tone key={x} deep={x} on={i === all.length - 1} alone={all.length === 1} gone={gone}>{children}</Tone>);
}
function Tone({ deep, on, alone, gone, children }: { deep: string; on: boolean; alone: boolean; gone: (deep: string) => void; children: (deep: string) => ReactNode }) {
  const seen = useSharedValue(alone ? 1 : 0), style = useAnimatedStyle(() => ({ opacity: seen.value }));
  useEffect(() => { /* The old one waits until the new one is nearly there: with both half gone, the page would shine through for a moment */ if (!on) seen.value = withDelay(240, withTiming(0, { duration: 320, ...FADES }, (end) => { if (end) scheduleOnRN(gone, deep); })); else if (!alone) seen.value = withTiming(1, { duration: 420, ...FADES }); }, [on]);
  return <Animated.View pointerEvents="none" needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, style]}>{children(deep)}</Animated.View>;
}

/** Whether the wide picture is there from the first moment. Then nothing has to stand in for it. */
const useAtOnce = (id: string, wide: boolean) => useState(() => READS && wide && isReady(id))[0];

interface RoomProps {
  of: Pictured; lead?: boolean; high: number;
  /** Another dark than the usual one, for a phone that stands */
  shades?: Shades;
  /** Only the picture moves, inside its frame */
  moves?: StyleProp<AnimatedStyle<ViewStyle>>;
  /** Before every other picture of the page. The small one is enough to begin with, and the sharp one comes over it */
  first?: boolean;
  /** Its picture is drawn, so it can be shown whole */
  onReady?: () => void;
  /** Its picture doesn't come */
  onGone?: () => void;
}
/** The wide picture on an iPhone. It is read before it is shown, and then lies there as it is: whoever holds the page gets it when the page stands. In a box so wide and so high, and at which place of what is left over. */
function Sharp({ id, w, h, place, soft, onReady, onGone }: { id: string; w: number; h: number; place: { left: string; top: string | number }; /** How long it takes to come over what was there, when it wasn't ready */ soft: number; onReady?: () => void; onGone?: () => void }) {
  const has = useWidePicture(id, onGone), { ref, first } = useHeld(has, useContext(Holds) && has.id === id);
  if (!ref) return null;
  const all = cover(ref.width / Math.max(1, ref.height), w, h), at = (x: string | number) => parseFloat(String(x)) / 100;
  return <Animated.View key={id} entering={first || !soft ? undefined : coming(soft)} style={{ position: 'absolute', width: all.width, height: all.height, left: (w - all.width) * at(place.left), top: (h - all.height) * at(place.top) }}><Image source={ref} contentFit="cover" onDisplay={onReady} style={{ flex: 1 }} /></Animated.View>;
}
/** How much wider a picture is than an upright phone, so it can move sideways there without an end coming into sight. */
export const spare = (width: number, high: number) => Math.max(0, high * (16 / 9) - width);
/** The picture that carries the top of a screen, dark enough for white words on it, and gone where the rest begins, over the light of the page. Without a wide one it is the poster. lead: the one on Home. high: how high all of it is at least. */
export function Room({ of: t, lead, high, shades, moves, first = !lead, onReady, onGone }: RoomProps) {
  // On a tablet the picture goes on behind the side list, so everything is counted from the edge of the window
  const wide = useWide(), words = useWords(lead), flat = useFlat(), side = useContext(Side), screen = useWindowDimensions().width, pane = usePane().width, width = side ? screen : pane, /* Where the words end: from there on the picture is clear */ end = Math.min(0.9, side ? (side + RIM_PAD + Math.min(560, lead ? screen * 0.44 : Math.max(500, screen * 0.44))) / width : (words.most + 20) / width), calm = useCalm(), by = useHeights(), deep = useDeep(t), at = encodeURIComponent(t.id), [real, setReal] = useState(high), all = Math.max(high, real), fade = lead ? 96 : shades ? FOOT : 76, tall = shades ? Math.min(shades.pic, all - fade) : lead || wide ? all : Math.min(by(684, 566), all - fade), [from, to] = lead ? [0.36, 0.62] : [0.26, 0.5];
  // Upright, all of the picture is there and not only the part that is seen, so it can drift. Its place at rest is the same
  const early = !!lead && !!first && t.hasBackdrop, place = wide ? { left: '50%' as const, top: '10%' as const } : { left: '60%' as const, top: 0 };
  const more = lead && moves && !wide ? spare(width, tall) : 0, slow = calm || (lead && !early) ? 0 : 320, atOnce = useAtOnce(t.id, t.hasBackdrop), stand = !lead && t.hasBackdrop && t.hasPoster && !atOnce, bare = !t.hasBackdrop && !(wide && t.hasPoster);
  useEffect(() => { if (bare && !t.hasPoster) onReady?.(); }, [bare, t.hasPoster, t.id]);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onLayout={(e) => setReal(Math.round(e.nativeEvent.layout.height))} style={[StyleSheet.absoluteFill, { overflow: 'hidden', left: -side }]}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: fade, overflow: 'hidden' }}>
        <Toned deep={deep}>{(deep) => <View style={{ flex: 1, backgroundColor: deep }} />}</Toned>
        <Animated.View style={[{ height: tall }, shades && { overflow: 'hidden' }, more > 0 && { width: width + more, marginLeft: -more * 0.6 }, moves]}>
          {/* The poster is known from the list one comes from. Out of focus it has the colours of the picture, until that one is here */}
          {stand && <Image source={art(`/art/${at}/poster`)} recyclingKey={t.id} contentFit="cover" contentPosition={{ left: '50%', top: '30%' }} blurRadius={26} cachePolicy="memory-disk" transition={calm ? 0 : 160} style={{ position: 'absolute', left: '-12%', right: '-12%', top: '-12%', bottom: '-12%', opacity: 0.9 }} />}
          {early && <Image source={art(`/art/${at}/backdrop`)} contentFit="cover" contentPosition={place} priority="high" cachePolicy="memory-disk" onDisplay={onReady} style={StyleSheet.absoluteFill} />}
          {t.hasBackdrop && READS ? <Sharp id={t.id} w={more > 0 ? width + more : width} h={tall} place={place} soft={slow} onReady={onReady} onGone={onGone} />
            : t.hasBackdrop ? <Image source={art(`/art/${at}/backdrop?size=large`)} recyclingKey={t.id} contentFit="cover" contentPosition={place} cachePolicy="memory-disk" priority={first ? 'high' : 'normal'} transition={{ duration: slow, skipOnCacheHit: 'memory' }} onDisplay={onReady} onError={onGone} style={StyleSheet.absoluteFill} />
            : wide && <Image source={t.hasPoster ? art(`/art/${at}/poster`) : null} recyclingKey={t.id} contentFit="cover" contentPosition={side ? { left: '50%', top: '30%' } : undefined} blurRadius={side ? 26 : 48} transition={slow} onDisplay={onReady} onError={onGone} style={side ? { position: 'absolute', left: '-12%', right: '-12%', top: '-12%', bottom: '-12%', opacity: 0.9 } : [StyleSheet.absoluteFill, { opacity: 0.8 }]} />}
          {/* While the dark takes another colour, there is less of it for a moment, and the picture would end in a line */}
          {shades && t.hasBackdrop && <Blend colors={[veil(DEEP, 0), DEEP]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 96 }} />}
        </Animated.View>
        <Toned deep={deep}>{(deep) => { const d = (much: number) => veil(deep, much); return (
          <>
            {t.hasBackdrop && !lead && !wide && !shades && <View style={{ height: tall }}><Blend colors={[d(0), d(1)]} locations={[0.7, 1]} style={StyleSheet.absoluteFill} /></View>}
            {!t.hasBackdrop && !wide ? <Tall of={t} high={all} fade={shades ? [shades.melt[0] / (width * 1.5), shades.melt[2] / (width * 1.5)] : lead ? [0.44, 0.7] : [0.34, 0.58]} words={[from, to]} shades={shades} deep={deep} onReady={onReady} onGone={onGone} /> : shades ? <Dark of={shades} deep={deep} /> : <>
            {/* Behind the bar at the top, then behind the words */}
            <Blend colors={side ? [d(0.66), d(0.58), d(0)] : [d(0.68), d(0.56), d(0)]} locations={side ? [0, 0.32, 1] : [0, 0.43, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: side ? 190 : 210 }} />
            {wide && <Blend colors={flat ? (lead ? [d(0.86), d(0.68), d(0.24), d(0)] : /* The round buttons stand beside the main one, so it has to reach past them */ [d(0.86), d(0.74), d(0.3), d(0)]) : side ? [d(0.78), d(0.58), d(0.24), d(0)] : [d(0.8), d(0.6), d(0.24), d(0)]} locations={flat ? (lead ? [0, 0.3, 0.54, 0.76] : [0, 0.5, 0.7, 0.9]) : [0, end * 0.6, end, Math.min(1, end + (0.22 * screen) / width)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />}
            <Blend colors={wide ? [d(0), d(0.76)] : [d(0), d(0.6), d(0.86)]} locations={wide ? [0.46, 1] : [from, to, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: all }} /></>}
            {!shades && <Blend colors={[d(0), d(1)]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 84 }} />}
          </>
        ); }}</Toned>
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: fade }}><Toned deep={deep}>{(deep) => <Blend colors={[deep, veil(deep, 0.78), veil(deep, 0.3), veil(deep, 0)]} locations={[0, 0.32, 0.69, 1]} style={{ flex: 1 }} />}</Toned></View>
    </View>
  );
}

/** A phone on its side: the picture is as high as the screen, and what isn't needed there is left out. */
export function useFlat() { const { width, height } = useWindowDimensions(); return width > height && height < 500; }

/** Whether the picture still lies behind the bar. While it does, the bar is white on it and has no title; then its name comes. */
export function usePicture(height: number, /** Known better: from here on */ from?: number) {
  const [past, setPast] = useState(false), { top } = useSafeAreaInsets(), beside = useContext(Side) > 0, limit = from ?? height - top - (beside ? 124 : /* As drawn for Android: the picture has faded by then */ Platform.OS === 'android' ? 56 : 96);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => setPast(e.nativeEvent.contentOffset.y > limit), [limit]);
  return { past, onScroll };
}
const useUsual = () => { const dark = useNight(); return Platform.OS === 'android' ? (dark ? 'light' as const : 'dark' as const) : 'auto' as const; }; // Android takes "auto" for white
/** For the layout of the tabs, which is always there: when Android turns dark while no picture lies under the clock, nobody else would say its new colour. */
export function useClock() {
  const nav = useNavigation(), usual = useUsual();
  useEffect(() => { if (Platform.OS === 'android' && !clock.white()) nav.setOptions({ statusBarStyle: usual }); }, [nav, usual]);
  // Android takes its own colour again after a turn and after another size of the text. The option above is still the same then, and would do nothing
  const { width, height, fontScale } = useWindowDimensions();
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    // Twice: the phone doesn't always need the same time for that
    const t = [100, 700].map((ms) => setTimeout(() => StatusBar.setBarStyle(clock.white() || usual === 'light' ? 'light-content' : 'dark-content'), ms));
    return () => t.forEach(clearTimeout);
  }, [width, height, fontScale, usual]);
}
/** Whether this page is the one that is seen. On Android also while a sheet lies over it: what is seen above the sheet is still this page. */
function useSeen() {
  const here = useIsFocused(), key = useRoute().key, tabs = tabsOf(useRootNavigationState() as NavigationState | undefined), pile = tabs?.routes[tabs.index ?? 0]?.state, last = pile?.routes[pile.index ?? pile.routes.length - 1]?.key;
  return Platform.OS === 'android' && last ? last === key : here;
}
function useWhiteClock(on: boolean) {
  const nav = useNavigation(), here = useSeen(), white = on && here, usual = useUsual();
  useEffect(() => {
    const me = {}, root = nav.getParent()?.getParent(), set = () => root?.setOptions({ statusBarStyle: clock.white() ? 'light' : usual });
    if (!white) return;
    clock.add(me); set();
    return () => { clock.remove(me); set(); };
  }, [white, nav, usual]);
}

/** How wide the words on a picture may get on a tablet, as in the browser. lead: on Home, where they are fewer. It goes by the screen and not by what the list at its side leaves, or they would change when that opens. */
export function useWords(lead?: boolean) { const { width } = useWindowDimensions(), beside = useContext(Side) > 0, flat = useFlat(); if (beside) return { most: Math.min(lead ? 560 : 600, lead ? width * 0.44 : Math.max(520, width * 0.46)), name: Math.min(440, width * 0.3) }; if (flat) return { most: lead ? width * 0.44 : Math.max(440, width * 0.5), name: Math.min(440, width * (lead ? 0.36 : 0.42)) }; return { most: Math.min(560, lead ? width * 0.44 : Math.max(500, width * 0.44)), name: Math.min(440, width * 0.3) }; }

type Moves = { addListener: (what: 'transitionEnd', does: (e: { data: { closing: boolean } }) => void) => () => void };
/**
 * After a finger led the page above away, iOS 26 draws the soft strip behind the bar 30 points too short, and what scrolls there stands behind the title. It measures again when the bar gets a title that wasn't there.
 * So the title goes for one picture, a moment after the page has come to rest. Right at the end it's too early, and changing its words does nothing.
 */
function useTitle(title: string) {
  const nav = useNavigation() as unknown as Moves, [gone, go] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const off = nav.addListener('transitionEnd', (e) => { clearTimeout(wait); if (!e.data.closing) wait = setTimeout(() => go(true), 200); });
    return () => { clearTimeout(wait); off(); };
  }, [nav]);
  useEffect(() => { if (!gone) return; const back = requestAnimationFrame(() => go(false)); return () => cancelAnimationFrame(back); }, [gone]);
  return gone ? '' : title;
}

/** Goes inside the Page. */
export function OverPicture({ title, past }: { title: string; past: boolean }) {
  const c = useColours(), beside = useContext(Side);
  useWhiteClock(!past);
  useBarOver(title, past);
  const name = useTitle(title);
  if (beside || Platform.OS === 'android') return null;
  return <Stack.Screen options={{ headerTitle: past ? name : '', headerTintColor: past ? c.label : '#ffffff', /* No veil on the picture itself */ scrollEdgeEffects: { top: past ? 'soft' as const : 'hidden' as const } }} />;
}
