import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector, State } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { PlayChapter, PlayStrip } from '@/api/types';
import { clock, useCalm } from '@/look';
import { useStrip } from '@/player';
import { Peek } from './Peek';
import type { Shape } from './shape';

export interface BarProps {
  at: number;
  length: number;
  ahead: number;
  chapters: PlayChapter[];
  onJump: (to: number) => void;
  /** While a finger is on it: the controls stay, and everything over the picture leaves */
  onPull: (on: boolean) => void;
  /** Where the finger is, so the times at both ends go with it. null: it has left */
  onSeek: (at: number | null) => void;
  /** movo's small pictures of this film. null: it has none yet */
  strip: PlayStrip | null;
  kind: Shape['kind'];
  pad: boolean;
}

/** Where the film is. Pull it, and what is there stands over the finger (Peek). A screen reader goes ten seconds at a time. */
export function Bar({ at, length, ahead, chapters, onJump, onPull, onSeek, strip, kind, pad }: BarProps) {
  const [wide, setWide] = useState(0), [pull, setPull] = useState<number | null>(null), calm = useCalm(), finger = useSharedValue(0), held = useSharedValue(0), room = useSharedValue(1), w = Math.max(1, wide), of = Math.max(1, length), high = 8;
  const seen = pull ?? Math.min(1, at / of), here = pull === null ? at : pull * of, chapter = chapters.filter((c) => c.at <= here).at(-1)?.name;
  // The sheet for the place that is on is there before a finger comes, and the next one while it moves
  useStrip(strip, here);
  const pan = useMemo(() => {
    const move = (v: number | null) => { setPull(v); onSeek(v === null ? null : v * of); }, go = (v: number) => { move(null); onPull(false); onJump(v * of); }, leave = () => { move(null); onPull(false); };
    const from = (x: number) => { 'worklet'; return Math.max(0, Math.min(1, x / room.value)); };
    return Gesture.Pan().minDistance(0).hitSlop({ top: 18, bottom: 18, left: 12, right: 12 }).shouldCancelWhenOutside(false)
      .onBegin((e) => { finger.value = from(e.x); held.value = calm ? 1 : withTiming(1, { duration: 120 }); runOnJS(onPull)(true); runOnJS(move)(finger.value); })
      .onUpdate((e) => { finger.value = from(e.x); runOnJS(move)(finger.value); })
      // A press without moving isn't a pull for iOS, but it means the same. Only when the system takes the finger away nothing happens
      .onFinalize((e) => { held.value = calm ? 0 : withTiming(0, { duration: 160 }); if (e.state === State.CANCELLED) runOnJS(leave)(); else runOnJS(go)(finger.value); });
  // Not its width: the times beside it get wider and narrower under a finger, and a new gesture would drop the old one
  }, [of, calm, finger, held, room, onJump, onPull, onSeek]);
  const thick = useAnimatedStyle(() => ({ height: high + held.value * 6 }));
  const spoken = `${clock(here)} of ${clock(length)}${chapter ? `, ${chapter}` : ''}`;
  return (
    <GestureDetector gesture={pan}>
      <View
        testID="bar" accessible accessibilityRole="adjustable" accessibilityLabel="Where you are" accessibilityValue={{ text: spoken }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onJump(Math.max(0, Math.min(length - 1, at + (e.nativeEvent.actionName === 'increment' ? 10 : -10))))} onLayout={(e) => { setWide(e.nativeEvent.layout.width); room.value = Math.max(1, e.nativeEvent.layout.width); }} style={{ flex: 1, height: high, justifyContent: 'center' }}
      >
        <Animated.View style={[{ borderRadius: 7, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,.3)' }, thick]}>
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(1, ahead / of) * 100}%`, backgroundColor: 'rgba(255,255,255,.2)' }} />
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${seen * 100}%`, backgroundColor: '#fff' }} />
          {chapters.filter((c) => c.at > 1 && c.at < length - 1).map((c) => <View key={`${c.at}`} style={{ position: 'absolute', top: 0, bottom: 0, width: 2.5, marginLeft: -1.25, left: `${(c.at / of) * 100}%`, backgroundColor: 'rgba(8,9,11,.8)' }} />)}
        </Animated.View>
        {pull !== null && <Peek at={here} chapter={chapter} strip={strip} kind={kind} pad={pad} x={seen * w} width={w} />}
      </View>
    </GestureDetector>
  );
}
