import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { FILM_GLASS, Over, Press } from '@/kit';
import { Icon, T, useCalm, type IconName } from '@/look';
import type { Sizes } from './sizes';
import { waves } from './waves';

/* What one presses on the picture. Each lies in glass of its own or in one pill with its neighbours, and fades by itself. */

/** Under a finger: the device's glass answers by itself. A surface gets lighter */
const LIT = 'rgba(255,255,255,.2)', DROID = Platform.OS === 'android';
export interface Seen { /** It is there. Fading out, nobody can press it any more */ seen: boolean; z: Sizes }
/* Not collapsable: otherwise the view goes and comes with these, and glass that is taken out for a moment stands there without its glass */
const gone = (seen: boolean) => ({ collapsable: false, pointerEvents: seen ? ('auto' as const) : ('none' as const), accessibilityElementsHidden: !seen, importantForAccessibility: seen ? ('auto' as const) : ('no-hide-descendants' as const) });

/** Whoever hears the screen comes back to the button when what it opened is closed. */
function useBack(open?: boolean) {
  const me = useRef<ComponentRef<typeof View>>(null), was = useRef(false);
  useEffect(() => { if (was.current && !open) { const t = setTimeout(() => { if (me.current) AccessibilityInfo.sendAccessibilityEvent(me.current as never, 'focus'); }, 320); was.current = false; return () => clearTimeout(t); } was.current = !!open; }, [open]);
  return me;
}

/** One sign in a circle. */
export function Disc({ size, icon, label, seen, onPress, children, style }: Omit<Seen, 'z'> & { size: number; icon?: IconName; label: string; onPress: () => void; children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const calm = useCalm(), sign = children ?? <Icon name={icon!} size={24} color="#fff" bold={1.9} />;
  return (
    <View {...gone(seen)} style={style}>
      <Press {...waves(size / 2)} label={label} onPress={onPress} round={size / 2} sink={FILM_GLASS || calm ? 1 : DROID ? 1 : 0.94}>
        {({ pressed }) => <Over round={size / 2} seen={seen} answers style={{ width: size, height: size }} inner={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed && !FILM_GLASS && !DROID ? LIT : undefined }}>{sign}</Over>}
      </Press>
    </View>
  );
}

export interface InPill { key: string; icon: IconName; label: string; onPress: () => void; /** What it opened is open */ open?: boolean; /** The device brings this one itself */ own?: ReactNode }
/** Several signs in one glass. */
export function Pill({ items, label, seen, z, style }: Seen & { items: InPill[]; /** What they have in common, for a screen reader */ label: string; style?: StyleProp<ViewStyle> }) {
  const one = items.length < 2 ? z.hit : 54;
  if (!items.length) return null;
  return (
    <View {...gone(seen)} style={style}>
      <Over round={z.hit / 2} seen={seen} answers style={{ height: z.hit }} inner={{ flexDirection: 'row', height: z.hit, borderRadius: z.hit / 2, overflow: 'hidden' }}>
        {items.map((x) => x.own ? <View key={x.key} style={{ width: one, height: z.hit }}>{x.own}</View> : <Sign key={x.key} of={x} wide={one} z={z} />)}
      </Over>
    </View>
  );
}
function Sign({ of: x, wide, z }: { of: InPill; wide: number; z: Sizes }) {
  const me = useBack(x.open);
  return (
    <Press {...waves(z.hit / 2)} ref={me} label={x.label} onPress={x.onPress} state={x.open === undefined ? undefined : { expanded: x.open }} round={z.hit / 2} sink={1}>
      {({ pressed }) => <View style={{ width: wide, height: z.hit, borderRadius: z.hit / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: x.open ? 'rgba(255,255,255,.24)' : pressed && !DROID ? LIT : undefined }}><Icon name={x.icon} size={23} color="#fff" /></View>}
    </Press>
  );
}

/** A word under the bar. Its height comes from the text. */
export function Word({ children, seen, z, open, onPress }: Seen & { children: string; open?: boolean; onPress: () => void }) {
  const me = useBack(open);
  return (
    <View {...gone(seen)}>
      <Press {...waves(z.word / 2)} ref={me} label={children} onPress={onPress} state={open === undefined ? undefined : { expanded: open }} round={z.word / 2} sink={FILM_GLASS || DROID ? 1 : 0.96} slop={{ top: 2, bottom: 2 }}>
        {({ pressed }) => (
          <Over round={z.word / 2} seen={seen} answers style={{ minHeight: z.word }} inner={{ minHeight: z.word, paddingHorizontal: 16, paddingVertical: 4, borderRadius: z.word / 2, justifyContent: 'center', backgroundColor: open ? 'rgba(255,255,255,.92)' : pressed && !FILM_GLASS && !DROID ? LIT : undefined }}>
            <T kind="smallStrong" maxFontSizeMultiplier={1.34} numberOfLines={1} style={{ color: open ? '#111316' : '#fff' }}>{children}</T>
          </Over>
        )}
      </Press>
    </View>
  );
}
