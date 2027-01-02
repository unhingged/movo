import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { FlyView } from '../../../modules/couch';
import { GLIDES } from '../stage/curves';
import { Face } from '../stage/Face';
import { pt } from '../stage/pt';
import { FADES } from '../stage/move';
import { SIDE_MENU } from '../stage/sizes';
import { GLIDE } from '../stage/Spot';
import { fly, useFlight, type Flight } from './greet';

/** The circle in the sign of the menu (stage/Side.tsx) */
const S = SIDE_MENU.sign, CORNER = { x: S.left + S.in, y: S.top + S.in, w: S.circle }, LONG = 900, /** An Apple TV says itself when the face has arrived, and this is only for when it doesn't */ LATE = 4000;

/** The face of whoever came in goes from the middle of the screen into the corner, to where the menu is. There it becomes the sign of the page. Lies over everything, and is there only for that. Home is built in the same moment, so an Apple TV moves the face by itself. */
export function Fly() { const f = useFlight(), calm = useCalm(); useEffect(() => { if (f && calm) fly(null); }, [f, calm]); return f && !calm ? <On key={f.id} of={f} /> : null; }
function On({ of: f }: { of: Flight }) {
  const k = f.w / CORNER.w, x = pt(f.x + f.w / 2 - CORNER.x - CORNER.w / 2), y = pt(f.y + f.w / 2 - CORNER.y - CORNER.w / 2), from = useRef({ transform: [{ translateX: x }, { translateY: y }, { scale: k }] }).current, aside = pt(CORNER.w - f.w) / 2;
  useEffect(() => { const t = setTimeout(() => fly(null), FlyView ? LATE : LONG + 40); return () => clearTimeout(t); }, []);
  return (
    <Animated.View exiting={FadeOut.duration(220).reduceMotion(FADES)} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: pt(CORNER.x), top: pt(CORNER.y) }}>
      {FlyView
        // Drawn as large as it begins. Drawn small, a letter would be blurred until it is there
        ? <FlyView from={[x, y, k]} curve={GLIDES} ms={LONG} onLands={() => fly(null)} style={{ width: pt(CORNER.w), height: pt(CORNER.w) }}><View style={{ position: 'absolute', left: aside, top: aside, transform: [{ scale: 1 / k }] }}><Face of={f} size={f.w} /></View></FlyView>
        : <Animated.View style={{ animationName: { from, to: { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] } }, animationDuration: LONG, animationTimingFunction: GLIDE, animationFillMode: 'both' }}><Face of={f} size={CORNER.w} grows={k} /></Animated.View>}
    </Animated.View>
  );
}
