import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import type { useChoosing } from '@/faces/choosing';
import { Letter } from '@/faces/Letter';
import { Picture } from '@/faces/Picture';
import { hasIt, regular, saysOf } from '@/faces/regulars';
import { aloud, Press } from '@/kit';
import { haptic, T, useCalm, useColours } from '@/look';
import { SNAP, Tick } from './Tick';

type Choosing = ReturnType<typeof useChoosing>;

/** What a press does: it is chosen at once. One that somebody has is pale and has their name on it, so a press on it only says so to whoever can't see that. */
export function press({ now, bare, held, save }: Choosing, id: string | null) {
  const who = id && held.get(id);
  if (who) { haptic.wrong(); aloud(hasIt(who)); return; }
  if (id === now && (id || bare)) return;
  haptic.choose(); save.mutate(id);
}

/** Pictures side by side, one of them chosen. guess: how wide it will be, until it is known. letter: the last one is the letter. */
export function Grid({ of: c, ids, columns, gap: [down, across], guess, tick, letter }: { of: Choosing; ids: readonly string[]; columns: number; gap: [down: number, across: number]; guess: number; tick?: number; letter?: boolean }) {
  const [wide, setWide] = useState(guess), size = Math.floor(((wide - across * (columns - 1)) / columns) * 100) / 100;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Picture" onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: across, rowGap: down }}>
      {ids.map((id) => <One key={id} id={id} of={c} size={size} room={across} tick={tick} />)}
      {letter && <One id={null} of={c} size={size} room={across} tick={tick} />}
    </View>
  );
}

function One({ id, of: c, size, room, tick }: { id: string | null; of: Choosing; size: number; room: number; tick?: number }) {
  const look = useColours(), calm = useCalm(), r = regular(id), who = id ? c.held.get(id) : undefined, on = c.now === id;
  return (
    <Press role="radio" label={r ? saysOf(r, who) : 'Only the letter'} state={{ checked: on, selected: on, disabled: !!who }} round={size / 2} sink={who ? 1 : 0.95} onPress={() => press(c, id)} style={{ width: size, height: size }}>
      {/* Somebody else's: pale, with less colour, and their name on it */}
      <View needsOffscreenAlphaCompositing style={{ opacity: who ? 0.3 : 1 }}>{r ? <Picture of={r} size={size} pale={!!who} /> : <Letter of={c.me} size={size} />}</View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -5, right: -5, top: -5, bottom: -5, borderRadius: size, borderWidth: 2.5, borderColor: look.label, opacity: on ? 1 : 0, transform: [{ scale: on ? 1 : 0.94 }] }, !calm && { transitionProperty: ['opacity', 'transform'], transitionDuration: [160, 280], transitionTimingFunction: ['ease', SNAP] }]} />
      <View pointerEvents="none" style={{ position: 'absolute', right: -4, top: -4 }}><Tick on={on} size={tick} rim /></View>
      {who && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { left: -room / 2, right: -room / 2, alignItems: 'center', justifyContent: 'center' }]}>
          <View style={{ maxWidth: '100%', borderRadius: 99, paddingHorizontal: 9, paddingVertical: 1, backgroundColor: look.card, boxShadow: '0 1px 4px rgba(0,0,0,.2)' }}><T numberOfLines={1} maxFontSizeMultiplier={1.6} style={{ fontSize: 13, lineHeight: 20, fontWeight: '600', letterSpacing: -0.2 }}>{who}</T></View>
        </View>
      )}
    </Press>
  );
}
