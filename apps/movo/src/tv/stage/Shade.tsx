import { View, type StyleProp, type ViewStyle } from 'react-native';
import { veil } from '@/look';

interface Round { colour: string; /** How strong it is in its middle */ most: number; /** On its way out: how strong, and where */ mid?: [much: number, at: number]; /** Instead: as strong as in its middle as far as here, and from there it ends so softly that nobody sees where */ flat?: number; /** Its middle and how far it reaches, in parts of the place */ x: number; y: number; rx: number; ry: number }
const pc = (n: number) => `${Math.round(n * 1e4) / 100}%`;
/**
 * One colour that gets stronger or weaker. The graphics chip draws it. expo-linear-gradient and react-native-svg paint a picture of 8 MB for each one that fills the screen, on the thread that also moves everything:
 * with five of them the next title came a tenth of a second late and then jumped to where it should have been.
 * stops: how strong, and where. side: it runs to the right instead of down
 */
export function Shade({ colour, stops, side, style }: { colour: string; stops: [much: number, at: number][]; side?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View pointerEvents="none" style={[{ experimental_backgroundImage: `linear-gradient(to ${side ? 'right' : 'bottom'}, ${stops.map(([much, at]) => `${veil(colour, much)} ${pc(at)}`).join(', ')})` }, style]} />;
}
/** How much is left, and where: slow, quick, slow. */
const ENDS: [left: number, at: number][] = [0, 0.2, 0.4, 0.5, 0.6, 0.8].map((at) => [1 - at * at * (3 - 2 * at), at]);
/** Round lights. The first one lies on top. */
export function Rounds({ of, style }: { of: Round[]; style?: StyleProp<ViewStyle> }) {
  return <View pointerEvents="none" style={[{ experimental_backgroundImage: of.map((g) => `radial-gradient(ellipse ${pc(g.rx)} ${pc(g.ry)} at ${pc(g.x)} ${pc(g.y)}, ${veil(g.colour, g.most)} 0%, ${g.mid ? `${veil(g.colour, g.mid[0])} ${pc(g.mid[1])}, ` : ''}${g.flat === undefined ? '' : ENDS.map(([left, at]) => `${veil(g.colour, g.most * left)} ${pc(g.flat! + (1 - g.flat!) * at)}, `).join('')}${veil(g.colour, 0)} 100%)`).join(', ') }, style]} />;
}
