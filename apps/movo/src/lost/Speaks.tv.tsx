import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, useTVEventHandler, View } from 'react-native';
import Animated, { Easing, FadeIn, LinearTransition, withTiming, type EntryAnimationsValues } from 'react-native-reanimated';
import { useMe } from '../api/client';
import { FADES } from '../kit/soft';
import { useCalm } from '../look';
import { useBackOver } from '../tv/back';
import { B } from '../tv/stage/B';
import { focusOn, last } from '../tv/stage/focus';
import { Overs } from '../tv/stage/Frame';
import { frame, InRoom, RoomState, useFrame } from '../tv/stage/keep';
import { Even } from '../tv/stage/Nothing';
import { HIGH, pt } from '../tv/stage/pt';
import { Sign } from '../tv/stage/Sign';
import { Title, W } from '../tv/stage/W';
import { openWays } from './open';
import type { SpeaksProps } from './about';
import { secondsSay, wordsOf } from './words';
import { useTry } from './try';

/** The head always goes this much up, so that the words and one row of buttons have room */
const UP = 46;
const COMES = { duration: 340, easing: Easing.bezier(0.2, 0.8, 0.3, 1) }, BY = pt(8);
const rise = (_: EntryAnimationsValues) => { 'worklet'; return { initialValues: { opacity: 0, transform: [{ translateY: BY }] }, animations: { opacity: withTiming(1, COMES), transform: [{ translateY: withTiming(0, COMES) }] } }; };

/** What stands under the head on a TV while movo looks for its server: the same words, and the buttons in one row. Back leaves movo from here, as on every first page. */
export function Speaks({ of: x, onLift }: SpeaksProps) {
  const calm = useCalm(), comes = calm ? FadeIn.duration(260).reduceMotion(FADES.reduceMotion) : rise, said = wordsOf(x, false), again = useTry(), room = useMemo(() => new RoomState(true), []), over = useFrame((f) => f.over.length > 0), went = useMe(false).data?.person, main = useRef<ComponentRef<typeof View>>(null), came = useRef(Date.now());
  useTVEventHandler((e) => { if (e.eventType !== 'focus' && e.eventType !== 'blur') last.pressed = Date.now(); });
  useBackOver(over, () => frame.shut());
  useEffect(() => { onLift(pt(UP)); frame.enter(room); }, [room]);
  useEffect(() => { if (said.title) AccessibilityInfo.announceForAccessibility(`${said.title}. ${said.text}`); }, [said.title]);
  // The main button comes later than the other one. It gets the focus, unless somebody has already gone somewhere
  const first = said.main, /* Both are there from the start, when movo says at once what is wrong */ both = useRef(!!first).current;
  useEffect(() => { if (!first) return; const ts = [40, 380].map((ms) => setTimeout(() => { if (last.pressed < came.current && !frame.busy()) focusOn(main.current); }, ms)); return () => ts.forEach(clearTimeout); }, [first]);
  const trying = again.busy || (x.phase === 'rest' && x.trying && !said.now), now = trying ? 'Trying now' : said.now ?? (x.left !== null ? secondsSay(x.left) : null), press = first === 'address' ? () => openWays('address', true) : again.go;
  return (
    <InRoom value={room}>
      <View importantForAccessibility={over ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={over} style={{ position: 'absolute', left: 0, right: 0, top: pt(HIGH / 2 + 60 + 15 - UP), bottom: pt(36), alignItems: 'center' }}>
        <Animated.View key={said.title} entering={comes} style={{ width: pt(660), alignItems: 'center' }}>
          <Title size={26} high={31} center accessibilityRole="header" accessibilityLiveRegion="polite">{said.title}</Title>
          <Even size={x.phase === 'say' ? 16 : 17} high={x.phase === 'say' ? 22 : 23} top={4} most={/* What a server says itself can be longer */ said.text.length > 170 ? 660 : 500}>{said.text}</Even>
        </Animated.View>
        <View accessible={!!now} style={{ flexDirection: 'row', alignItems: 'center', gap: pt(7), minHeight: pt(22), marginTop: pt(10), opacity: now ? 1 : 0 }}>
          <Sign name={x.cause === 'start' || (x.left !== null && !trying && !said.now) ? 'clock' : 'refresh'} size={17} tone="label2" bold={2.3} />
          <W size={16} high={21} weight="600" num>{now ?? ' '}</W>
        </View>
        {/* Movo has answered: these are on their way out, and the page behind them has the focus */}
        {!went && <View style={{ position: 'absolute', bottom: 0, flexDirection: 'row', gap: pt(16) }}>
          {first && <Animated.View key="main" entering={comes}><B ref={main} main first={both} busy={again.busy} onPress={press}>{first === 'address' ? 'Enter the address' : again.busy ? 'Trying' : 'Try now'}</B></Animated.View>}
          <Animated.View layout={calm ? undefined : LinearTransition.duration(340)} entering={comes}><B first={!both} onPress={() => openWays('ways')}>Other ways</B></Animated.View>
        </View>}
      </View>
      <Overs />
    </InRoom>
  );
}
