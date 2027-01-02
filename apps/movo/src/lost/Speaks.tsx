import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Linking, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, LinearTransition, useAnimatedStyle, withTiming, type EntryAnimationsValues } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../kit/Button';
import { FADES } from '../kit/soft';
import { Icon, T, useCalm, usePad } from '../look';
import type { SpeaksProps } from './about';
import { lookNow } from './go';
import { openWays } from './open';
import { secondsSay, wordsOf, type Main } from './words';
import { useTry } from './try';
import { useWasHere } from './was';

const DROID = Platform.OS === 'android', COMES = { duration: 340, easing: Easing.bezier(0.2, 0.8, 0.3, 1) };
/** Words and buttons come up by a little, and where somebody wants less movement they only fade in. */
const rise = (_: EntryAnimationsValues) => { 'worklet'; return { initialValues: { opacity: 0, transform: [{ translateY: 8 }] }, animations: { opacity: withTiming(1, COMES), transform: [{ translateY: withTiming(0, COMES) }] } }; };
const useComes = () => (useCalm() ? FadeIn.duration(260).reduceMotion(FADES.reduceMotion) : rise);

const LABEL: Record<Exclude<Main, null>, string> = { try: 'Try now', look: 'Look at what was here', address: 'Enter the address', settings: 'Open Settings' };

/** What stands under the head while movo looks for its server: what is going on, and the way out. As in prototype/reconnect.html. */
export function Speaks({ of: x, lift, onLift }: SpeaksProps) {
  const { width, height } = useWindowDimensions(), { top, bottom, right } = useSafeAreaInsets(), pad = usePad(), /* A phone on its side: under the head there is no room for a button */ side = !pad && width > height, comes = useComes(), was = useWasHere(), said = wordsOf(x, was !== null), again = useTry(), gap = DROID ? 18 : 24, low = Math.max(bottom + 8, 20), high = useRef({ words: 0, foot: 0 }), most = useRef(0), /* With larger text a button is higher */ [one, setOne] = useState(50);
  const place = useAnimatedStyle(() => ({ top: height / 2 + 60 + gap - lift.value }));
  // The head stays in the middle, where the system has put it. Only when the words need more room it goes up, once and by as much as they need
  const fit = (what: 'words' | 'foot', h: number) => {
    high.current[what] = h;
    if (side || !high.current.words || !high.current.foot) return;
    const need = Math.min(Math.max(0, Math.ceil(high.current.words + high.current.foot + (pad ? 20 : 0) - (height / 2 - 60 - gap - low))), height / 2 - 126);
    if (need > most.current) { most.current = need; onLift(need); }
  };
  useEffect(() => { most.current = 0; high.current = { words: 0, foot: 0 }; if (side) onLift(0, width / 4); else onLift(0); }, [height, side]);
  useEffect(() => { if (said.title) AccessibilityInfo.announceForAccessibility(`${said.title}. ${said.text}`); }, [said.title]);
  const press = { try: again.go, look: () => void lookNow(), address: () => openWays('address', true), settings: () => void Linking.openSettings() }, main = said.main, trying = again.busy || (x.phase === 'rest' && x.trying && !said.now), now = again.busy || trying ? 'Trying now' : said.now ?? (x.left !== null ? secondsSay(x.left) : null);
  return (
    <Animated.View style={side ? { position: 'absolute', left: width / 2 - 12, right: right, top, bottom: low } : [{ position: 'absolute', left: 0, right: 0, bottom: low }, place]}>
      <ScrollView alwaysBounceVertical={false} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: side ? 'center' : undefined, paddingHorizontal: 24 }}>
        <View onLayout={(e) => fit('words', e.nativeEvent.layout.height)} style={{ width: '100%', maxWidth: 372, minHeight: pad ? undefined : DROID ? 152 : 160 }}>
          <Animated.View key={said.title} entering={comes}>
            <T kind="name" center accessibilityRole="header" accessibilityLiveRegion="polite" style={{ letterSpacing: -0.6 }}>{said.title}</T>
            <T kind={x.phase === 'say' ? 'small' : 'body'} tone="label2" center style={{ marginTop: 6 }}>{said.text}</T>
          </Animated.View>
          <View accessible={!!now} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 22, marginTop: 10, opacity: now ? 1 : 0 }}>
            <Icon name={x.cause === 'start' || (x.left !== null && !trying && !said.now) ? 'clock' : 'refresh'} size={16} tone="label2" bold={2.3} grows />
            <T kind="smallStrong" num style={{ flexShrink: 1 }}>{now ?? ' '}</T>
          </View>
        </View>
        <Animated.View layout={pad ? LinearTransition.duration(340) : undefined} onLayout={(e) => fit('foot', e.nativeEvent.layout.height)} style={{ width: '100%', maxWidth: 354, marginTop: pad ? 20 : side ? 0 : 'auto', paddingTop: 12, gap: 10 }}>
          {/* The place of the main button is kept from the start, so the other one never moves */}
          {main ? <Animated.View key="main" entering={comes}><Button main big wide busy={main === 'try' && again.busy} onPress={press[main]}>{main === 'try' && again.busy ? 'Trying' : LABEL[main]}</Button></Animated.View> : !pad && <View style={{ height: one }} />}
          <Animated.View entering={comes} onLayout={(e) => setOne(e.nativeEvent.layout.height)}><Button big wide onPress={() => openWays('ways')}>Other ways</Button></Animated.View>
        </Animated.View>
      </ScrollView>
    </Animated.View>
  );
}
