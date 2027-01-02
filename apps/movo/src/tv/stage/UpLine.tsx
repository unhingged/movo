import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { CARD } from './large';
import { FILM } from './move';
import { pt } from './pt';
import { Rounds, Shade } from './Shade';
import { Sign } from './Sign';
import { W } from './W';

const u = (n: number) => pt(n / 2), SIDE = u(CARD.side), TOP = u(CARD.top), ROUND = u(CARD.round), /** On a page it stands so much further down from the upper edge than on a card, whose edge is lower */ DOWN = u(10), INK = 'rgba(255,255,255,.9)';

/**
 * While a piece of the film runs: the way to see it on the whole screen. First the arrow, together with the film, and a moment later the words. It goes with the film, on the thread of the screen, so it never stands over something else.
 * page: 0 it stands on a card, 1 on a page.
 */
export function UpLine({ on, film, page }: { on: boolean; film: SharedValue<number>; page: SharedValue<number> }) {
  const goes = useAnimatedStyle(() => ({ opacity: Math.min(1, 2 * film.value) }));
  const box = useAnimatedStyle(() => { const rest = 1 - page.value; return { top: TOP * rest, left: SIDE * rest, right: SIDE * rest, borderTopLeftRadius: ROUND * rest, borderTopRightRadius: ROUND * rest }; }), down = useAnimatedStyle(() => ({ transform: [{ translateY: DOWN * page.value }] }));
  const seen = { opacity: on ? 1 : 0, transitionProperty: 'opacity' } as const;
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', left: 0, right: 0, top: 0, zIndex: 2 }, goes]}>
      <Animated.View style={[{ position: 'absolute', height: u(180), overflow: 'hidden' }, box]}>
        <Animated.View style={[StyleSheet.absoluteFill, seen, { transitionDuration: FILM.gone }]}>
          <Shade colour="#000000" stops={[[0.5, 0], [0.34, 0.5], [0, 1]]} style={StyleSheet.absoluteFill} />
          <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center' }, down]}>
            {/* Nobody knows how bright a film is where the words stand */}
            <Rounds of={[{ colour: '#000000', most: 0.44, flat: 0.28, x: 0.5, y: 0.5, rx: 0.5, ry: 0.5 }]} style={{ position: 'absolute', top: u(-36), width: u(760), height: u(196) }} />
            <View style={{ position: 'absolute', top: u(52.5 - 40) }}><Sign name="upward" size={25.5} color={INK} /></View>
            <Animated.View style={[{ position: 'absolute', top: u(95 - 40) }, seen, { transitionDuration: on ? 200 : FILM.gone, transitionDelay: on ? 700 : 0 }]}><W size={11.5} high={15} weight="500" style={{ color: INK }}>Up for the whole screen</W></Animated.View>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}
