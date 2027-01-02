import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from 'expo-router';
import { memo, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { art } from '../api/client';
import { mix, useCalm, useColours, veil } from '../look';
import { MIXES } from './mixes';
import { waves, type Three } from '../phone/find/colour';

/* The pictures of an empty page on a phone and a tablet, with the numbers of prototype/demo/empty.css: the round room of covers, the film in lines, and a short strip of it.
   They show what the world watches this week and are only decoration, so a screen reader doesn't hear of them. */

const PLACES = 12, HIDDEN = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' } as const;
/** With fewer covers they hang far apart, and the places between them stay grey. */
export const placesOf = (ids: string[]) => { const n = Math.min(ids.length, PLACES); return Array.from({ length: PLACES }, (_, i) => ((i * n) % PLACES < n ? ids[Math.floor((i * n) / PLACES)]! : '')); };

/** Once around in so many milliseconds, from 0 to 1. It goes on where it was, stands on a screen nobody sees, and with less movement. */
function useRound(ms: number) {
  const at = useSharedValue(0), calm = useCalm(), here = useIsFocused();
  useEffect(() => {
    if (calm || !here) return;
    at.value %= 1;
    at.value = withRepeat(withTiming(at.value + 1, { duration: ms, easing: Easing.linear }), -1);
    return () => cancelAnimation(at);
  }, [at, calm, here, ms]);
  return at;
}

// ---------- The round room ----------

const FAR = 3.8, BACK = 2.87, RADIUS = 3.04, EYE = 90, REST = 26, STEP = 15;
/** Seen from inside a ring of 24 covers. low: the ring under the words, half a round ahead, so what is above isn't below. high: the room there is for it. unit: how many points one point of the drawing is, 2 on a TV. into: what the covers go out into, where that isn't the ground of the app. */
export const Ring = memo(function Ring({ ids, low, high, width: screen, grey, unit = 1, into }: { ids: string[]; low?: boolean; high: number; width: number; grey?: boolean; unit?: number; into?: string }) {
  const own = useColours().ground, ground = into ?? own, at = useRound(240_000), h = Math.max(80 * unit, Math.min(340 * unit, high * 0.8)), width = Math.min(screen, h * 12), clear = veil(ground, 0);
  // The first angle at which a cover is past the edge
  const past = useMemo(() => { for (let a = 0; a < 75; a++) { const r = (a * Math.PI) / 180, near = 1 + (RADIUS * Math.cos(r) - BACK) / FAR; if (((RADIUS * Math.sin(r) - Math.cos(r) / 3) * h) / near > width / 2) return a + 2; } return 75; }, [h, width]);
  if (high < 60 * unit) return <View style={{ height: high }} />;
  return (
    <View {...HIDDEN} style={{ height: high, width, alignSelf: 'center' }}>
      {Array.from({ length: 24 }, (_, i) => <Cover key={i} id={ids[(i + (low ? 6 : 0)) % PLACES]!} angle={i * STEP} {...{ at, h, past, low, grey, unit }} left={width / 2 - h / 3} top={low ? REST * unit : high - REST * unit - h} />)}
      {(['left', 'right'] as const).map((side) => <LinearGradient key={side} colors={[ground, clear]} start={{ x: side === 'left' ? 0 : 1, y: 0 }} end={{ x: side === 'left' ? 1 : 0, y: 0 }} style={{ position: 'absolute', top: -30 * unit, bottom: -30 * unit, [side]: 0, width: width * 0.12 }} />)}
      {!low && <LinearGradient colors={[ground, clear]} style={{ position: 'absolute', left: 0, right: 0, top: -24 * unit, height: 68 * unit }} />}
    </View>
  );
});

interface CoverProps { id: string; angle: number; at: SharedValue<number>; h: number; past: number; left: number; top: number; low?: boolean; grey?: boolean; unit: number }
/** Where a cover is now, from -180 to 180. In front of the eye it is 0. */
const at180 = (angle: number, at: number) => { 'worklet'; return ((((angle - at * 360) % 360) + 540) % 360) - 180; };
/** Its own middle lies on the eye's, up or down by this much. low: under it. */
const away = (low: boolean | undefined, h: number, unit: number) => (low ? 1 : -1) * ((EYE + REST) * unit + h / 2);
const round = (h: number) => ({ width: h / 1.5, height: h, borderRadius: h * 0.052, overflow: 'hidden', isolation: 'isolate' }) as const;
const Flat = memo(function Flat({ id, angle, at, h, past, left, top, low, grey, unit }: CoverProps) {
  const dy = away(low, h, unit), d = FAR * h;
  // The place on the ring, seen by an eye that is lower than the upper ring and higher than the lower one: everything in one matrix, so nothing depends on the order
  const place = useAnimatedStyle(() => {
    const a = at180(angle, at.value);
    if (Math.abs(a) > past) return { opacity: 0, transform: [{ matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] };
    const r = (a * Math.PI) / 180, sin = Math.sin(r), cos = Math.cos(r), off = (BACK - RADIUS * cos) * h, w = 1 - off / d;
    return { opacity: 1, transform: [{ matrix: [cos / w, ((-dy / d) * sin) / w, 0, sin / d / w, 0, 1 / w, 0, 0, 0, 0, 1, 0, (-RADIUS * h * sin) / w, ((dy / d) * off) / w, 0, 1] }] };
  });
  return <Animated.View style={[{ position: 'absolute', left, top }, round(h), place]}><Face id={id} h={h} grey={grey} /></Animated.View>;
});
/** The same picture for Android. It takes a matrix apart and loses the slant, but it can turn a view around its middle: so a plane stands at the height of the eye and turns, and the cover lies in it, moved and scaled until the eye sees the same. */
const Turned = memo(function Turned({ id, angle, at, h, past, left, top, low, grey, unit }: CoverProps) {
  const dy = away(low, h, unit), d = FAR * h;
  const plane = useAnimatedStyle(() => { const a = at180(angle, at.value), here = Math.abs(a) <= past; return { opacity: here ? 1 : 0, transform: [{ perspective: d }, { rotateY: `${here ? a : 0}deg` }] }; });
  const inside = useAnimatedStyle(() => { const a = at180(angle, at.value), r = Math.abs(a) <= past ? (a * Math.PI) / 180 : 0, k = FAR / (FAR - BACK + RADIUS / Math.cos(r)); return { transform: [{ translateX: -k * RADIUS * h * Math.tan(r) }, { translateY: k * dy }, { scale: k }] }; });
  return <Animated.View collapsable={false} style={[{ position: 'absolute', left, top: top - dy, width: h / 1.5, height: h }, plane]}><Animated.View style={[round(h), inside]}><Face id={id} h={h} grey={grey} /></Animated.View></Animated.View>;
});
const Cover = Platform.OS === 'android' ? Turned : Flat;
const Face = memo(function Face({ id, h, grey }: { id: string; h: number; grey?: boolean }) {
  const c = useColours();
  return (
    <>
      <LinearGradient colors={[mix(c.label, c.ground, 0.16), mix(c.label, c.ground, 0.08)]} style={StyleSheet.absoluteFill} />
      {!!id && <Image source={art(`/art/door/${encodeURIComponent(id)}`)} contentFit="cover" transition={900} style={StyleSheet.absoluteFill} />}
      {/* Takes the colour out of the cover. The iPhone ignores filter: grayscale */}
      {grey && MIXES && <View style={[StyleSheet.absoluteFill, { backgroundColor: '#808080', mixBlendMode: 'saturation' }]} />}
      <View style={[StyleSheet.absoluteFill, { borderRadius: h * 0.052, borderWidth: 1, borderColor: c.fill2 }]} />
    </>
  );
});

// ---------- The film in lines ----------

/* 72 lines: every cover is three of its own columns of colour, twice, each time others. Below them the same lines in grey */
const WIDE = [15, 9, 21, 7, 12, 18, 6, 14, 10, 24, 8, 13], COLUMN = [20, 46, 70, 32, 58, 11], SHADES = [5, 7, 9, 12, 14, 17, 19, 22, 25, 28], TALL = 10;
let sum = 0;
const LINES = Array.from({ length: 72 }, (_, i) => { const wide = WIDE[(i * 5) % 12]!; sum += wide; return { wide: wide * 3, of: Math.floor(i / 3) % PLACES, x: COLUMN[(i % 3) + (i < 36 ? 0 : 3)]!, shade: SHADES[(i * 7) % 10]! / 100 }; });
/** So many points across the bitmap. On the screen it is half as long */
const LONG = sum * 3;

/** A bitmap of all lines. It begins with its lowest row, blue comes first, and a row is as long as a multiple of four. */
function bitmap(tall: number, colour: (line: (typeof LINES)[number], y: number) => Three): string {
  const row = Math.ceil((LONG * 3) / 4) * 4, bytes: number[] = [], head = [0x42, 0x4d, 54 + row * tall, 0, 54, 40, LONG, tall], long = [1, 1, 4, 4, 4, 4, 4, 4];
  head.forEach((n, i) => { for (let k = 0; k < long[i]!; k++) bytes.push((n >> (8 * k)) & 255); });
  bytes.push(1, 0, 24, 0, ...Array<number>(24).fill(0));
  for (let y = tall - 1; y >= 0; y--) { for (const l of LINES) { const [r, g, b] = colour(l, y); for (let k = 0; k < l.wide; k++) bytes.push(b, g, r); } for (let k = LONG * 3; k < row; k++) bytes.push(0); }
  let text = '';
  for (let i = 0; i < bytes.length; i += 3000) text += String.fromCharCode(...bytes.slice(i, i + 3000));
  return `data:image/bmp;base64,${btoa(text)}`;
}
const rgb = (colour: string) => colour.match(/\d+/g)!.slice(0, 3).map(Number) as Three;

/** The six columns of a cover, ten colours from top to bottom each. An app can't read single points of a picture, so they come from its blurhash. One cover after the other: asked for several at once, expo-image mixes them up. */
const columns = new Map<string, Map<number, Three[]>>();
const films = new Map<string, string>();
async function film(ids: string[]): Promise<string | null> {
  const of = ids.join(' '), old = films.get(of);
  if (old) return old;
  for (const id of new Set(ids)) {
    if (!id || columns.has(id)) continue;
    try {
      const ref = await Image.loadAsync(art(`/art/door/${encodeURIComponent(id)}`), { maxWidth: 96, maxHeight: 144 }), hash = await Image.generateBlurhashAsync(ref, [9, 9]), px = hash && waves(hash, 30, TALL);
      if (px) columns.set(id, new Map(COLUMN.map((x) => [x, Array.from({ length: TALL }, (_, y) => px[y * 30 + Math.floor(x / 3)]!)])));
    } catch { /* Its lines stay grey */ }
  }
  if (!ids.some((id) => columns.has(id))) return null;
  const all = bitmap(TALL, (l, y) => columns.get(ids[l.of]!)?.get(l.x)?.[y] ?? [128, 128, 128]);
  films.set(of, all);
  return all;
}

/** short: half as long and still, for filters, searches and windows, which people meet many times a day. into: as for the ring. */
export const Film = memo(function Film({ ids, high, width, short, into }: { ids: string[]; high: number; width: number; short?: boolean; into?: string }) {
  const c = useColours(), ground = into ?? c.ground, of = ids.join(' '), [lines, setLines] = useState(() => films.get(of)), at = useRound(87_500), long = short ? LONG / 4 : LONG / 2, clear = veil(ground, 0), edge = short ? 0.3 : 0.16;
  const grey = useMemo(() => bitmap(1, (l) => rgb(mix(c.label, ground, l.shade))), [c.label, ground]), going = useAnimatedStyle(() => ({ transform: [{ translateX: short ? 0 : -((at.value % 1) * long) }] }));
  useEffect(() => {
    let here = true;
    if (of.trim()) void film(of.split(' ')).then((x) => { if (here && x) setLines(x); });
    return () => { here = false; };
  }, [of]);
  return (
    <View {...HIDDEN} style={{ height: high, width, alignSelf: 'center', overflow: 'hidden' }}>
      <Animated.View style={[{ flexDirection: 'row', width: long * (short ? 1 : 2), height: high }, going]}>
        {(short ? [0] : [0, 1]).map((i) => <View key={i} style={{ width: long, height: high }}><Image source={grey} contentFit="fill" style={StyleSheet.absoluteFill} />{lines && <Image source={lines} contentFit="fill" transition={900} style={StyleSheet.absoluteFill} />}</View>)}
      </Animated.View>
      <LinearGradient colors={[ground, clear, clear, ground]} locations={[0, edge, 1 - edge, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    </View>
  );
});
