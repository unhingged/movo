import { useEffect, useRef } from 'react';
import { Platform, TVFocusGuideView, View, type StyleProp, type ViewStyle } from 'react-native';
import { soonChosen } from './focus';

/**
 * A way for the focus: whoever comes into this empty strip gets to `to`. Without `to` nothing is there.
 * An Android TV compares where the middle of things is. The middle of a wide strip is far from almost everywhere, so it would lose against anything small nearby. There it is many short pieces beside each other, and one of them is always near.
 */
export function Way({ to, style }: { to: unknown; style: StyleProp<ViewStyle> }) {
  const all = to ? [to as never] : [], own = useRef<{ setDestinations?: (to: never[]) => void } | null>(null);
  // On a page that isn't on the glass yet an Apple TV doesn't find `to`, and then the strip itself would get the focus
  useEffect(() => (to && Platform.OS !== 'android' ? soonChosen(() => own.current?.setDestinations?.([to as never])) : undefined), [to]);
  if (Platform.OS !== 'android') return <TVFocusGuideView ref={own as never} enabled={!!to} destinations={all} style={style} />;
  return to ? <View pointerEvents="box-none" collapsable={false} style={[style, { flexDirection: 'row' }]}>{PIECES.map((i) => <TVFocusGuideView key={i} destinations={all} style={{ flex: 1 }} />)}</View> : null;
}
const PIECES = Array.from({ length: 16 }, (_, i) => i);
