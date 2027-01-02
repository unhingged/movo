import { StyleSheet, View } from 'react-native';
import type { Playing } from '@/player';
import { Disc, Pill, type InPill } from './Lies';
import { Three } from './Middle';
import type { Shape } from './shape';
import { middleOf, type Sizes } from './sizes';
import { ANDROID } from './useShape';

/** What lies on the picture both ways round: the way out and the pills at the top, ten seconds and pause in the middle. When the device turns they stay the same pieces of glass and only move. Making them anew takes so long that the old view would turn along to the very end. */
export function Always({ p, shape: s, z, on, seen, middle, menu, where, held, onLeave, onSkip, onTouch }: {
  p: Playing; shape: Shape; z: Sizes;
  /** They come with a press and leave by themselves */
  on: boolean;
  /** The film is known, nothing is wrong, and no finger is on the bar */
  seen: { close: boolean; pills: boolean };
  /** The three in the middle have room */
  middle: boolean;
  /** A menu is open. It covers the right side */
  menu: boolean;
  /** Where it plays: the small window, AirPlay */
  where: InPill[];
  /** How the device is held: turning, the lock */
  held: InPill[];
  onLeave: () => void; onSkip: (by: number) => void; /** Something was pressed: they stay a little longer */ onTouch: () => void;
}) {
  // An iPhone knows from the menu that nothing else counts while it is open. Android has to be told
  const hush = menu ? 'no-hide-descendants' as const : 'auto' as const, { picture: r } = s, wide = s.kind === 'wide';
  return (
    <View pointerEvents={on ? 'box-none' : 'none'} accessibilityElementsHidden={!on} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={StyleSheet.absoluteFill}>
      <View pointerEvents="box-none" importantForAccessibility={hush} style={[{ position: 'absolute', flexDirection: 'row', alignItems: 'center' }, wide ? { gap: z.gap, top: z.top, left: z.left, right: z.right } : { gap: 8, top: r.y + 8, left: 12, right: 12 }]}>
        <Disc size={z.hit} icon={ANDROID ? 'back' : 'close'} label="Close" seen={seen.close} onPress={onLeave} />
        <Pill items={where} label="Where it plays" seen={seen.pills} z={z} />
        <View pointerEvents="none" style={{ flex: 1 }} />
        {held.length > 0 && <Pill items={held} label={s.pad ? 'The lock' : 'How the phone is held'} seen={seen.pills && !menu} z={z} />}
      </View>
      <View pointerEvents="box-none" importantForAccessibility={hush} style={[{ position: 'absolute', height: z.play, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }, wide ? { left: 0, width: s.width, top: middleOf(s, z) - z.play / 2, gap: z.between } : { left: r.x, width: r.w, top: middleOf(s, z) - z.play / 2, gap: 30 }]}>
        <Three p={p} z={z} seen={middle} right={!menu} onSkip={onSkip} onTouch={onTouch} />
      </View>
    </View>
  );
}
