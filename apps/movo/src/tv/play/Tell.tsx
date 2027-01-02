import { useEffect, useState, type ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useCalm } from '@/look';
import { pt } from '../stage/pt';
import { W } from '../stage/W';
import type { Couch } from './couch';
import { Ic, INK, useMoves } from './kit';
import { Pane } from './Pane';

/** It is there for a moment and goes by itself: in, a while, out. `at` says where. */
function Flash({ ms, round, at, grows, children }: { ms: number; round: number; at: ViewStyle; grows?: boolean; children: ReactNode }) {
  const moves = useMoves(), calm = useCalm(), [step, go] = useState(0);
  useEffect(() => { go(1); const t = setTimeout(() => go(2), ms * 0.6); return () => clearTimeout(t); }, []);
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[at, grows && !calm && [{ transform: [{ scale: [0.7, 1, 1.12][step]! }] }, moves({ transform: [step === 1 ? 160 : ms * 0.4, 'ease'] })]]}>
      <Pane thick round={round} seen={step < 2} ms={step === 2 ? ms * 0.4 : 110} />
      <Animated.View style={[{ opacity: step === 1 ? 1 : 0 }, moves({ opacity: [step === 2 ? ms * 0.4 : 110, 'ease'] })]}>{children}</Animated.View>
    </Animated.View>
  );
}

/** "30 seconds back", at the side where it goes. While somebody goes on it only says another number. */
export function Jump({ jump: j }: { jump: Couch['jump'] }) {
  return j && <Flash key={j.n} ms={700} round={25} at={{ position: 'absolute', top: pt(212.6), ...(j.back ? { left: '14%' } : { right: '14%' }), paddingVertical: pt(12), paddingHorizontal: pt(22) }}><W size={20} high={26} weight="600" style={{ color: INK.white }}>{j.text}</W></Flash>;
}

/** What OK has just done. */
export function Now({ sign: s }: { sign: Couch['sign'] }) {
  return s && <Flash key={s.n} ms={620} round={46} grows at={{ position: 'absolute', left: pt(434), bottom: pt(262), width: pt(92), height: pt(92), alignItems: 'center', justifyContent: 'center' }}><Ic name={s.runs ? 'play' : 'pause'} size={42} color={INK.white} solid /></Flash>;
}
