import { useEffect, useRef, useState } from 'react';
import { setOptions, hide } from 'expo-splash-screen';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';
import { queries, useMe } from '@/api/client';
import { DEVICE } from '@/api/device';
import { TIMES } from '@/api/lost';
import { useWay } from '@/api/reach';
import { useSession } from '@/api/session';
import { FADES } from '@/kit/soft';
import { px, useCalm, useDark } from '@/look';
import { useNow, type Now } from '@/lost/about';
import { tell, useFlow } from '@/lost/flow';
import { Speaks } from '@/lost/Speaks';
import { opened } from './after';
import { HEAD, INK } from './drawing';

/** As wide as the picture on the splash screen: imageWidth in app.config.ts, 160 on a phone and on an Android TV, 320 on an Apple TV */
const WIDE = DEVICE.tv ? px(320) : 160;
/** The square of 120 with the head as large and as low in it as in that picture */
const BOX = [60 - 60 / HEAD.size, 60 - (60 + HEAD.down) / HEAD.size, 120 / HEAD.size, 120 / HEAD.size].join(' ');
/** How long the page may still ask for what is on it before the halves go apart. Then it opens with what it has. LATER: the same, counted from when movo answered. */
const PATIENCE = 600, LATER = 350, SETTLED = 70;
const APART = { duration: 560, easing: Easing.bezier(0.6, 0, 0.35, 1) }, OPENS = { duration: 620, easing: Easing.bezier(0.3, 0, 0.15, 1) }, AFTER = 130, CLOSES = { duration: 420, easing: Easing.bezier(0.3, 0, 0.15, 1) }, LIFTS = { duration: 500, easing: Easing.bezier(0.3, 0, 0.15, 1) };

// The system shows the same picture until ours is there. A cross-fade between the two would only make it thinner for a moment
setOptions({ duration: 0, fade: false });
const born = Date.now();
/** Whoever comes back to the app finds it as they left it: once it is open, it stays open. */
let done = false;

/**
 * The two halves of the head go apart, and the first page is between them, as in prototype/logo.html (166). It lies over everything and begins with the picture of the splash screen, in the same place and size.
 * It never holds the page back: the page is built behind it, and it opens as soon as that has what it shows.
 * While movo doesn't answer, the same picture stays where it is and speaks (src/lost), as in prototype/reconnect.html. So there is no second kind of page for waiting. When somebody goes to a home that doesn't answer, the halves close again.
 */
export function Opening() {
  const { base, now, moving } = useSession(), person = useMe(false).data?.person, { lost } = useWay(), waits = useFlow((f) => f.waits), to = useFlow((f) => f.to), reads = useFlow((f) => f.reads > 0), aside = useFlow((f) => f.aside), covered = useFlow((f) => !!f.sheet), dark = useDark(), calm = useCalm(), { width } = useWindowDimensions(), ink = INK[dark ? 'dark' : 'light'];
  /** shut: the head is there. apart: it opens. open: the app is free */
  const [is, setIs] = useState<'shut' | 'apart' | 'open'>(done ? 'open' : 'shut'), drawn = useRef(false), needs = moving || reads || (!!base && !!now && !person);
  const halves = useSharedValue(0), page = useSharedValue(0), nose = useSharedValue(1), all = useSharedValue(1), lift = useSharedValue(0), shift = useSharedValue(0), lean = useSharedValue(0), words = useSharedValue(1);
  const far = width / 2 + WIDE / 2, half = width / 2 + 2;
  const left = useAnimatedStyle(() => ({ transform: [{ translateX: -far * halves.value }] })), right = useAnimatedStyle(() => ({ transform: [{ translateX: far * halves.value }] }));
  const one = useAnimatedStyle(() => ({ transform: [{ translateX: -half * page.value }] })), two = useAnimatedStyle(() => ({ transform: [{ translateX: half * page.value }] }));
  const tip = useAnimatedStyle(() => ({ transform: [{ scale: nose.value }] })), whole = useAnimatedStyle(() => ({ opacity: all.value })), dog = useAnimatedStyle(() => ({ transform: [{ translateX: -shift.value }, { translateY: -lift.value }, { rotate: `${lean.value}deg` }] })), fade = useAnimatedStyle(() => ({ opacity: words.value }));

  useEffect(() => { if (done) hide(); }, []);
  // Ready: nothing has been asked for a moment. One answer often brings the next question, first who is here and then what is on Home
  useEffect(() => {
    if (is !== 'shut' || needs) return;
    let calmed: ReturnType<typeof setTimeout> | undefined;
    const go = () => { stop(); hide(); setIs('apart'); }, look = () => { if (queries.isFetching()) { clearTimeout(calmed); calmed = undefined; } else calmed ??= setTimeout(go, SETTLED); };
    const latest = setTimeout(go, Math.max(LATER, PATIENCE - (Date.now() - born))), quiet = queries.getQueryCache().subscribe(look), stop = () => { clearTimeout(latest); clearTimeout(calmed); quiet(); };
    look();
    return stop;
  }, [is, needs]);
  useEffect(() => {
    if (is !== 'apart') return;
    done = true;
    const away = () => { setIs('open'); tell({ to: null }); lift.value = shift.value = 0; opened(); }, last = (ok?: boolean) => { 'worklet'; if (ok) scheduleOnRN(away); };
    if (calm) { all.value = withTiming(0, { duration: 300, ...FADES }, last); return; }
    words.value = withTiming(0, { duration: 170 }); lean.value = withTiming(0, { duration: 200 }); shift.value = withTiming(0, { duration: 300 });
    halves.value = withTiming(1, APART);
    nose.value = withTiming(0, { duration: 220 });
    page.value = withDelay(AFTER, withTiming(1, OPENS, last));
  }, [is]);
  // Another home, and it doesn't answer at once: the same door closes. Whoever has chosen it out of the ways sees that right away
  useEffect(() => {
    if (is !== 'open' || !(to || (waits && lost))) return;
    const t = setTimeout(() => {
      words.value = 1; lean.value = 0; all.value = calm ? 0 : 1; halves.value = page.value = calm ? 0 : 1; nose.value = calm ? 1 : 0;
      setIs('shut');
      if (calm) all.value = withTiming(1, { duration: 260, ...FADES }); else { halves.value = withTiming(0, CLOSES); page.value = withTiming(0, CLOSES); nose.value = withTiming(1, CLOSES); }
    }, to ? 0 : Math.max(0, TIMES.SAY - (Date.now() - lost!.from)));
    return () => clearTimeout(t);
  }, [is, !!to, waits && !!lost]);

  const now_ = useNow(), kept = useRef<Now | null>(null), speaks = is === 'shut' && needs && !!now_ && now_.phase !== 'mark', busy = speaks && now_.trying && !calm, steady = now_?.phase === 'rest';
  if (now_) kept.current = now_; else if (is === 'open') kept.current = null;
  // It tilts its head while movo tries, and stands still while movo waits
  useEffect(() => {
    if (!busy) return;
    let again: ReturnType<typeof setTimeout> | undefined;
    const ease = { easing: Easing.bezier(0.4, 0, 0.2, 1), reduceMotion: ReduceMotion.System }, look = () => { lean.value = withSequence(withTiming(-8, { duration: 510, ...ease }), withDelay(750, withTiming(6, { duration: 540, ...ease })), withDelay(600, withTiming(0, { duration: 600, ...ease }))); if (!steady) again = setTimeout(look, 3700); };
    look();
    return () => clearTimeout(again);
  }, [busy, steady]);
  useEffect(() => () => cancelAnimation(lean), []);
  if (is === 'open' || aside) return null;

  /** Two frames later it is on the glass, and the system's picture may go */
  const there = () => { if (drawn.current) return; drawn.current = true; requestAnimationFrame(() => requestAnimationFrame(hide)); };
  const part = (d: string, fill: string) => <Svg width={WIDE} height={WIDE} viewBox={BOX}><Path d={d} fill={fill} /></Svg>;
  const said = kept.current && kept.current.phase !== 'mark' ? kept.current : null;
  return (
    <Animated.View onLayout={there} pointerEvents={is === 'apart' ? 'none' : 'auto'} accessibilityViewIsModal={speaks} accessibilityElementsHidden={!speaks} importantForAccessibility={speaks && !covered ? 'yes' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, whole]}>
      {/* The ground is two halves too. They lie over each other by a point, so no line of the page shows in the middle */}
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, right: '50%', marginRight: -1, backgroundColor: ink.ground }, one]} />
      <Animated.View style={[{ position: 'absolute', right: 0, top: 0, bottom: 0, left: '50%', marginLeft: -1, backgroundColor: ink.ground }, two]} />
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <Animated.View style={[{ width: WIDE, height: WIDE, transformOrigin: NOSE_AT }, dog]}>
          <Animated.View style={[StyleSheet.absoluteFill, left]}>{part(HEAD.left, ink.fur)}</Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, right]}>{part(HEAD.right, ink.fur)}</Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: NOSE_AT }, tip]}>{part(HEAD.nose, ink.nose)}</Animated.View>
        </Animated.View>
      </View>
      {said && <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, fade]}><Speaks of={said} lift={lift} onLift={(up, left = 0) => { lift.value = calm ? up : withTiming(up, LIFTS); shift.value = calm ? left : withTiming(left, LIFTS); }} /></Animated.View>}
    </Animated.View>
  );
}
/** The nose gets smaller where it is and not towards the middle of the head: 88 of the 120 is its middle */
const NOSE_AT = `50% ${Math.round((50 + ((88 - 60) * HEAD.size + HEAD.down) / 1.2) * 10) / 10}%`;
