import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { DEVICE } from '../api/device';
import { px, useCalm } from '../look';
import { Letter } from './Letter';
import { Picture } from './Picture';
import { regular, type Faced } from './regulars';
import { useWorn } from './wish';

export interface FaceProps {
  of: Faced;
  size?: number;
  /** How much larger it gets in the focus of a remote, so it is sharp there too */
  grows?: number;
  /** It shows one picture after the other while somebody looks for theirs. Then each fades into the next, and quicker */
  quick?: boolean;
  /** Another picture than the one they have: the one somebody is looking at. null: the letter */
  as?: string | null;
}
/** A change that isn't ready by then goes on anyway. */
const LATE = 250;

/**
 * Somebody's face, wherever people are shown: their picture, or the first letter of their name on a colour of their own. Whoever has no picture, or one that this app doesn't know, has the letter.
 * When somebody changes theirs, the old one closes in a circle and the new one is behind it. In a place where somebody else stands now, it is only another one.
 * A screen reader hears the name beside it, and not the picture a second time.
 */
export function Face({ of: p, size = DEVICE.tv ? px(60) : 32, grows, quick, as }: FaceProps) {
  const calm = useCalm(), worn = useWorn(p), id = regular(as === undefined ? worn : as)?.id ?? null, [shown, show] = useState({ who: p.id, id }), [turn, setTurn] = useState<{ from: string | null; at: 'covers' | 'waits' | 'closes' } | null>(null);
  if (shown.who !== p.id || (calm && shown.id !== id)) { show({ who: p.id, id }); if (turn) setTurn(null); } else if (shown.id !== id && !turn) setTurn({ from: shown.id, at: 'covers' });
  // First the old one lies on top, then the new one comes under it, and only when that can be seen the old one goes. So the place is never empty
  const covers = () => { if (turn?.at !== 'covers') return; show({ who: p.id, id }); setTurn({ ...turn, at: 'waits' }); }, waits = () => setTurn((t) => (t?.at === 'waits' ? { ...t, at: 'closes' } : t));
  useEffect(() => { const next = turn?.at === 'covers' ? covers : turn?.at === 'waits' ? waits : null, n = next && setTimeout(next, LATE); return () => { if (n) clearTimeout(n); }; }, [turn?.at]);
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <Look id={shown.id} of={p} size={size} grows={grows} onReady={waits} />
      {turn && <Closing size={size} quick={quick} there={turn.at !== 'covers'} goes={turn.at === 'closes'} onGone={() => setTurn(null)}><Look id={turn.from} of={p} size={size} grows={grows} onReady={covers} /></Closing>}
    </View>
  );
}

function Look({ id, of, size, grows, onReady }: { id: string | null; of: Faced; size: number; grows?: number; onReady: () => void }) {
  const r = regular(id);
  return r ? <Picture of={r} size={size} grows={grows} onReady={onReady} /> : <><Letter of={of} size={size} /><Now key={id} does={onReady} /></>;
}
/** A letter has nothing to read, so it is there at once. */
function Now({ does }: { does: () => void }) { useEffect(does, []); return null; }

/**
 * As the end of an old film: a circle a little larger than the face gets smaller, and what is in it stays where it is. Nothing is laid out anew for that.
 * there: its picture can be seen. An Android phone needs a moment for that also when it had the same one before, and would show only its ground.
 */
function Closing({ size, quick, there, goes, onGone, children }: { size: number; quick?: boolean; there: boolean; goes: boolean; onGone: () => void; children: ReactNode }) {
  const at = useSharedValue(1), out = size * 0.22, wide = size + 2 * out;
  useEffect(() => { if (goes) at.value = withTiming(0, quick ? { duration: 140, easing: Easing.linear } : { duration: 260, easing: Easing.bezier(0.5, 0, 0.2, 1) }, (done) => { if (done) scheduleOnRN(onGone); }); }, [goes]);
  const circle = useAnimatedStyle(() => (quick ? { opacity: at.value } : { opacity: at.value > 0.01 ? 1 : 0, transform: [{ scale: Math.max(at.value, 0.01) }] })), still = useAnimatedStyle(() => (quick ? {} : { transform: [{ scale: 1 / Math.max(at.value, 0.01) }] }));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, overflow: 'hidden', opacity: there ? 1 : 0 }}>
      <Animated.View style={[{ position: 'absolute', left: -out, top: -out, width: wide, height: wide, borderRadius: wide / 2, overflow: 'hidden' }, circle]}><Animated.View style={[{ position: 'absolute', left: out, top: out }, still]}>{children}</Animated.View></Animated.View>
    </View>
  );
}
