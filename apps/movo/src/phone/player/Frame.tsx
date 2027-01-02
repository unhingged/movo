import { useEffect, useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { CORNER, useCalm } from '@/look';
import { spotOf, type Corner } from '@/player/spot';
import type { Shape } from './shape';
import { ANDROID } from './useShape';
/** Its corners once it is small. A number, because it is read while a finger moves it */
const ROUND = CORNER.wide(16);

const CORNERS: Corner[] = ['br', 'bl', 'tr', 'tl'];

/** Where the picture stands: large in the player, small in a corner over the pages, and the way between the two. Small, a press makes it large, and a finger takes it to another corner. */
export function Frame({ shape: s, small, corner, onLarge, onCorner, over, children }: { shape: Shape; small: boolean; corner: Corner; onLarge: () => void; onCorner: (to: Corner) => void; /** What lies on the small one */ over: ReactNode; children: ReactNode }) {
  const calm = useCalm(), { picture: r, width: w, height: h, edge } = s, way = useSharedValue(small ? 1 : 0), dx = useSharedValue(0), dy = useSharedValue(0);
  // On a phone that lies on a page the camera is at one side
  const spots = useMemo(() => Object.fromEntries(CORNERS.map((c) => [c, spotOf(c, w, h, ANDROID, { left: Math.max(0, edge.left - 60), right: Math.max(0, edge.right - (ANDROID ? 60 : 32)) })])) as Record<Corner, ReturnType<typeof spotOf>>, [w, h, edge.left, edge.right]);
  const here = spots[corner], x = useSharedValue(here.left), y = useSharedValue(here.top);
  useEffect(() => { x.value = here.left; y.value = here.top; }, [w, h, x, y]);
  useEffect(() => { way.value = calm ? (small ? 1 : 0) : withTiming(small ? 1 : 0, { duration: 340, easing: Easing.bezier(0.3, 0.9, 0.25, 1) }); }, [small, calm, way]);
  // Android gives no finger to what stands outside of its parent, so there it is the whole screen
  const base = ANDROID ? { x: 0, y: 0, w, h } : r;
  const box = useAnimatedStyle(() => {
    const t = way.value, m = (a: number, b: number) => a + (b - a) * t;
    // From its own place, so that all of it is 0 while it is large: after a turn it stands there in the same moment as its buttons
    return { left: m(r.x, x.value) - base.x, top: m(r.y, y.value) - base.y, right: base.x + base.w - m(r.x + r.w, x.value + here.width), bottom: base.y + base.h - m(r.y + r.h, y.value + here.height), borderRadius: ROUND * t, transform: [{ translateX: dx.value * t }, { translateY: dy.value * t }] };
  });
  const cut = useAnimatedStyle(() => ({ borderRadius: ROUND * way.value }));
  const go = useMemo(() => (to: Corner, quick: boolean) => {
    'worklet';
    const at = spots[to];
    x.value = quick ? at.left : withSpring(at.left, { damping: 24, stiffness: 260 }); y.value = quick ? at.top : withSpring(at.top, { damping: 24, stiffness: 260 });
  }, [spots, x, y]);
  // From a screen reader. After a finger it is on its way already
  useEffect(() => { go(corner, calm); }, [corner, go, calm]);
  const touch = useMemo(() => {
    const press = Gesture.Tap().maxDuration(400).onEnd(() => { runOnJS(onLarge)(); });
    const pull = Gesture.Pan().minDistance(8).onUpdate((e) => { dx.value = e.translationX; dy.value = e.translationY; }).onFinalize((_, moved) => {
      if (!moved) return;
      // The nearest corner to where it was let go
      const left = x.value + dx.value, top = y.value + dy.value, to = `${top + here.height / 2 < h / 2 ? 't' : 'b'}${left + here.width / 2 < w / 2 ? 'l' : 'r'}` as Corner;
      x.value = left; y.value = top; dx.value = 0; dy.value = 0;
      go(to, calm); runOnJS(onCorner)(to);
    });
    return Gesture.Exclusive(pull, press);
  }, [calm, dx, dy, x, y, here, w, h, go, onLarge, onCorner]);
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: base.x, top: base.y, width: base.w, height: base.h }}><Animated.View style={[{ position: 'absolute', backgroundColor: '#000' }, small && { boxShadow: '0 0 0 1px rgba(255,255,255,.16), 0 16px 40px -8px rgba(0,0,0,.6)' }, box]}>
      <Animated.View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, cut]}>{children}</Animated.View>
      {small && <GestureDetector gesture={touch}><View testID="little" style={StyleSheet.absoluteFill} /></GestureDetector>}
      {small && over}
    </Animated.View></View>
  );
}
