import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode } from 'react';
import { FlatList, Platform, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { Easing, LinearTransition, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { Among, InAmong } from './among';
import { END, last, LINE } from './focus';
import { InRoom } from './keep';
import { Beside } from './Line';
import { FOLDS, SOFT } from './move';
import { pt, SIDE, WIDE } from './pt';
import { COVER, ROW } from './sizes';
import { COMES, Fold, GOES } from './Quiet';
import { Sign } from './Sign';
import { Spot, Upward } from './Spot';
import { Block, Rises } from './Room';
import { useWithin } from './Step';
import { Way as Path } from './Way';
import { useStrong, W } from './W';

/** Where a row is, and where it goes for each thing in it: it stands until the next one would be cut off, and then goes just so far that this one is whole, as on an Apple TV. In points of the drawing. */
class Way {
  now = 0;
  calm = false;
  /** Moves the row itself. An Apple TV leaves a row alone when somebody comes into it from above and what they get to can already be seen */
  pull?: (to: number) => void;
  /** Where the chosen one stands now, from the left of the screen. null: none in this row is chosen */
  tells?: (left: number | null) => void;
  private here = false;
  private inside = false;
  private ears = new Set<() => void>();
  constructor(readonly width: number, readonly gap: number, public n: number, /** A card of its own before the first one, and how wide it is */ readonly lead = 0, begins = 0) { this.now = begins * (width + gap); }
  hear = (f: () => void) => { this.ears.add(f); return () => void this.ears.delete(f); };
  /** -1: the card before the first one */
  at = (i: number) => (i < 0 ? 40 : 40 + (this.lead ? this.lead + this.gap : 0) + i * (this.width + this.gap));
  to(i: number) {
    const x = this.at(i), end = x + (i < 0 ? this.lead : this.width), most = Math.max(0, this.at(this.n) - this.gap + 40 - WIDE), now = Math.min(this.now, most);
    // Whoever comes in from above finds it as it was, if the whole of it can be seen
    const rim = this.calm && !this.inside ? 0 : 40;
    return x < now + rim ? Math.max(0, x - 40) : end > now + WIDE - rim ? Math.min(most, end + 40 - WIDE) : now;
  }
  go(i: number) { const to = this.to(i), was = this.now, x = this.at(i); this.now = to; this.tells?.(x - to); if (!this.here && to !== was && x >= was && x + (i < 0 ? this.lead : this.width) <= was + WIDE) this.pull?.(to); this.here = true; if (this.calm && !this.inside) { this.inside = true; this.ears.forEach((f) => f()); } else if (to !== was) this.ears.forEach((f) => f()); }
  enter(on: boolean) { this.here = on; if (!on) this.tells?.(null); if (this.calm && !on && this.inside) { this.inside = false; this.ears.forEach((f) => f()); } }
}
/** One thing of a row. It says where the row has to stand when it is chosen. */
function Slot({ way, i, own, children }: { way: Way; i: number; own?: (v: ComponentRef<typeof View> | null) => void; children: ReactNode }) {
  const at = useSyncExternalStore(way.hear, () => way.at(i) - way.to(i));
  return <View ref={own} collapsable={false} {...{ scrollSnapOffset: pt(at) }} onFocus={() => way.go(i)} style={{ width: pt(i < 0 ? way.lead : way.width) }}>{children}</View>;
}

/** How white the names of rows are on this page. A brighter ground needs more. */
export const Names = createContext(ROW.ink);
/** What the name of a row has to know: how wide it is, and whether the chosen one stands under it. */
interface Above { up: SharedValue<number>; wide: number; on: boolean }
export function useAbove() { const up = useSharedValue(0); return useMemo((): Above => ({ up, wide: 0, on: false }), []); }
/** Up at once, back slowly, as an Apple TV does it. With less motion it is there without a way. */
const UP = { duration: 100, easing: Easing.out(Easing.quad) }, BACK = { stiffness: 158, damping: 25.1, mass: 1 };
const AWAY = ROW.away;
/** An Android TV has a ring around what is chosen. The name goes so much further up, or the ring would run into its letters. */
const RING = Platform.OS === 'android' ? 6 : 0;
const above = (h: Above, left: number | null) => { const on = left !== null && left - AWAY < SIDE / pt(1) + h.wide; if (on === h.on) return; h.on = on; h.up.value = on ? withTiming(1, UP) : withSpring(0, BACK); };
/** The same for a line that isn't a row of its own: which of its things is chosen, by their places. null: none. */
export const under = (h: Above, k: number | null, step: number) => above(h, k === null ? null : SIDE / pt(1) + k * step);
/** The name of a row. It belongs to what is under it. of: it makes room while the chosen picture grows right under it, and only then. by: how much that one grows at its top. */
export function Heading({ of: h, by = AWAY, under = ROW.over, children }: { of?: Above; by?: number; under?: number; children: string }) {
  const ink = useInkOfNames(), still = useSharedValue(0), up = h?.up ?? still, far = -pt(by + RING), goes = useAnimatedStyle(() => ({ transform: [{ translateY: far * up.value }] }));
  return <Rises style={{ marginHorizontal: SIDE, marginBottom: pt(under) }}><Animated.View onLayout={h && ((e) => { h.wide = e.nativeEvent.layout.width / pt(1); })} style={[{ alignSelf: 'flex-start' }, goes]}><W size={ROW.size} high={ROW.line} weight="600" accessibilityRole="header" style={{ color: `rgba(255,255,255,${ink})` }}>{children}</W></Animated.View></Rises>;
}
const useInkOfNames = () => useStrong()(useContext(Names));
/** So far the plate under a chosen name goes past its words, at the sides and above and below. */
const PLATE = { side: 10, over: 6 };
/**
 * The name of a row that leads to all of it. Up from anywhere in the row gets to it, and Down from it to where one was. Whoever comes down from the row above goes past it, or every second press on the way through a page would end at a name.
 * here: the focus is in the row or on this. back: what in the row had it.
 */
function Onward({ of: h, by, under, here, back, onHere, onPress, hand, children }: { of: Above; by: number; under: number; here: boolean; back: unknown; onHere: (on: boolean) => void; onPress: () => void; hand: (v: ComponentRef<typeof View> | null) => void; children: string }) {
  // Only the value goes into the movement, never all of h: while building, whatever goes in there is locked, and then nobody can write into it any more
  const ink = useInkOfNames(), up = h.up, far = -pt(by + RING), goes = useAnimatedStyle(() => ({ transform: [{ translateY: far * up.value }] })), [own, setOwn] = useState<ComponentRef<typeof View> | null>(null), [on, setOn] = useState(false), [wide, setWide] = useState(0);
  const take = useMemo(() => (v: ComponentRef<typeof View> | null) => { setOwn(v); hand(v); }, [hand]), tell = (x: boolean) => { setOn(x); onHere(x); };
  return (
    <Rises style={{ marginHorizontal: SIDE, marginBottom: pt(under) }}>
      <View {...LINE}>
        <Animated.View onLayout={(e) => { const w = e.nativeEvent.layout.width; h.wide = w / pt(1); setWide(w); }} style={[{ alignSelf: 'flex-start' }, goes]}>
          <Spot ref={take} look="head" round={pt(10)} role="link" label={`${children}. Show all`} reach={here} down={back} onFocus={() => tell(true)} onBlur={() => tell(false)} onPress={onPress} style={{ marginHorizontal: pt(-PLATE.side), marginVertical: pt(-PLATE.over) }} inner={{ flexDirection: 'row', alignItems: 'center', gap: pt(5), paddingHorizontal: pt(PLATE.side), paddingVertical: pt(PLATE.over) }}>
            {(is) => { const white = `rgba(255,255,255,${is ? 1 : ink})`; return <><W size={ROW.size} high={ROW.line} weight="600" accessibilityRole="header" numberOfLines={1} style={{ color: white }}>{children}</W><Sign name="next" size={11} bold={3.4} color={white} /></>; }}
          </Spot>
        </Animated.View>
      </View>
      {/* An Apple TV looks straight up and down. From further right the rest of the line leads to the name, and from the name a strip under it back to where one was. An Android TV is told both */}
      {Platform.OS !== 'android' && <><Path to={here && !on ? own : null} style={{ position: 'absolute', left: wide + pt(PLATE.side + 4), right: -SIDE, top: 0, bottom: 0 }} /><Path to={on ? back : null} style={{ position: 'absolute', left: -SIDE, right: -SIDE, bottom: pt(-under - 1), height: pt(1) }} /></>}
    </Rises>
  );
}
/** How much a picture grows at its top: its longer side always grows by the same step. */
export const grows = (width: number, high: number) => AWAY * Math.min(1, high / width);

/** For a row that things are taken off or put back on: what goes fades away, and the others close the gap. Only what really is new fades in, not what the list draws while it runs. */
const CLOSES = LinearTransition.duration(FOLDS).easing(SOFT);
interface Cell<X> { item: X; children: ReactNode; style?: StyleProp<ViewStyle>; onLayout?: ViewProps['onLayout']; onFocusCapture?: ViewProps['onFocusCapture'] }
function useMoves<X>(items: X[], of: (x: X) => string) {
  const had = useRef<Set<string>>(undefined), comes = useRef(new Set<string>()), was = useRef(items);
  had.current ??= new Set(items.map(of));
  if (was.current !== items) { const now = items.map(of), before = had.current; if (now.some((k) => !before.has(k))) comes.current = new Set(now.filter((k) => !before.has(k))); had.current = new Set(now); was.current = items; }
  return useMemo(() => function Moves({ item, children, style, onLayout, onFocusCapture }: Cell<X>) {
    return <Animated.View layout={CLOSES} entering={comes.current.has(of(item)) ? COMES : undefined} exiting={GOES} style={style} onLayout={onLayout} onFocusCapture={onFocusCapture}>{children}</Animated.View>;
  }, []);
}

export interface TrackProps<X> {
  items: X[];
  of: (x: X) => string;
  /** How wide one is, and what is between two, in points of the drawing */
  width: number;
  gap?: number;
  /** How high one is, where it isn't a cover */
  high?: number;
  /** What stands in it is cut out of the wide picture of a title, and not its cover: how round it is, and by how much it grows when it is chosen */
  cut?: Among['cut'];
  /** Over and under the row, inside of it: what is chosen grows into that */
  head?: number;
  foot?: number;
  /** Whoever comes in from above or below finds the row as it was, if what they get to can be seen */
  calm?: boolean;
  /** This many are always there, also far at the right */
  ready?: number;
  /** Only what can be seen is made for now, and nothing to the side of that */
  few?: boolean;
  /** So many of them are made at first, and the others right after that: it comes while somebody is on the way to it */
  halves?: number;
  /** It begins with this one, at the left. What is before it is one step away */
  begins?: number;
  /** A card of its own before the first one, and how wide it is */
  lead?: { width: number; draw: ReactNode } | null;
  /** Its name, which makes room for what is chosen */
  heading?: Above;
  /** Something can be taken off it while somebody looks */
  moves?: boolean;
  label?: string;
  style?: StyleProp<ViewStyle>;
  children: (x: X, i: number) => ReactNode;
}
/** What runs to the side, as wide as the screen. */
export function Track<X>({ items, of, width, high = width * 1.5, cut, gap = 20, head = 16, foot = 18, calm = false, ready = 0, few, halves, begins = 0, lead, heading, moves, label, style, children }: TrackProps<X>) {
  const beside = useContext(Beside), Moves = useMoves(items, of), way = useMemo(() => new Way(width, gap, 0, lead?.width, lead ? 0 : begins), [width, gap, lead?.width]), draw = useRef(children), within = useWithin((on) => way.enter(on)), list = useRef<FlatList<X>>(null);
  if (Platform.OS === 'ios') way.pull = (to) => list.current?.scrollToOffset({ offset: pt(to), animated: true });
  // A short row leaves the right side of the screen empty. Whoever comes past there gets to its last one, and not over it into the row after
  const [last, setLast] = useState<ComponentRef<typeof View> | null>(null), free = way.at(items.length);
  way.tells = heading && ((left) => above(heading, left)); way.n = items.length; way.calm = calm; draw.current = children;
  const box = useRef<ComponentRef<typeof View>>(null), among: Among = useMemo(() => new Among({
    rect: (i) => { const b = (box.current as { getBoundingClientRect?: () => { left: number; top: number } } | null)?.getBoundingClientRect?.(); return b ? { x: b.left + pt(way.at(i) - way.now), y: b.top + pt(head), w: pt(width), h: pt(high) } : null; },
    bring: (i, _room, then) => { way.now = way.to(i); list.current?.scrollToOffset({ offset: pt(way.now), animated: false }); among.view(among.ids[i]!, then); },
  }), [way, head, width, high]), seen = among.seen, covers = useAnimatedStyle(() => ({ opacity: seen.value }));
  among.ids = useMemo(() => items.map(of), [items]); among.cut = cut;
  return (
    <InAmong value={among}><Animated.View ref={box} collapsable={false} {...(beside ? END : LINE)} onFocus={within.onFocus} onBlur={within.onBlur} style={[style, covers]}>
      <FlatList
        ref={list} horizontal data={items} CellRendererComponent={moves ? Moves as never : undefined} keyExtractor={of} showsHorizontalScrollIndicator={false} snapToAlignment={'item' as never} removeClippedSubviews={false} initialNumToRender={halves ?? Math.max(ready, Math.ceil(WIDE / (width + gap)) + 2)} windowSize={few ? 1 : 5} accessibilityLabel={label}
        initialScrollIndex={begins && !lead ? begins : undefined} ListHeaderComponent={lead ? <Slot way={way} i={-1}>{lead.draw}</Slot> : undefined}
        getItemLayout={(_, i) => ({ length: pt(width + gap), offset: pt((lead ? lead.width + gap : 0) + (width + gap) * i), index: i })} style={{ overflow: 'visible' }} contentContainerStyle={{ paddingHorizontal: SIDE, paddingTop: pt(head), paddingBottom: pt(foot), gap: pt(gap) }}
        renderItem={({ item, index }) => <Slot way={way} i={index} own={index === items.length - 1 ? setLast : undefined}>{draw.current(item, index)}</Slot>}
      />
      {free < WIDE - SIDE / pt(1) && <Path to={last} style={{ position: 'absolute', left: pt(free), right: 0, top: pt(head), bottom: pt(foot) }} />}
    </Animated.View></InAmong>
  );
}

export interface ShelfProps<X> extends Omit<TrackProps<X>, 'head' | 'heading' | 'style'> {
  head?: string;
  /** All of this row is a page, and its name leads there. Only when there is more than stands in it */
  onAll?: () => void;
  /** Until the next one begins */
  after?: number;
  /** Between the words over it and the row */
  under?: number;
  /** So far its name goes up over the chosen one, where neither of these is right */
  up?: number;
  /** How high its pictures are. Without it they are covers, and the chosen one gets longer (Long.tsx) */
  high?: number;
}
/** A row that runs to the side. In the focus its pictures come to the middle of the screen. */
export function Shelf<X>({ head, onAll, after = ROW.after, under = ROW.over, up, high, foot = 18, items, ...rest }: ShelfProps<X>) {
  const name = useAbove(), tall = high ?? rest.width * 1.5, by = up ?? (rest.cut ? rest.cut.more / pt(2) : high ? grows(rest.width, tall) : COVER.up), room = useContext(InRoom), over = useContext(Upward), [all, setAll] = useState<ComponentRef<typeof View> | null>(null), [here, setHere] = useState(false), back = useRef<unknown>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // From one thing to the next it is gone for a moment. And while the menu or another page has the focus it comes back to the name, so the name has to stay where it can be found
  const stays = (on: boolean) => { clearTimeout(timer.current); if (on) setHere(true); else timer.current = setTimeout(() => { if (!all || room?.back !== all) setHere(false); }, 80); };
  // With its last one the row closes, and what is under it comes up
  return (
    <Fold open={items.length > 0}><Block pictures={{ above: head ? ROW.line + under : 0, high: tall }} style={{ marginHorizontal: -SIDE, marginBottom: pt(after - foot) }}>
      {head && (onAll ? <Onward of={name} by={by} under={under} here={here} back={back.current} onHere={stays} onPress={onAll} hand={setAll}>{head}</Onward> : <Heading of={name} by={by} under={under}>{head}</Heading>)}
      <Upward value={onAll ? all : over}><View onFocus={onAll && (() => { back.current = last.view; stays(true); })} onBlur={onAll && (() => stays(false))}><Track items={items} high={high} foot={foot} heading={head ? name : undefined} style={{ marginTop: pt(-16) }} {...rest} /></View></Upward>
    </Block></Fold>
  );
}
