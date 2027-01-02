import { usePathname } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, Platform, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { Icon, T, useCalm, useDark, useLarge } from '../look';
import { useLittleToast } from '../player/little';
import { coatOf, Floats, type Lit } from './Glass';
import { Press } from './Press';
import { placeOf, useTold } from './sayat';
import type { Shown } from './says';
import { says, useSaid } from './talk';

/* The one small message on a phone and on a tablet, with the measures of prototype/player/messages/pill.css. What it says and how long is in says.ts, where it stands in sayat.ts. On a TV: Pill.tv.tsx. */

const IN = 250, OUT = 160, SWAP = 180, EASE = Easing.bezier(0.2, 0.8, 0.2, 1), DROID = Platform.OS === 'android';
/** The sheets of an iPhone lie over the whole app, so a message that comes while one is open has a layer of its own above it. A screen reader doesn't look into that one, but it hears every message anyway. */
const Above = ({ on, children }: { on: boolean; children: ReactNode }) => (on ? <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>{children}</FullWindowOverlay> : children);
/** On the page of the search its field stands on top of the keyboard. So much it takes: the iPhone's own, and movo's bar on an Android phone */
const FIELD = DROID ? 67 : 57;
/** How high the keyboard stands, also when it was there first. An iPhone says it before it comes, so the message goes along with it. */
function useTyping() {
  const [high, set] = useState(() => (Keyboard.isVisible() ? Keyboard.metrics()?.height ?? 0 : 0));
  useEffect(() => {
    const on = Keyboard.addListener(DROID ? 'keyboardDidShow' : 'keyboardWillShow', (e) => set(e.endCoordinates.height)), off = Keyboard.addListener(DROID ? 'keyboardDidHide' : 'keyboardWillHide', () => set(0));
    return () => { on.remove(); off.remove(); };
  }, []);
  return high;
}

export function Pill() {
  const now = useSaid(), [shown, setShown] = useState<Shown | null>(null), sheet = usePathname().startsWith('/sheet/') && Platform.OS === 'ios', [above, setAbove] = useState(false), said = now ?? shown;
  useEffect(() => {
    if (now) { if (!shown) setAbove(sheet); setShown(now); return; }
    const t = setTimeout(() => setShown(null), OUT + 40);
    return () => clearTimeout(t);
  }, [now]);
  return said && <Above on={above}><One said={said} seen={!!now} /></Above>;
}

function One({ said, seen }: { said: Shown; seen: boolean }) {
  const calm = useCalm(), dark = useDark(), big = useLarge(), { width, fontScale } = useWindowDimensions(), { bottom } = useSafeAreaInsets(), { film, side, over, dark: player } = useTold(), little = useLittleToast(), typing = useTyping(), search = usePathname() === '/search' && width < 700, keys = typing && typing + (DROID ? bottom : 0) /* Android counts the keyboard without the line under it */ + (search ? FIELD : 0), lit: Lit = film ? 'film' : dark || player ? 'dark' : 'light', c = coatOf(lit);
  const at = film ?? placeOf({ droid: DROID, pad: side > 0 || (width >= 700 && !little), inset: bottom, side: player ? 0 : side /* The player covers the list at the side too */, little, keys, over }), from = at.edge === 'top' ? -12 : 12, go = useSharedValue(0), pressed = useRef(0);
  useEffect(() => { go.value = withTiming(seen ? 1 : 0, { duration: seen ? IN : OUT, easing: seen ? EASE : Easing.in(Easing.quad), reduceMotion: ReduceMotion.Never }); }, [seen]);
  const moves = useAnimatedStyle(() => ({ transform: [{ translateY: calm ? 0 : (1 - go.value) * (seen ? from : from / 2) }] })), fades = useAnimatedStyle(() => ({ opacity: go.value }));
  // Another message is wider or narrower: its ground grows to that, while the words change. The first one has its size at once
  const wide = useSharedValue(0), high = useSharedValue(0), sized = useRef(false), size = ({ nativeEvent: { layout: l } }: LayoutChangeEvent) => {
    const to = (n: number) => (sized.current && !calm ? withTiming(n, { duration: IN, easing: EASE }) : n);
    wide.value = to(l.width); high.value = to(l.height); sized.current = true;
  }, grows = useAnimatedStyle(() => ({ width: wide.value, height: high.value }));
  const does = said.act ?? said.opens, press = () => { if (pressed.current === said.n) return; if (said.act) pressed.current = said.n; says.press(); };
  const button = said.act && (
    <Press key="act" label={said.act.says} round={18} onPress={press} onFocus={() => says.hold(true)} onBlur={() => says.hold(false)} slop={{ top: 7, bottom: 7, left: 6, right: 7 }} style={big && { alignSelf: 'stretch' }}>
      {({ pressed: down }) => <View style={{ minHeight: big ? 50 : 36, borderRadius: big ? 25 : 18, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: c.part, opacity: down ? 0.7 : 1 }}><T kind="smallStrong" style={{ color: c.ink, fontWeight: '700' }}>{said.act!.says}</T></View>}
    </Press>
  );
  const words = (
    <View style={{ flexShrink: 1, flexGrow: big ? 1 : 0 }}>
      <T kind="smallStrong" numberOfLines={big ? 5 : 2} style={{ color: c.ink }}>{said.text}</T>
      {!!said.sub && <T kind="tiny" num style={{ color: c.sub, lineHeight: 17, fontWeight: '500' }}>{said.sub}</T>}
    </View>
  );
  const sign = (size: number) => <Icon name={said.sign ?? 'check'} size={size} bold={2.2} color={said.tone ? c[said.tone] : c.ink} />, more = said.opens && <Icon name="next" size={17} bold={2.4} color={c.sub} />;
  // With very large text the button goes under the words, and the sign stands beside their first line
  const inside = big ? (
    <View style={{ gap: 12, paddingVertical: 16, paddingHorizontal: 20 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}><View style={{ height: 20 * fontScale, justifyContent: 'center' }}>{sign(32)}</View>{words}{more && <View style={{ justifyContent: 'center' }}>{more}</View>}</View>
      {button}
    </View>
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingVertical: said.sub ? 6 : 7, paddingLeft: 16, paddingRight: !does ? 20 : said.act ? 7 : 14 }}>
      {sign(20)}{words}{button}{more}
    </View>
  );
  return (
    // Only its button can be pressed. Everything else, and a message without one, lets the press through to what lies under it
    <Animated.View pointerEvents={does && seen ? 'box-none' : 'none'} style={[{ position: 'absolute', left: at.left, right: at.right, [at.edge]: at.y, alignItems: 'center' }, !calm && { transitionProperty: ['bottom', 'top'], transitionDuration: 250, transitionTimingFunction: 'ease-out' }]}>
      <Animated.View pointerEvents="box-none" style={[{ maxWidth: Math.min(big ? Infinity : 460, width - at.left - at.right) }, moves]}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, [at.edge]: 0, alignItems: 'center' }}><Animated.View style={grows}><Floats lit={lit} round={big ? 28 : 25} seen={seen} comes={IN} there={go} /></Animated.View></View>
        <Animated.View pointerEvents="box-none" onLayout={size} style={fades} onPointerEnter={(e) => { if (e.nativeEvent.pointerType === 'mouse') says.hold(true); }} onPointerLeave={(e) => { if (e.nativeEvent.pointerType === 'mouse') says.hold(false); }}>
          <Animated.View key={said.n} pointerEvents="box-none" entering={FadeIn.duration(SWAP).reduceMotion(ReduceMotion.Never)}>
            {said.opens ? <Press label={said.text} hint={said.opens.says} round={25} onPress={press}>{inside}</Press> : inside}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}
