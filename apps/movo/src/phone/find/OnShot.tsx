/* A card whose words lie on its picture: an episode, a trailer. All of it is one button, and what is on it, such as three dots, is another one. With large text the words stand under the picture, in the colours of the page. */
import { useEffect, useState, type ComponentRef, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Press, type PressProps } from '@/kit';
import { DROID } from '@/kit/Droid';
import { T, useCalm, useColours, useDark, useLarge } from '@/look';
import { DIM } from './Under';

/** So wide is one, and so far is it to the next. */
export const CARD = { wide: 276, large: 304, gap: 12, high: 248, clip: 189, round: 18 } as const;
const HELD = ({ on, tell }: { on: boolean; tell: (on: boolean) => void }) => { useEffect(() => tell(on), [on]); return null; };
/** The colours of its words: white on the picture. */
export function useInk() { const c = useColours(), large = useLarge(); return large ? { one: c.label, two: c.label2, large } : { one: '#ffffff', two: 'rgba(255,255,255,.8)', large }; }

interface OnShotProps extends Pick<PressProps, 'onLongPress' | 'hold' | 'atOnce' | 'hint'> {
  width: number; high: number;
  /** The picture and its dark. It fills what it lies in */
  under: ReactNode;
  /** What a screen reader says for all of it */
  aloud: string;
  /** Without it, it can't be pressed. from: the card itself, for whatever comes back to it */
  onPress?: (from: ComponentRef<typeof View> | null) => void;
  over?: string; name: string; text?: string;
  /** Its last line, and what can be pressed there */
  foot: ReactNode; end?: ReactNode;
}
export function OnShot({ width, high, under, aloud, onPress, over, name, text, foot, end, ...press }: OnShotProps) {
  const ink = useInk(), dark = useDark(), calm = useCalm(), [tall, setTall] = useState(0), [held, hold] = useState(false), [from, setFrom] = useState<ComponentRef<typeof View> | null>(null), { large } = ink, shot = Math.round((width * 9) / 16), quiet = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
  const edge = <View pointerEvents="none" style={{ position: 'absolute', inset: 0, borderRadius: CARD.round, borderWidth: 0.5, borderColor: dark ? 'rgba(255,255,255,.12)' : 'rgba(14,15,18,.1)' }} />, picture = <View {...quiet} pointerEvents="none" style={large ? { height: shot, borderRadius: CARD.round, overflow: 'hidden', backgroundColor: DIM } : { position: 'absolute', inset: 0 }}>{under}{large && edge}</View>;
  return (
    <Animated.View onLayout={(e) => setTall(e.nativeEvent.layout.height)} style={[{ width, flexGrow: 1 }, large ? null : { minHeight: high, justifyContent: 'flex-end', borderRadius: CARD.round, overflow: 'hidden', backgroundColor: DIM }, calm || DROID ? null : { transform: [{ scale: held ? 0.975 : 1 }], transitionProperty: 'transform', transitionDuration: held ? 120 : 300 }]}>
      {picture}
      {onPress ? <Press {...press} ref={setFrom} label={aloud} round={CARD.round} sink={1} wave="rgba(255,255,255,.16)" onPress={() => onPress(from)} style={{ position: 'absolute', inset: 0, borderRadius: CARD.round, overflow: 'hidden' }}>{({ pressed }) => <View style={{ height: tall }}><HELD on={pressed} tell={hold} /></View>}</Press>
        : <View accessible accessibilityLabel={aloud} pointerEvents="none" style={{ position: 'absolute', inset: 0 }} />}
      {!large && edge}
      <View pointerEvents="box-none" style={large ? { paddingTop: 10, paddingHorizontal: 2 } : { paddingHorizontal: 14, paddingBottom: 3 }}>
        <View {...quiet} pointerEvents="none">
          {over && <T kind="tiny" style={{ fontSize: 13, lineHeight: 17, fontWeight: '600', color: ink.two }}>{over}</T>}
          <T numberOfLines={large ? undefined : 1} style={{ fontSize: 16, lineHeight: 21, fontWeight: '600', letterSpacing: -0.22, color: ink.one }}>{name}</T>
          {!!text && <T kind="small" numberOfLines={large ? 4 : 2} style={{ marginTop: 1, fontSize: 14, lineHeight: 18, color: ink.two }}>{text}</T>}
        </View>
        <View pointerEvents="box-none" style={{ minHeight: 40, flexDirection: 'row', flexWrap: large ? 'wrap' : 'nowrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View {...quiet} pointerEvents="none" style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>{foot}</View>
          {end}
        </View>
      </View>
    </Animated.View>
  );
}
/** Under three dots while their menu is open. A view of its own: Android keeps the shape a view had before it got a colour, and that one has corners. */
export const Held = ({ colour }: { colour: string }) => <View pointerEvents="none" style={{ position: 'absolute', width: DROID ? 40 : 48, height: DROID ? 40 : 44, borderRadius: DROID ? 20 : 14, backgroundColor: colour }} />;
/** The words of its last line. */
export const Foot = ({ children, color }: { children: ReactNode; color: string }) => <T kind="small" num style={{ flexShrink: 1, fontSize: 14, lineHeight: 18, fontWeight: '600', color }}>{children}</T>;
