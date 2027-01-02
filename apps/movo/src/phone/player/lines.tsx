import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Press } from '@/kit';
import { Icon, T, type IconName } from '@/look';
import type { Sizes } from './sizes';
import { Spin } from './Spin';
import { HIT, lit, waves } from './waves';

/* What a menu over the film is made of. The words grow with the text of the device as far as drawn, and the lines with them. */

export const QUIET = 'rgba(255,255,255,.78)', LINE = 'rgba(255,255,255,.16)', TOUCHED = 'rgba(255,255,255,.2)';
/** How far names and small words grow in here */
export const NAME = 1.31, SMALL = 1.38;

export const Heading = ({ children, first }: { children: string; first?: boolean }) => <T kind="small" accessibilityRole="header" maxFontSizeMultiplier={SMALL} style={{ marginTop: first ? 3 : 12, marginHorizontal: 12, marginBottom: 4, fontSize: 13, lineHeight: 18, fontWeight: '600', color: QUIET }}>{children}</T>;

/** One line: a tick in front of the one that is on, or a sign. Without onPress it only says something. */
export function Line({ name, says, on, icon, busy, z, onPress }: { name: string; says?: string; /** One of several, and whether it is this one */ on?: boolean; icon?: IconName; /** movo works on it */ busy?: boolean; z: Sizes; onPress?: () => void }) {
  const line = (touched: boolean) => (
    <View style={{ minHeight: z.row, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5, paddingLeft: 10, paddingRight: 12, borderRadius: z.round - 10, backgroundColor: touched ? TOUCHED : undefined }}>
      <View style={{ width: 17, alignItems: 'center' }}>{busy ? <Spin /> : on ? <Icon name="check" size={17} color="#fff" bold={2.8} /> : icon ? <Icon name={icon} size={17} color="#fff" /> : null}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T maxFontSizeMultiplier={NAME} style={{ fontSize: 16, lineHeight: 20, fontWeight: on ? '600' : '500', color: '#fff' }}>{name}</T>
        {says ? <T kind="small" maxFontSizeMultiplier={SMALL} style={{ fontSize: 13, lineHeight: 17, color: QUIET }}>{says}</T> : null}
      </View>
    </View>
  );
  if (!onPress) return <View accessible accessibilityRole={busy ? 'progressbar' : 'text'} accessibilityLiveRegion="polite" accessibilityLabel={says ? `${name}. ${says}` : name}>{line(false)}</View>;
  return <Press {...waves(z.round - 10)} role={on === undefined ? 'button' : 'radio'} label={says ? `${name}, ${says}` : name} state={on === undefined ? undefined : { selected: on, checked: on }} onPress={onPress} round={z.round - 10} sink={1}>{({ pressed }) => line(lit(pressed))}</Press>;
}
/** Lines of which one is chosen. */
export const OneOf = ({ label, children }: { label: string; children: ReactNode }) => <View accessibilityRole="radiogroup" accessibilityLabel={label}>{children}</View>;

/** A few short words side by side, of which one is chosen. */
export function Side<V extends string>({ label, items, value, onChange }: { label: string; items: [value: V, text: string][]; value: V; onChange: (to: V) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', marginHorizontal: 4, marginBottom: 2, padding: 3, borderRadius: 99, backgroundColor: 'rgba(255,255,255,.13)' }}>
      {items.map(([k, text]) => { const on = k === value; return (
        <Press {...waves(99, { flex: 1 })} key={k} role="radio" label={text} state={{ selected: on, checked: on }} onPress={() => { if (!on) onChange(k); }} round={99} sink={1} slop={{ top: 3, bottom: 3 }}>
          {({ pressed }) => <View collapsable={false} style={{ minHeight: 42, paddingHorizontal: 4, borderRadius: 99, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? 'rgba(255,255,255,.92)' : lit(pressed) ? TOUCHED : 'transparent' }}><T kind="smallStrong" num center numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontSize: 15, lineHeight: 20, color: on ? '#111316' : '#fff' }}>{text}</T></View>}
        </Press>
      ); })}
    </View>
  );
}

/** A button on a dark ground, for a card or a menu over the film. It has no glass of its own: never glass on glass. */
export function Plate({ children, icon, hint, busy, wide, onPress }: { children: string; icon?: IconName; hint?: string; busy?: boolean; /** As wide as its neighbour */ wide?: boolean; onPress: () => void }) {
  return (
    <Press {...waves(24, wide ? { flex: 1 } : undefined)} label={children} hint={hint} disabled={busy} state={{ busy: !!busy }} onPress={onPress} round={24} sink={0.97}>
      {({ pressed }) => (
        <View collapsable={false} style={{ minHeight: HIT, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 6, paddingHorizontal: wide ? 8 : 18, borderRadius: 24, backgroundColor: lit(pressed) ? 'rgba(255,255,255,.34)' : 'rgba(255,255,255,.2)' }}>
          {busy ? <Spin /> : icon && <Icon name={icon} size={18} color="#fff" bold={2.2} />}
          <T kind="smallStrong" center maxFontSizeMultiplier={1.27} style={{ fontSize: 15, lineHeight: 20, color: '#fff', flexShrink: 1 }}>{children}</T>
        </View>
      )}
    </Press>
  );
}
