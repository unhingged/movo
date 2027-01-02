import { useMemo } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useCalm } from '@/look';
import type { Level } from './levels';
import type { Shape } from './shape';

/** How much of the picture's width at each side is for brightness and loudness, while it lies */
const SIDE = 0.28;

/**
 * What a finger does on the picture. A press shows or hides the buttons, a second one at a side jumps (Screen says how).
 * Pulled down it leaves. While it lies, up and down at the left edge is how bright it is, and at the right edge how loud.
 */
export function Fingers({ shape: s, locked, light, loud, drop, onPress, onLeave, onDial, onLevel }: { shape: Shape; locked: boolean; /** null: this app can't change it */ light: SharedValue<number> | null; loud: SharedValue<number>; /** How far it is pulled down */ drop: SharedValue<number>; onPress: (/** 0 left, 1 right */ where: number, when: number) => void; onLeave: () => void; onDial: (which: Level | null) => void; onLevel: (which: Level, to: number) => void }) {
  const calm = useCalm(), { picture: r } = s, wide = s.kind === 'wide', from = useSharedValue(0), w = r.w, h = r.h;
  const touch = useMemo(() => {
    const tap = Gesture.Tap().maxDuration(320).onEnd((e) => { runOnJS(onPress)(e.x / Math.max(1, w), Date.now()); });
    if (locked) return tap;
    const side = wide ? w * SIDE : 0;
    const down = Gesture.Pan().hitSlop({ left: -side, right: -side }).activeOffsetY(14).failOffsetY(-14).failOffsetX([-20, 20])
      .onUpdate((e) => { drop.value = Math.max(0, e.translationY); })
      .onEnd((e) => { if (e.translationY > 110 || e.velocityY > 900) runOnJS(onLeave)(); else drop.value = calm ? 0 : withTiming(0, { duration: 220 }); });
    const dial = (which: Level, value: SharedValue<number>) => Gesture.Pan().hitSlop(which === 'light' ? { left: 0, width: side } : { right: 0, width: side }).activeOffsetY([-8, 8]).failOffsetX([-20, 20])
      .onStart(() => { from.value = value.value; runOnJS(onDial)(which); })
      .onUpdate((e) => { const to = Math.max(0, Math.min(1, from.value - e.translationY / (h * 0.62))); value.value = to; runOnJS(onLevel)(which, to); })
      .onFinalize((_, went) => { if (went) runOnJS(onDial)(null); });
    return wide ? Gesture.Race(...(light ? [dial('light', light)] : []), dial('loud', loud), down, tap) : Gesture.Race(down, tap);
  }, [locked, wide, w, h, light, loud, drop, from, calm, onPress, onLeave, onDial, onLevel]);
  return <GestureDetector gesture={touch}><View testID="picture" style={{ position: 'absolute', left: r.x, top: r.y, width: w, height: h }} /></GestureDetector>;
}
