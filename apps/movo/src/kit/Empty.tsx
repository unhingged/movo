import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Soft from 'react-native-reanimated';
import { api, art } from '../api/client';
import { DEVICE } from '../api/device';
import type { PosterView } from '../api/types';
import { CORNER, Icon, LIFT, px, T, useCalm, useColours, useDark, veil, type IconName, usePane } from '../look';
import { Tall } from './Bones';
import { MIXES } from './mixes';
import { Film, placesOf, Ring } from './Room';
import { coming } from './soft';
import { useFills } from './fills';

/** The twelve covers of what the world watches this week, which movo keeps for its door. They say nothing about this household, so everybody may see them. */
export const useWall = (again = 60_000) => useQuery({ queryKey: ['door'], queryFn: () => api<PosterView[]>('GET', '/art/door'), retry: false, refetchInterval: (q) => (q.state.data?.length ? false : again) }).data;

interface EmptyProps { icon: IconName; title: string; children?: ReactNode; action?: ReactNode; look?: 'room' | 'grey' | 'film' | 'strip' }

/**
 * A screen with nothing on it, as in prototype/demo/empty.js. look: "room" is the round room of covers, for large screens that are empty at the start, "grey" the same in black and white, for the library,
 * where a colourful cover could pass for one of yours. "film" is the strip of lines, for Downloads. "strip" is a short one that stands still, for filters, searches and windows. Without a look it stays plain:
 * something didn't load, is gone or is locked. The words never wait for a picture, and the pictures are only decoration.
 */
/** An Android phone, where the drawing keeps the words and the button further in */
const HANDY = Platform.OS === 'android' && !DEVICE.tv;
export function Empty(p: EmptyProps) {
  const { icon, title, children, action, look } = p, tv = DEVICE.tv, c = useColours(), dark = useDark();
  if (look && !tv) return look === 'room' || look === 'grey' ? <Room {...p} /> : <Lined {...p} />;
  return (
    <View style={{ /* On a phone it begins at the top, and what follows stands right below it */ flexGrow: tv ? 1 : 0, alignItems: 'center', justifyContent: tv ? 'center' : 'flex-start', paddingVertical: tv ? px(60) : 60, paddingHorizontal: HANDY ? 20 : 0, gap: tv ? px(16) : 6 }}>
      {look ? <Band grey={look === 'grey'} /> : tv ? <Icon name={icon} size={px(72)} tone="label3" bold={1.8} />
        : <View style={{ width: 76, height: 76, borderRadius: CORNER.sign(76, 24), marginBottom: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}><Icon name={icon} size={34} tone="label2" bold={1.6} /></View>}
      <T kind="name" center accessibilityRole="header" style={{ marginTop: 8, maxWidth: tv ? px(1000) : 420 }}>{title}</T>
      {children != null && <T tone="label2" center style={{ maxWidth: tv ? px(900) : 360 }}>{children}</T>}
      {action && <View style={{ marginTop: 14, alignItems: 'center', gap: 10 }}>{action}</View>}
    </View>
  );
}

/** Lines of about the same length, as a browser balances them. */
function Even({ children, most, high }: { children: ReactNode; most: number; high: number }) {
  const [width, setWidth] = useState(0), lines = useRef(0);
  useEffect(() => { lines.current = 0; setWidth(0); }, [children, most]);
  return <T tone="label2" center style={{ maxWidth: width || most, lineHeight: high }} onTextLayout={(e) => {
    const l = e.nativeEvent.lines;
    // A second look only takes back what made a line more
    if (!lines.current) { lines.current = l.length; if (l.length > 1) setWidth(Math.min(most, Math.ceil((l.reduce((n, x) => n + x.width, 0) / l.length) * 1.1))); } else if (l.length > lines.current) setWidth(most);
  }}>{children}</T>;
}

const NONE: string[] = [];
const useCovers = () => { const of = useWall()?.map((x) => x.id).join(' ') ?? ''; return useMemo(() => placesOf(of ? of.split(' ') : NONE), [of]); };

/** The words with a ring of covers above and below them, on what is free between the title and the tabs. */
function Room({ title, children, action, look }: EmptyProps) {
  const ids = useCovers(), { width, height } = usePane(), said = useHeaderHeight(), guess = useRef(said), least = useContext(Tall), /* Until the iPhone has said it */ bar = said === guess.current ? Math.max(said, least) : said, [left, setLeft] = useState(0), [words, setWords] = useState(0), grey = look === 'grey';
  // On an iPhone a list goes on under its bars, so the page says how high it is: up to 118 above the lower edge, as drawn. An Android phone's list ends at the tabs
  const high = Platform.OS === 'ios' ? Math.max(340, height - bar - (width >= 700 ? 100 : 118)) : undefined, /* Worked out where it can be, so the covers don't change their size after everything else */ free = high && words ? Math.max(0, Math.round((high - words) / 2)) : left;
  useFills(!high);
  return (
    <View style={[high ? { height: high } : { flexGrow: 1 }, { marginBottom: -36 }]}>
      <View style={{ flex: 1 }} onLayout={(e) => setLeft(Math.round(e.nativeEvent.layout.height))}>{free > 0 && <Ring ids={ids} high={free} width={width} grey={grey} />}</View>
      <View onLayout={(e) => setWords(e.nativeEvent.layout.height)} style={{ alignItems: 'center', paddingHorizontal: 8 }}>
        <T kind="title" center accessibilityRole="header" style={{ fontSize: 27, lineHeight: 32, marginBottom: 8 }}>{title}</T>
        <Even most={354} high={25}>{children}</Even>
        {action && <View style={{ marginTop: 24, alignItems: 'center', gap: 10 }}>{action}</View>}
      </View>
      <View style={{ flex: 1 }}>{free > 0 && <Ring ids={ids} low high={free} width={width} grey={grey} />}</View>
    </View>
  );
}

/** The words under lines of colour: a long strip that goes by, or a short one that stands still. */
function Lined({ title, children, action, look }: EmptyProps) {
  const ids = useCovers(), { width } = usePane(), short = look === 'strip';
  return (
    <View style={short ? { alignItems: 'center', paddingTop: 40, paddingBottom: 48, gap: 22 } : { alignItems: 'center', paddingTop: 14, paddingBottom: 48, gap: 28 }}>
      <Film ids={ids} short={short} high={short ? 60 : 150} width={short ? Math.min(340, width * 0.84) : width} />
      <View style={{ alignItems: 'center', paddingHorizontal: 8 }}>
        <T kind={short ? 'name' : 'title'} center accessibilityRole="header" style={short ? { marginBottom: 5 } : { fontSize: 27, lineHeight: 32, marginBottom: 8 }}>{title}</T>
        <Even most={354} high={short ? 23 : 25}>{children}</Even>
        {action && <View style={{ marginTop: short ? 16 : 24, alignItems: 'center', gap: 10 }}>{action}</View>}
      </View>
    </View>
  );
}

/** Covers in one long row that goes by, once around in two minutes. It stands with less movement. */
export function Band({ width = DEVICE.tv ? px(172) : 92, dim = 1, grey }: { width?: number; dim?: number; grey?: boolean }) {
  const wall = useWall() ?? [], calm = useCalm(), c = useColours(), at = useRef(new Animated.Value(0)).current, { width: screen } = usePane(), gap = width * 0.12, long = (width + gap) * 12;
  useEffect(() => {
    if (calm) return;
    const go = Animated.loop(Animated.timing(at, { toValue: 1, duration: 120_000, easing: Easing.linear, useNativeDriver: true }));
    go.start();
    return () => go.stop();
  }, [calm]);
  const places = Array.from({ length: Math.ceil(screen / long) * 12 + 12 }, (_, i) => i % 12);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ width: screen, height: width * 1.5, overflow: 'hidden', opacity: dim, marginBottom: 12, isolation: 'isolate' }}>
      <Animated.View style={{ flexDirection: 'row', gap, transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, -long] }) }] }}>
        {places.map((n, i) => <View key={i} style={{ width, height: width * 1.5, borderRadius: width * 0.1, overflow: 'hidden', backgroundColor: c.fill }}>{wall[n] && <Image source={art(`/art/door/${encodeURIComponent(wall[n].id)}`)} contentFit="cover" transition={300} style={StyleSheet.absoluteFill} />}</View>)}
      </Animated.View>
      {/* Takes the colour out of what lies below. The iPhone ignores filter: grayscale */}
      {grey && MIXES && <View style={[StyleSheet.absoluteFill, { backgroundColor: '#808080', mixBlendMode: 'saturation' }]} />}
      <LinearGradient colors={[c.ground, veil(c.ground, 0), veil(c.ground, 0), c.ground]} locations={[0, 0.16, 0.84, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    </View>
  );
}

/** Only after half a second: most answers are there before anybody asks themselves whether one comes. */
export function Waiting({ say = 'Loading' }: { say?: string }) {
  const c = useColours();
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={say} style={{ flexGrow: 1, minHeight: DEVICE.tv ? px(160) : 200, alignItems: 'center', justifyContent: 'center' }}><Soft.View entering={coming(220, 500)}><ActivityIndicator size={DEVICE.tv ? 'large' : 'small'} color={c.label2} /></Soft.View></View>;
}
