import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MenuView } from '../../modules/menus';
import { Icon, T, useCalm, useDark, type IconName } from '../look';
import { DROID } from './Droid';
import { Glass } from './Glass';
import { Press } from './Press';

/** on: it has a tick, or room for one. A line that can't be pressed now stays readable. */
export interface MenuItem { key: string; label: string; sub?: string; icon?: IconName; on?: boolean; danger?: boolean; off?: boolean; onPress: () => void }
export interface MenuProps {
  /** A line stands between the groups */
  groups: MenuItem[][];
  /** What a screen reader says for the button: "More". It adds by itself that a menu opens */
  label: string;
  /** Corners of the ring that a keyboard shows */
  round?: number;
  style?: StyleProp<ViewStyle>;
  /** What the button looks like. held: a finger lies on it, or its menu is open */
  children: (held: boolean) => ReactNode;
}
/** Apple's own signs for the ones of movo, because the menu is Apple's too. */
const SIGNS: Partial<Record<IconName, string>> = { captions: 'captions.bubble', requests: 'tray.full', undo: 'arrow.uturn.backward', warn: 'exclamationmark.triangle', refresh: 'arrow.clockwise', folder: 'folder', trash: 'trash', open: 'arrow.up.right.square', check: 'checkmark', play: 'play', tv: 'tv', phone: 'iphone', download: 'arrow.down.circle', search: 'magnifyingglass', tag: 'tag', info: 'info.circle', start: 'backward.end' };

/** A button with a menu, for what somebody needs once in a while. It opens where it was pressed: the device's own on an iPhone or iPad, and on Android as Material has it. A choice closes it first. */
export function Menu(props: MenuProps) { return MenuView ? <Own {...props} /> : <Drawn {...props} />; }

function Own({ groups, label, style, children }: MenuProps) {
  const dark = useDark(), calm = useCalm(), [held, hold] = useState(false), View_ = MenuView!, all = useRef(groups);
  useEffect(() => { all.current = groups; });
  return (
    <View_ label={label} dark={dark} style={style} groups={groups.map((g) => g.map(({ key, label: title, sub, icon, on, danger, off }) => ({ key, title, sub, sign: icon && SIGNS[icon], on, danger: !!danger, off: !!off })))}
      onPick={(e) => all.current.flat().find((x) => x.key === e.nativeEvent.key)?.onPress()} onHeld={(e) => hold(e.nativeEvent.on)}>
      {/* The button over it speaks for all of it */}
      <Animated.View accessibilityElementsHidden pointerEvents="none" style={calm ? undefined : { transform: [{ scale: held ? 0.97 : 1 }], transitionProperty: 'transform', transitionDuration: 160 }}>{children(held)}</Animated.View>
    </View_>
  );
}

const WIDE = 272, SIDE = 14, IN = 220, OUT = 150;
const comes = { from: { opacity: 0, transform: [{ scale: 0.86 }] } } as const, goes = { to: { opacity: 0, transform: [{ scale: 0.94 }] } } as const, lights = { from: { opacity: 0 } } as const, fades = { to: { opacity: 0 } } as const;
interface At { x: number; y: number; width: number; height: number }

/** As the drawing has it, where the device has none of its own. */
function Drawn({ groups, label, round, style, children }: MenuProps) {
  const spot = useRef<ComponentRef<typeof View>>(null), [at, put] = useState<At | null>(null), [going, go] = useState(false), then = useRef<(() => void) | null>(null), dark = useDark(), calm = useCalm(), { width, height } = useWindowDimensions(), { top, bottom } = useSafeAreaInsets();
  const run = () => { const f = then.current; then.current = null; f?.(); };
  const close = (after?: () => void) => { then.current = after ?? null; go(true); };
  useEffect(() => { if (!going) return; const t = setTimeout(() => { put(null); go(false); /* An iPhone says itself when it is gone. A sheet can't come before */ if (Platform.OS !== 'ios') run(); }, OUT); return () => clearTimeout(t); }, [going]);
  const sign = dark ? '#fff' : '#111316', quiet = dark ? 'rgba(255,255,255,.78)' : 'rgba(17,19,22,.72)', bad = dark ? '#ff9185' : '#b3221a', rule = dark ? 'rgba(255,255,255,.16)' : 'rgba(17,19,22,.12)', touched = dark ? 'rgba(255,255,255,.1)' : 'rgba(17,19,22,.08)';
  const wide = Math.min(WIDE, width - 2 * SIDE), up = !!at && at.y > height * 0.52, mid = at ? at.x + at.width / 2 : 0, left = at && Math.round(at.width > 120 ? Math.max(SIDE, at.x - 6) : Math.min(width - wide - SIDE, Math.max(SIDE, mid - wide / 2)));
  const list = (
    <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingVertical: 6 }}>
      {groups.filter((g) => g.length).map((g, i) => (
        <View key={g[0]!.key} style={i ? { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderColor: rule } : undefined}>
          {g.map((o) => (
            <Pressable key={o.key} disabled={o.off} onPress={() => close(o.onPress)} accessible accessibilityRole="menuitem" accessibilityLabel={o.sub ? `${o.label}, ${o.sub}` : o.label} accessibilityState={{ disabled: !!o.off, ...(o.on !== undefined && { selected: o.on }) }}
              android_ripple={{ color: touched }} style={({ pressed }) => ({ minHeight: DROID ? 48 : 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 18, backgroundColor: pressed && !DROID ? touched : undefined })}>
              {o.on !== undefined && <View style={{ width: 20, height: 20, marginLeft: -4 }}>{o.on && <Icon name="check" size={20} color={sign} bold={2.6} />}</View>}
              <View style={{ flex: 1 }}><T style={{ fontSize: 17, lineHeight: 22, color: o.danger ? bad : o.off ? quiet : sign }}>{o.label}</T>{o.sub && <T style={{ fontSize: 13, lineHeight: 17, color: quiet }}>{o.sub}</T>}</View>
              {o.icon && <Icon name={o.icon} size={20} color={o.danger ? bad : o.off ? quiet : sign} />}
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
  return (
    <View ref={spot} collapsable={false} style={style}>
      <Press label={label} hint="Opens a menu" round={round} state={{ expanded: !!at }} onPress={() => spot.current?.measureInWindow((x, y, w, h) => put({ x, y, width: w, height: h }))}>{({ pressed }) => children(pressed || !!at)}</Press>
      <Modal visible={!!at} transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={() => close()} onDismiss={run}>
        {at && (
          <View style={{ flex: 1 }} accessibilityViewIsModal onAccessibilityEscape={() => close()}>
            {/* Beside it means no. A screen reader leaves with Back */}
            <Pressable accessible={false} importantForAccessibility="no" focusable={false} onPress={() => close()} style={{ position: 'absolute', inset: 0 }} />
            <Animated.View accessibilityRole="menu" style={[{ position: 'absolute', left: left!, width: wide, maxHeight: Math.min(height * 0.6, up ? at.y - top - 16 : height - at.y - at.height - bottom - 16), transformOrigin: [mid - left!, up ? '100%' : 0, 0], animationName: going ? (calm ? fades : goes) : calm ? lights : comes, animationDuration: going ? OUT : IN, animationTimingFunction: going ? 'ease-in' : 'ease-out', animationFillMode: 'both' }, up ? { bottom: height - at.y + 8 } : { top: at.y + at.height + 8 }]}>
              {DROID ? <View style={{ borderRadius: 20, overflow: 'hidden', backgroundColor: dark ? '#26272b' : '#f1f1f4', elevation: 8, maxHeight: '100%' }}>{list}</View> : <Glass round={26} style={{ maxHeight: '100%' }}>{list}</Glass>}
            </Animated.View>
          </View>
        )}
      </Modal>
    </View>
  );
}
