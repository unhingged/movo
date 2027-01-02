import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, AppState, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { pt } from './pt';
import { COMES, GOES } from './Quiet';
import { Sign } from './Sign';
import { undo } from './undo';
import { W } from './W';

// The TV goes to sleep, or to another app. Nobody comes back to a card that waits
AppState.addEventListener('change', (to) => { if (to === 'background') undo.leaves(); });

/** on: this is what somebody has just taken off. over: what says so still covers it, also while it goes. takes: OK brings it back, and then this is said aloud. */
export function useUndo(key: string, back: string) {
  const on = useSyncExternalStore(undo.hear, () => undo.is(key)), over = useSyncExternalStore(undo.hear, () => on || undo.gone().has(key)), takes = () => { const did = undo.takes(key); if (did !== false) AccessibilityInfo.announceForAccessibility(back); return did; };
  return { on, over, takes };
}
/** What is on its way to movo, and gone already for whoever looks. */
export const useLeaving = () => useSyncExternalStore(undo.hear, undo.gone);

/** Lies over the card, as large as it is. After prototype/messages.html: .ms-back */
export function Undone({ on, round, bare, children }: { on: boolean; /** In points of the screen */ round: number; /** It lies on a plate that shows what is chosen, and what stood there is hidden meanwhile */ bare?: boolean; /** What was done: "Off this row" */ children: string }) {
  return on && (
    <Animated.View entering={COMES} exiting={GOES} pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: round, alignItems: 'center', justifyContent: 'center', gap: pt(3), padding: pt(8), backgroundColor: bare ? undefined : '#2b2d32' }]}>
      <Sign name="undo" size={22} bold={2.2} color="#fff" />
      <W size={15} high={20} weight="600" style={{ color: '#fff' }}>Undo</W>
      <W size={12.5} high={17} weight="500" center numberOfLines={2} style={{ color: '#dcdfe5' }}>{children}</W>
    </Animated.View>
  );
}
