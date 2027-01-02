import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { FILM_GLASS, Over, Press } from '@/kit';
import { haptic, Icon, T, useCalm, useLarge, type IconName } from '@/look';
import { Spin } from './Spin';
import { HIT, lit, waves } from './waves';

/* Controls on the dark page under the picture. They are made of the same glass as the buttons on the picture, and what is chosen is white, as there. The lists are content and get none. */

const INK = '#111316', WHITE = 'rgba(255,255,255,.92)', /** The same white over this glass, but nothing shines through, or the white words under it would */ PLAIN = '#ededee';

/** Two to five choices side by side. The white part moves to the one that is pressed, and the dark words are cut by it, so every letter changes where its edge passes. With very large text they stand under each other. */
export function Halves<V extends string>({ label, items, value, onChange }: { label: string; items: [value: V, text: string][]; value: V; onChange: (to: V) => void }) {
  const large = useLarge(), calm = useCalm(), n = items.length, at = items.findIndex(([k]) => k === value), slides = !calm && { transitionProperty: 'left', transitionDuration: 280, transitionTimingFunction: 'ease-out' } as const;
  return (
    <Over round={large ? 28 : 25} inner={{ padding: 3 }}>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: large ? 'column' : 'row' }}>
        {items.map(([k, text]) => { const on = k === value; return (
          <Press {...waves(22, large ? undefined : { flex: 1 })} key={k} role="radio" label={text} state={{ selected: on, checked: on }} onPress={() => { if (!on) { haptic.choose(); onChange(k); } }} round={22} sink={1} slop={{ top: 3, bottom: 3 }}>
            {({ pressed }) => <View collapsable={false} style={[PART, { minHeight: large ? HIT : 44, backgroundColor: on ? (large ? WHITE : 'transparent') : lit(pressed) ? 'rgba(255,255,255,.2)' : 'transparent' }]}><Words large={large} ink={large && on ? INK : '#fff'}>{text}</Words></View>}
          </Press>
        ); })}
        {/* What lies in it goes the other way by as much, so the dark words stand still */}
        {!large && at >= 0 && (
          <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', top: 0, bottom: 0, width: `${100 / n}%`, left: `${(100 * at) / n}%`, borderRadius: 22, overflow: 'hidden', backgroundColor: PLAIN }, slides]}>
            <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, width: `${100 * n}%`, left: `${-100 * at}%`, flexDirection: 'row' }, slides]}>{items.map(([k, text]) => <View key={k} style={[PART, { flex: 1 }]}><Words large={false} ink={INK}>{text}</Words></View>)}</Animated.View>
          </Animated.View>
        )}
      </View>
    </Over>
  );
}
const PART = { minHeight: 44, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 22, alignItems: 'center', justifyContent: 'center' } as const;
const Words = ({ large, ink, children }: { large: boolean; ink: string; children: string }) => <T kind="smallStrong" num center numberOfLines={large ? undefined : 1} style={{ color: ink }}>{children}</T>;

/** One button for itself. */
export function Lone({ children, icon, hint, busy, onPress }: { children: string; icon?: IconName; hint?: string; busy?: boolean; onPress: () => void }): ReactNode {
  return (
    <Press {...waves(24)} label={children} hint={hint} disabled={busy} state={{ busy: !!busy }} onPress={onPress} round={24} sink={FILM_GLASS ? 1 : 0.97}>
      {({ pressed }) => (
        <Over round={24} answers inner={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 6, paddingHorizontal: 18, borderRadius: 24, backgroundColor: lit(pressed) && !FILM_GLASS ? 'rgba(255,255,255,.2)' : undefined }}>
          {busy ? <Spin /> : icon && <Icon name={icon} size={20} color="#fff" bold={2.2} />}
          <T kind="strong" center style={{ fontSize: 16, lineHeight: 21, color: '#fff', flexShrink: 1 }}>{children}</T>
        </Over>
      )}
    </Press>
  );
}
