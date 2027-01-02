import { BlurView } from 'expo-blur';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Clear, useGlass } from './Clear';
import { frame, useLeaving } from './keep';
import { FADES, LEAVES } from './move';
import { ART, HIGH, pt, WIDE } from './pt';
import { Sign, type SignName } from './Sign';
import { Spot } from './Spot';
import { OnArt, useOn, W } from './W';

/* A small menu on the button it belongs to: below it where there is room, else above. The page stays visible. After .tp-pop in prototype/title/tv.css. */
interface Box { x: number; y: number; w: number; h: number }
type Measured = { measureInWindow?: (f: (x: number, y: number, w: number, h: number) => void) => void } | null | undefined;
const DROID = Platform.OS === 'android', WIDTH = 340, MOST = 420, OFF = 10, EDGE = 28, Blur = Animated.createAnimatedComponent(BlurView);

/** from: the button. left: how far from its left side the menu begins, in points of the drawing: a circle is narrower than the word under it. beside: it stands at the right of the button, for one of several under each other. */
export const openPop = (from: () => unknown, draw: () => ReactNode, left = 0, beside = false) => frame.open(() => <Pop from={from} left={left} beside={beside}>{draw()}</Pop>, undefined, true);
function Pop({ from, left, beside, children }: { from: () => unknown; left: number; beside: boolean; children: ReactNode }) {
  const [box, setBox] = useState<Box>(), [tall, setTall] = useState(0), on = useSharedValue(0), seen = useAnimatedStyle(() => ({ opacity: Math.max(0.02, on.value) })), blur = useAnimatedProps(() => ({ intensity: 50 * on.value }));
  // A picture that comes late moves the page, and the menu goes with its button
  useEffect(() => { const look = () => (from() as Measured)?.measureInWindow?.((x, y, w, h) => setBox((was) => (was && was.x === x && was.y === y && was.h === h ? was : { x, y, w, h }))); look(); const all = [120, 500].map((ms) => setTimeout(look, ms)); return () => all.forEach(clearTimeout); }, []);
  const ready = !!box && tall > 0, clear = useGlass(), leaves = useLeaving();
  useEffect(() => { if (leaves) on.value = withTiming(0, { duration: LEAVES, reduceMotion: FADES }); else if (ready) on.value = withTiming(1, { duration: 150, reduceMotion: FADES }); }, [ready, leaves]);
  // In points of the drawing. What is chosen is drawn larger, but it is measured as it lies
  const b = box ? { x: box.x / pt(1), y: box.y / pt(1), w: box.w / pt(1), h: box.h / pt(1) } : { x: EDGE, y: 0, w: 0, h: 0 }, want = tall + 20, below = HIGH - (b.y + b.h) - OFF - EDGE, above = b.y - OFF - EDGE, up = below < Math.min(want, 340) && above > below, high = Math.min(MOST, want, beside ? MOST : up ? above : below), x = Math.min(Math.max(EDGE, beside ? b.x + b.w + OFF : b.x + left), WIDE - WIDTH - EDGE), /* Beside it its first line stands as high as the button, if all of it has room there */ y = beside ? Math.max(EDGE, Math.min(b.y - 5, HIGH - EDGE - high)) : up ? b.y - OFF - high : b.y + b.h + OFF, round = pt(DROID ? 20 : 26);
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View accessibilityRole="menu" style={{ position: 'absolute', left: pt(x), top: pt(y), width: pt(WIDTH), height: pt(tall ? high : MOST), borderRadius: round }}>
        {/* Blur doesn't show in something that fades as a whole. So each part comes by itself */}
        {clear ? <Clear thick round={26} seen={ready && !leaves} ms={150} /> : <>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: round, boxShadow: DROID ? `0 ${pt(8)}px ${pt(24)}px rgba(0,0,0,.45)` : `0 ${pt(24)}px ${pt(60)}px ${pt(-16)}px rgba(0,0,0,.6)` }, seen]} />
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: round, overflow: 'hidden' }]}>
          {!DROID && <Blur tint="dark" animatedProps={blur} style={StyleSheet.absoluteFill} />}
          <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: round, backgroundColor: DROID ? '#26272b' : 'rgba(44,45,50,.66)', boxShadow: DROID ? undefined : `inset 0 ${pt(0.75)}px 0 rgba(255,255,255,.3), inset 0 0 0 ${pt(0.75)}px rgba(255,255,255,.12)` }, seen]} />
        </View></>}
        <Animated.View style={[{ flex: 1, borderRadius: round, overflow: 'hidden' }, seen]}>
          <ScrollView showsVerticalScrollIndicator={false} snapToAlignment={'item' as never} scrollEnabled={want > high + 1} onContentSizeChange={(_w, h) => setTall(h / pt(1) - 20)} contentContainerStyle={{ padding: pt(10) }}><OnArt value>{children}</OnArt></ScrollView>
        </Animated.View>
      </View>
    </View>
  );
}
/** Closes the menu, and then does it. */
export const then = (does: () => void) => () => { frame.shut(); does(); };

export interface ItemProps { title: string; sub?: string; /** Something is missing there */ need?: boolean; icon?: SignName; danger?: boolean; /** One of several: this one or not. With toggle it is a switch */ on?: boolean; toggle?: boolean; first?: boolean; label?: string; onPress: () => void }
/** One line of it. */
export function Item({ title, sub, need, icon, danger, on, toggle, first, label, onPress }: ItemProps) {
  const pick = on !== undefined && !toggle;
  return (
    <Spot look="item" round={pt(16)} first={first} label={label ?? [title, sub].filter(Boolean).join(', ')} role={toggle ? 'switch' : pick ? 'radio' : 'menuitem'} state={on === undefined ? undefined : { checked: on }} onPress={onPress} inner={{ minHeight: pt(46), flexDirection: 'row', alignItems: 'center', gap: pt(12), paddingVertical: pt(7), paddingHorizontal: pt(14) }}>
      {(chosen) => {
        const white = chosen && !DROID, red = danger ? (white ? '#a81f17' : chosen ? '#ffc4bd' : '#ff9b90') : undefined;
        return <>
          {pick && <View style={{ width: pt(18), opacity: on ? 1 : 0 }}><Sign name="check" size={18} bold={2.8} /></View>}
          <View style={{ flex: 1, minWidth: 0 }}>
            <W size={14.5} high={19} weight={pick && on ? '700' : '500'} style={red ? { color: red } : undefined}>{title}</W>
            {!!sub && <W size={11.5} high={15} weight={need ? '600' : '400'} style={{ color: need ? (white ? '#874700' : chosen ? '#fff' : '#ffb765') : white ? '#3d4149' : chosen ? '#fff' : 'rgba(255,255,255,.78)' }}>{sub}</W>}
          </View>
          {icon && <Sign name={icon} size={21} color={red} />}
          {toggle && <Switch on={!!on} />}
        </>;
      }}
    </Spot>
  );
}
function Switch({ on }: { on: boolean }) {
  const white = useOn();
  return <View style={{ width: pt(51), height: pt(31), borderRadius: pt(16), backgroundColor: on ? (white ? '#1c8a45' : '#2f9e5b') : white ? 'rgba(14,15,18,.3)' : 'rgba(255,255,255,.2)' }}><Animated.View style={{ position: 'absolute', left: pt(2), top: pt(2), width: pt(27), height: pt(27), borderRadius: pt(14), backgroundColor: '#fff', boxShadow: `0 ${pt(1)}px ${pt(4)}px rgba(0,0,0,.3)`, transform: [{ translateX: on ? pt(20) : 0 }], transitionProperty: 'transform', transitionDuration: 220 }} /></View>;
}
export const Rule = () => <View style={{ height: pt(1), marginVertical: pt(7), marginHorizontal: pt(14), backgroundColor: 'rgba(255,255,255,.16)' }} />;
