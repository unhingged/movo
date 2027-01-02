import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Press } from '@/kit';
import { CORNER, Icon, T } from '@/look';
import { HIT, lit, waves } from './waves';

/* What the lists beside and under the picture are made of. */

export const Head = ({ children, first }: { children: string; first?: boolean }) => <T kind="smallStrong" accessibilityRole="header" style={{ marginTop: first ? 4 : 14, marginBottom: 7, marginLeft: 4 }}>{children}</T>;
/** Rows of which one is chosen. Without a label they are buttons, each for itself */
export const Few = ({ label, top, children }: { label?: string; top?: number; children: ReactNode }) => <View {...(label ? { accessibilityRole: 'radiogroup', accessibilityLabel: label } : {})} style={{ marginTop: top, borderRadius: CORNER.card(18), backgroundColor: 'rgba(255,255,255,.07)', padding: 4 }}>{children}</View>;

export function One({ name, says: sub, on, onPress }: { name: string; says?: string; on?: boolean; onPress: () => void }) {
  return (
    <Press {...waves(CORNER.card(14, -4))} role={on === undefined ? 'button' : 'radio'} label={sub ? `${name}, ${sub}` : name} state={on === undefined ? undefined : { selected: on, checked: on }} onPress={onPress} round={CORNER.card(14, -4)} sink={0.985}>
      {({ pressed }) => (
        <View collapsable={false} style={{ minHeight: HIT, paddingVertical: 7, paddingHorizontal: 12, borderRadius: CORNER.card(14, -4), flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: lit(pressed) ? 'rgba(255,255,255,.08)' : 'transparent' }}>
          <View style={{ flex: 1 }}><T style={{ fontSize: 16, lineHeight: 21, fontWeight: on ? '700' : '600' }}>{name}</T>{sub ? <T kind="small" tone="label2" style={{ fontSize: 14, lineHeight: 18 }}>{sub}</T> : null}</View>
          {on && <Icon name="check" size={18} bold={2.8} />}
        </View>
      )}
    </Press>
  );
}

/** An episode or a chapter: a picture, its name, and a line under it. */
export function Part({ picture, name, says: sub, label, now, seen, far = 0, onPress }: { picture?: ReactNode; name: string; says: string; label: string; /** The one that is on */ now: boolean; seen?: boolean; /** How much of it was watched, 0 to 1 */ far?: number; onPress: () => void }) {
  return (
    <Press {...waves(CORNER.wide(16, 7))} onPress={onPress} label={label} round={CORNER.wide(16, 7)} sink={0.98} state={{ selected: now }}>
      {({ pressed }) => (
        <View collapsable={false} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: HIT, padding: 7, borderRadius: CORNER.wide(16, 7), backgroundColor: now ? 'rgba(255,255,255,.13)' : lit(pressed) ? 'rgba(255,255,255,.07)' : 'transparent' }}>
          {picture && <View>{picture}{far > 0.01 && !seen && <View style={{ position: 'absolute', left: 6, right: 6, bottom: 6, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,.4)', overflow: 'hidden' }}><View style={{ width: `${Math.min(1, far) * 100}%`, height: 3, backgroundColor: '#fff' }} /></View>}</View>}
          <View style={{ flex: 1, minWidth: 0, marginLeft: picture ? 0 : 5 }}><T kind="smallStrong" numberOfLines={2} style={{ lineHeight: 19 }}>{name}</T><T kind="small" tone="label2" num style={{ fontSize: 14, lineHeight: 18 }}>{sub}</T></View>
          {seen && <View style={{ marginRight: 6 }}><Icon name="check" size={17} tone="label2" bold={2.6} /></View>}
        </View>
      )}
    </Press>
  );
}
