import { usePathname } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, TVFocusGuideView, useTVEventHandler, View } from 'react-native';
import Animated, { FadeIn, Keyframe } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { useGlass } from './Clear';
import { fingerSays, goesDown, heard, holding, isArrow, last, slides, type Pan, type Says } from './focus';
import { frame, Leaving, Sheeted, useFrame, type Over } from './keep';
import { FADES, LEAVES } from './move';
import { C, pt } from './pt';
import { Going, GOES } from './Quiet';
import { Side } from './Side';

/** The menu over all pages, and everything that lies over that. Goes around the pages. */
export function Frame({ children }: { children: ReactNode }) {
  useTVEventHandler((e) => { if (e.eventType === 'pan') { slides(e.body as Pan); return; } if (e.eventType === 'finger') { fingerSays(e.body as unknown as Says); return; } if (isArrow(e.eventType)) last.went = Date.now(); if (e.eventType !== 'focus' && e.eventType !== 'blur') heard(); if (e.eventKeyAction === 0) goesDown(); holding(e.eventType, e.eventKeyAction !== 1); });
  return <View style={{ flex: 1, backgroundColor: C.ground }}><Behind>{children}</Behind><Side /><Overs /></View>;
}
/** The pages. TalkBack would go on reading them while the menu or a sheet lies over them. VoiceOver knows it from what lies on top. collapsable: without it the view would only be made then, and the page put into it anew, without its focus. */
function Behind({ children }: { children: ReactNode }) {
  const under = useFrame((n) => !!n.menu || n.over.length > 0);
  return <View collapsable={false} style={{ flex: 1 }} importantForAccessibility={under ? 'no-hide-descendants' : 'auto'}>{children}</View>;
}

const SINKS = new Keyframe({ 0: { opacity: 1, transform: [{ translateY: 0 }] }, 100: { opacity: 0, transform: [{ translateY: pt(12) }] } }).duration(LEAVES);
/** Sheets and questions. What lies under them can't be reached. */
export function Overs() {
  const all = useFrame((n) => n.over), calm = useCalm(), path = usePathname(), was = useRef(path);
  useEffect(() => { if (was.current !== path) { was.current = path; frame.clear(); } }, [path]);
  // A menu of glass fades by itself, so it stays until it has done that. Nothing in it counts any more, and the focus is free
  const clear = useGlass(), before = useRef(all), out = useRef<Over[]>([]), [, draw] = useState(0);
  if (before.current !== all) { if (clear) out.current = [...out.current, ...before.current.filter((o) => o.light && !all.includes(o))]; before.current = all; }
  useEffect(() => { if (!out.current.length) return; const t = setTimeout(() => { out.current = []; draw((n) => n + 1); }, LEAVES + 30); return () => clearTimeout(t); }, [all]);
  // One list for both, so that a menu that goes is still the same one
  return [...out.current.map((o) => ({ o, gone: true })), ...all.map((o) => ({ o, gone: false }))].map(({ o, gone }, i, l) => (
    <Sheeted key={o.key} value={o.key}><TVFocusGuideView trapFocusUp={!gone} trapFocusDown={!gone} trapFocusLeft={!gone} trapFocusRight={!gone} pointerEvents={gone ? 'none' : 'auto'} accessibilityElementsHidden={gone} accessibilityViewIsModal={!gone} importantForAccessibility={gone || i < l.length - 1 ? 'no-hide-descendants' : 'yes'} style={StyleSheet.absoluteFill}>
      <Animated.View entering={FadeIn.duration(180).reduceMotion(FADES)} exiting={GOES} style={StyleSheet.absoluteFill}><Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: o.light ? 'rgba(0,0,0,.3)' : 'rgba(0,0,0,.56)', opacity: gone ? 0 : 1, transitionProperty: 'opacity', transitionDuration: LEAVES }]} /></Animated.View>
      {/* What is in it goes the way it came, and quicker */}
      <Animated.View pointerEvents="box-none" exiting={calm || o.light ? GOES : SINKS} style={StyleSheet.absoluteFill}><Going value={gone}><Leaving value={gone}>{o.draw()}</Leaving></Going></Animated.View>
    </TVFocusGuideView></Sheeted>
  ));
}
