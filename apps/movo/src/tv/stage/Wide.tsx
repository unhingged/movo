import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Art, wideOf } from './Art';
import { Name } from './Name';
import { pt, ROUND as AROUND } from './pt';
import { Shade } from './Shade';
import { useStrong } from './W';
import { GO } from './sizes';

const HEIGHT = GO.high, ROUND = AROUND.wide;
/** The wide picture of a title with its lettering on it, and a line inside at the bottom. The picture goes on below itself, very soft and without an edge between the two, so the line has something calm to stand on. */
export function Wide({ id, name, on, children }: { id: string; name: string; /** It is chosen: then its line is white, and before that only half as white */ on?: boolean; /** What stands in the line */ children?: ReactNode }) {
  const paths = [wideOf(id), `/art/${encodeURIComponent(id)}/poster` as const];
  const quiet = useStrong()(GO.quiet);
  return (
    <View style={{ width: pt(GO.wide), height: pt(HEIGHT), borderRadius: pt(ROUND), overflow: 'hidden' }}>
      <View style={{ height: pt(GO.picture) }}><Art id={id} top={24} paths={paths} /></View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={StyleSheet.absoluteFill}>
        {SOFTER.map(([from, to, seen]) => <View key={from} style={{ position: 'absolute', left: 0, right: 0, top: pt(from), height: pt(to - from), overflow: 'hidden', opacity: seen }}><View style={{ position: 'absolute', left: '-10%', top: pt(19 - from), width: '120%', height: pt(108) }}><Art id={id} top={24} paths={paths} soft={BLUR} /></View></View>)}
      </View>
      <Shade colour="#04060a" stops={[[0, 0], [0.114, 0.146], [0.447, 0.4], [0.691, 0.64], [0.749, 0.82], [0.813, 1]]} style={{ position: 'absolute', left: 0, right: 0, top: pt(HEIGHT - 70), bottom: 0 }} />
      <View style={{ position: 'absolute', left: pt(GO.side), bottom: pt(GO.name.foot) }}><Name id={id} title={name} width={GO.name.wide} height={GO.name.high} sizes={GO.name.fonts} place={18} wide={138} /></View>
      <Animated.View style={{ position: 'absolute', left: pt(GO.side), right: pt(8), bottom: pt(GO.foot), height: pt(GO.line), flexDirection: 'row', alignItems: 'center', gap: pt(5), opacity: on ? 1 : quiet, transitionProperty: 'opacity', transitionDuration: on ? 100 : 300 }}>{children}</Animated.View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: pt(ROUND), borderWidth: pt(0.5), borderColor: 'rgba(255,255,255,.14)' }]} />
    </View>
  );
}
const BLUR = 130;
/** Where the soft picture begins to show, in fine steps: there is no mask on a TV that both of them draw */
const SOFTER: [number, number, number][] = [[74, 77, 0.17], [77, 80, 0.34], [80, 83, 0.5], [83, 86, 0.67], [86, 89, 0.84], [89, HEIGHT, 1]];
