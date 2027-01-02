import { useNavigation } from 'expo-router';
import { useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Lights } from '@/kit/Droid';
import { coming, FADES, SOFTLY } from '@/kit/soft';
import { useCalm, useColours, useDark, veil } from '@/look';
import { glows, useLit } from '@/phone/find/lit';

interface LightProps { of: string | null | undefined; much?: number; within?: boolean; /** How long it takes until another title's light is there */ ms?: number; /** How far the page is scrolled, when its light changes in front of somebody */ y?: SharedValue<number> }

/**
 * A poster lights the room: its two strongest colours in three round glows behind everything, as in prototype/demo/kit.css (.light). It stands still while the page scrolls over it.
 * Give it to a page: <Page behind={<Light of={id} much={0.8} />}>. much: 1 on the page of the title, 0.95 Home, 0.8 a page about it, 0.42 a list.
 * With a large title it goes into the page instead (within), anywhere. An iPhone only shrinks the title for something that scrolls and has nothing before it, so there the light is the ground of the screen itself.
 */
export function Light({ of, much = 0.42, within, ms, y }: LightProps) { return within ? <Ground of={of} much={much} ms={ms} y={y} /> : <Glow of={of} much={much} />; }

function Glow({ of: id, much }: { of: LightProps['of']; much: number }) {
  const c = useColours(), dark = useDark(), calm = useCalm(), { width: w, height: h } = useWindowDimensions(), k = useLit(id), name = useId().replace(/\W/g, '');
  if (!k) return null;
  const [one, two] = glows(k, dark, much, c.ground), round = (n: number, x: number, y: number, rx: number, ry: number, colour: string, most = 1) => ({ id: `${name}${n}`, x: x * w, y: y * h, rx: rx * w, ry: ry * h, colour, most });
  // The last one lies on top, so they are drawn from the bottom of the list in kit.css to its top
  const all = [round(3, 0.6, 1.08, 0.6, 0.6, two, 0.55), round(2, 0.96, -0.06, 0.7, 0.9, two), round(1, 0.3, 0.04, 0.74, 0.82, one)];
  return (
    <Animated.View key={id} entering={coming(calm ? 200 : 420)} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', height: h, left: 0, right: 0, top: 0 }}>
      <View style={{ flex: 1, backgroundColor: c.ground }}>
        <Svg width={w} height={h}>
          <Defs>{all.map((g) => <RadialGradient key={g.id} id={g.id} gradientUnits="userSpaceOnUse" cx={g.x} cy={g.y} fx={g.x} fy={g.y} rx={g.rx} ry={g.ry}><Stop offset={0} stopColor={g.colour} stopOpacity={g.most} /><Stop offset={1} stopColor={g.colour} stopOpacity={0} /></RadialGradient>)}</Defs>
          {all.map((g) => <Rect key={g.id} x={0} y={0} width={w} height={h} fill={`url(#${g.id})`} />)}
        </Svg>
      </View>
    </Animated.View>
  );
}

const at = (size: string, place: string, colour: string, most = 1) => `radial-gradient(${size} at ${place}, ${veil(colour, most)} 0%, ${veil(colour, 0)} 100%)`;
/** The same three glows as the background of the screen. When they change, the new ones come over the old ones, never in one step. */
function Ground({ of: id, much, ms = 600, y }: { of: LightProps['of']; much: number; ms?: number; y?: SharedValue<number> }) {
  const c = useColours(), dark = useDark(), calm = useCalm(), nav = useNavigation(), put = useContext(Lights), k = useLit(id), pair = k ? glows(k, dark, much, c.ground) : null, waits = !!id && k === undefined, time = calm ? Math.min(ms, 200) : ms;
  const image = pair ? [at('74% 82%', '30% 4%', pair[0]), at('70% 90%', '96% -6%', pair[1]), at('60% 60%', '60% 108%', pair[1], 0.55)].join(', ') : '', /* What it has while the colours of the next one are still on their way: those of the last one */ last = useRef(image), now = waits ? last.current : image;
  // An Android phone doesn't paint it on the screen itself, so there it is a view of the page (kit/Droid.tsx)
  const lay = useCallback((image: string) => nav.setOptions({ contentStyle: { backgroundColor: c.ground, experimental_backgroundImage: image || undefined } } as never), [nav, c.ground]);
  useEffect(() => { last.current = now; if (put) put(<Glows image={now} ground={c.ground} ms={time} stays />); }, [put, now, c.ground, time]);
  useEffect(() => () => put?.(null), [put]);
  // The ground of an iPhone's screen can't fade, so the new light passes over it and then becomes it
  return put ? null : <Glows image={now} ground={c.ground} ms={time} onWhole={lay} y={y} />;
}

/** Lights in layers: the newest comes over what was there. stays: it is the light itself, and not only the way from one to the next. */
function Glows({ image, ground, ms, stays, onWhole, y }: { image: string; ground: string; ms: number; stays?: boolean; onWhole?: (image: string) => void; y?: SharedValue<number> }) {
  const size = useWindowDimensions(), { height } = size, n = useRef(0), [all, setAll] = useState<{ n: number; image: string; at: string }[]>(() => (stays ? [{ n: 0, image, at: ground }] : [])), was = useRef({ image, ground }), go = useAnimatedStyle(() => ({ transform: [{ translateY: y?.value ?? 0 }] }));
  useEffect(() => {
    const old = was.current; was.current = { image, ground };
    // The first one is there from the start, and light or dark is changed by the device itself
    if (old.image === image || old.ground !== ground) { setAll(stays ? [{ n: ++n.current, image, at: ground }] : []); onWhole?.(image); return; }
    setAll((a) => [...a, { n: ++n.current, image, at: ground }].slice(-3));
  }, [image, ground, onWhole]);
  const whole = useCallback((k: number, image: string) => { onWhole?.(image); setAll((a) => a.filter((x) => x.n >= k)); }, [onWhole]), gone = useCallback((k: number) => setAll((a) => a.filter((x) => x.n !== k)), []);
  if (!all.length) return null;
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[stays ? StyleSheet.absoluteFill : { position: 'absolute', left: 0, right: 0, top: 0, height }, go]}>
      {all.map((x, i) => <Glowing key={x.n} n={x.n} image={x.image} ground={x.at} ms={stays && i === 0 && all.length === 1 && x.n === 0 ? 0 : ms} stays={stays} size={size} last={i === all.length - 1} whole={whole} gone={gone} />)}
    </Animated.View>
  );
}
const FINE = 8;
function Glowing({ n, image, ground, ms, stays, last, size, whole, gone }: { size: { width: number; height: number }; n: number; image: string; ground: string; ms: number; stays?: boolean; last: boolean; whole: (n: number, image: string) => void; gone: (n: number) => void }) {
  const seen = useSharedValue(ms ? 0 : 1), style = useAnimatedStyle(() => ({ opacity: seen.value })), newest = useRef(last);
  newest.current = last;
  const there = useCallback(() => {
    if (!newest.current) return;
    whole(n, image);
    // Under it is the same light now, so nobody sees it go
    if (!stays) seen.value = withDelay(200, withTiming(0, { duration: 200, ...FADES }, (end) => { if (end) scheduleOnRN(gone, n); }), ReduceMotion.Never);
  }, []);
  useEffect(() => { if (ms) seen.value = withTiming(1, { duration: ms, easing: SOFTLY, ...FADES }, (end) => { if (end) scheduleOnRN(there); }); }, []);
  // It is so soft that an eighth of its size is enough. A light as large as the screen, drawn anew, would hold everything that moves for a moment
  const { width: w, height: h } = size;
  return <Animated.View style={[{ position: 'absolute', left: (w - w / FINE) / 2, top: (h - h / FINE) / 2, width: w / FINE, height: h / FINE, transform: [{ scale: FINE * 1.01 }], backgroundColor: ground, experimental_backgroundImage: image || undefined }, style]} />;
}
