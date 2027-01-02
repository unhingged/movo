import { useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useCalm } from '../look';
import { stepOf } from '../tv/stage/aside';
import { useFrame } from '../tv/stage/keep';
import { pt, SIDE, WIDE } from '../tv/stage/pt';
import { Sign } from '../tv/stage/Sign';
import { W } from '../tv/stage/W';
import { coatOf, Floats } from './Glass';
import { useTold } from './sayat';
import type { Shown } from './says';
import { useSaid } from './talk';

/* The one small message on a TV, with the measures of prototype/player/messages/pill.css. It never takes the focus, so it has no button: Undo is on the card that was pressed (tv/stage/undo.ts). What it says and how long is in says.ts. On a phone: Pill.tsx. */

const IN = 250, OUT = 160, SWAP = 180, EASE = Easing.bezier(0.2, 0.8, 0.2, 1), LOW = 30, FAR = 12, c = coatOf('film');

export function Pill() {
  const now = useSaid(), { film, plays } = useTold(), /* Nothing stands over words that say why a film can't go on */ seen = !!now && (!film || plays), edge = film ? 'top' : 'bottom', [shown, setShown] = useState<Shown | null>(null), said = now ?? shown;
  useEffect(() => {
    if (now) { setShown(now); return; }
    const t = setTimeout(() => setShown(null), OUT + 40);
    return () => clearTimeout(t);
  }, [now]);
  // A film begins or ends: it comes anew in its other place, and doesn't fly over the screen
  // Buttons that stand where the message comes stay free. On the first screen of a title it steps to the right of them, and in a tall sheet to the left: then this is less than 0
  const aside = useFrame((n) => (n.over.length ? -(n.over.at(-1)!.foot ?? 0) : n.away ? 0 : n.aside));
  return said && <One key={edge} said={said} seen={seen} edge={edge} y={film ? film.y : pt(LOW)} aside={film ? 0 : aside} />;
}

function One({ said, seen, edge, y, aside }: { said: Shown; seen: boolean; edge: 'top' | 'bottom'; y: number; aside: number }) {
  const calm = useCalm(), large = useWindowDimensions().fontScale > 1.15, from = pt(edge === 'top' ? -FAR : FAR), go = useSharedValue(0);
  useEffect(() => { go.value = withTiming(seen ? 1 : 0, { duration: seen ? IN : OUT, easing: seen ? EASE : Easing.in(Easing.quad), reduceMotion: ReduceMotion.Never }); }, [seen]);
  const beside = useSharedValue(0), moves = useAnimatedStyle(() => ({ transform: [{ translateX: beside.value }, { translateY: calm ? 0 : (1 - go.value) * (seen ? from : from / 2) }] })), fades = useAnimatedStyle(() => ({ opacity: go.value }));
  // Another message is wider or narrower: its ground grows to that, while the words change. The first one has its size at once
  const own = useRef(0), steps = (w: number) => stepOf(aside, w, pt(WIDE), SIDE);
  useEffect(() => { if (own.current) beside.value = calm ? steps(own.current) : withTiming(steps(own.current), { duration: IN, easing: EASE }); }, [aside]);
  const wide = useSharedValue(0), high = useSharedValue(0), sized = useRef(false), size = ({ nativeEvent: { layout: l } }: LayoutChangeEvent) => {
    const to = (n: number) => (sized.current && !calm ? withTiming(n, { duration: IN, easing: EASE }) : n);
    wide.value = to(l.width); high.value = to(l.height); beside.value = to(steps(l.width)); own.current = l.width; sized.current = true;
  }, grows = useAnimatedStyle(() => ({ width: wide.value, height: high.value }));
  return (
    // talk.tsx reads it out, once
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, right: 0, [edge]: y, alignItems: 'center' }}>
      <Animated.View style={[{ maxWidth: pt(640) }, moves]}>
        <View style={{ position: 'absolute', left: 0, right: 0, [edge]: 0, alignItems: 'center' }}><Animated.View style={grows}><Floats lit="film" round={pt(26)} seen={seen} comes={IN} there={go} /></Animated.View></View>
        <Animated.View onLayout={size} style={fades}>
          <Animated.View key={said.n} entering={FadeIn.duration(SWAP).reduceMotion(ReduceMotion.Never)} style={{ flexDirection: 'row', alignItems: 'center', gap: pt(11), minHeight: pt(52), paddingVertical: pt(said.sub ? 6 : 8), paddingLeft: pt(19), paddingRight: pt(24) }}>
            <Sign name={said.sign ?? 'check'} size={21} bold={2.2} color={said.tone ? c[said.tone] : c.ink} />
            <View style={{ flexShrink: 1 }}>
              <W size={16} high={22} weight="600" numberOfLines={large ? 3 : 2} style={{ color: c.ink }}>{said.text}</W>
              {!!said.sub && <W size={12.5} high={17} weight="500" num style={{ color: c.sub }}>{said.sub}</W>}
            </View>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
