import { useRef, type ComponentRef, type ReactNode } from 'react';
import type { Href } from 'expo-router';
import { FlatList, TVFocusGuideView, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { DEVICE } from '../api/device';
import { Icon, px, SIZE, T, useCover, useEdge, useLarge, usePad } from '../look';
import { Button } from './Button';
import { GROWS, Lifts, Opens, Stays } from './Opens';
import { Poster } from './pieces';
import { Press } from './Press';

interface ShelfProps<X> {
  head?: string;
  /** It leads to all of them. On a phone the heading itself is pressed and has a small arrow, on a tablet a word stands beside it. Nothing on a TV */
  more?: { label: string; onPress: () => void };
  items: X[];
  of: (item: X) => string;
  children: (item: X, i: number) => ReactNode;
  /** Of one thing on it, so a long shelf draws only what is seen */
  width?: number;
  gap?: number;
  style?: StyleProp<ViewStyle>;
}

/** A row that scrolls sideways and stops at an edge. On a TV the row remembers where the focus was in it. */
export function Shelf<X>({ head, more, items, of, children, width: said, gap: own, style }: ShelfProps<X>) {
  // On a tablet the room above and below the covers lets their shadows be whole, and the margins give it back
  const list = useRef<ComponentRef<typeof FlatList<X>>>(null), cover = useCover(), width = said ?? cover, tv = DEVICE.tv, pad = usePad() && !tv, gap = own ?? (pad ? 18 : SIZE.gap), step = width + gap, edge = useEdge(), text = tv || pad ? edge : edge + 4;
  if (!items.length) return null;
  return (
    <TVFocusGuideView autoFocus style={[{ marginHorizontal: -edge, marginBottom: tv ? px(46) : pad ? 40 : 28 }, style]}>
      {pad && head ? <Head text={head} more={more} style={{ marginHorizontal: edge }} /> : head && more && !tv ? <Onward text={head} more={more} style={{ marginHorizontal: text, marginBottom: 10 }} /> : head && <T kind="head" style={{ marginHorizontal: text, marginBottom: tv ? px(18) : 10 }}>{head}</T>}
      <FlatList
        /* A cover that comes back from its page is larger than its row, until it lands */
        style={[GROWS && { overflow: 'visible' }, pad && { marginTop: -18, marginBottom: -10 }]}
        ref={list} horizontal data={items} keyExtractor={of} showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={tv ? undefined : step} initialNumToRender={tv ? 8 : 5} windowSize={5}
        getItemLayout={(_, i) => ({ length: step, offset: step * i, index: i })} contentContainerStyle={{ paddingHorizontal: text, ...(pad ? { paddingTop: 18, paddingBottom: 26 } : { paddingVertical: tv ? px(24) : 4 }), gap }}
        renderItem={({ item, index }) => <View style={{ width }}>{children(item, index)}</View>}
      />
    </TVFocusGuideView>
  );
}

/** The name of a row on a phone that goes on as a page. All of it can be pressed, and more above and below than is seen, without taking room from the row. */
export const Onward = ({ text, more, style }: { text: string; more: { label: string; onPress: () => void }; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ flexDirection: 'row' }, style]}><Press role="link" label={`${text}. ${more.label}`} round={10} onPress={more.onPress} style={{ flexShrink: 1, marginVertical: -10, marginHorizontal: -8 }}><View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 8 }}><T kind="head" accessibilityRole="header" style={{ flexShrink: 1 }}>{text}</T><View style={{ marginTop: 2 }}><Icon name="next" size={17} tone="label3" bold={3} grows /></View></View></Press></View>
);

/** The heading of a section on a tablet, with a word beside it that leads on. */
export const Head = ({ text, more, style }: { text: string; more?: { label: string; onPress: () => void }; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ minHeight: 36, marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}><T kind="name" accessibilityRole="header" style={{ fontSize: 21, lineHeight: 26, letterSpacing: -0.5, flexShrink: 1 }}>{text}</T>{more && <Button plain onPress={more.onPress}>{more.label}</Button>}</View>
);

export interface CardProps { id: string; title: string; /** Under its name: where it is, in one or two words */ sub?: ReactNode; /** Its place in a list that has an order, large on the cover */ place?: number; /** For a screen reader, together with the title */ says?: string; none?: boolean; /** The page it opens, and its cover grows into it. Without one onPress says what happens, with one it comes before that */ to?: Href; onPress?: () => void; /** A finger lies on it, before it opens */ onNear?: () => void; onLongPress?: () => void; hold?: string; first?: boolean; onFocus?: () => void; width?: number }

/** A cover that opens its title, with its name under it. */
export function Card({ id, title, sub, place, says, none, to, onPress, onNear, onLongPress, hold, first, onFocus, width }: CardProps) {
  const large = useLarge(), wide = usePad() && !DEVICE.tv, /* A cover on a phone is narrow: what grows a little needs a second line there, and a day is never cut off */ hand = !wide && !DEVICE.tv, grown = useWindowDimensions().fontScale > 1.1, words = <>
    <T kind={DEVICE.tv ? 'smallStrong' : wide ? 'body' : 'small'} numberOfLines={large || (hand && grown) ? 2 : 1} style={{ marginTop: DEVICE.tv ? px(20) : wide ? 10 : 8, fontWeight: DEVICE.tv ? undefined : '600' }}>{title}</T>
    {typeof sub === 'string' ? <T kind="tiny" tone="label2" numberOfLines={large || hand ? 2 : 1}>{sub}</T> : sub}
  </>;
  const card = (go?: () => void) => (
    <View style={{ width }}>
      <Press onPress={go} onNear={onNear} onLongPress={onLongPress} hold={hold} first={first} onFocus={onFocus} lift={1.08} round={SIZE.poster} label={[place && `Number ${place}`, title, says ?? (typeof sub === 'string' ? sub : null)].filter(Boolean).join(', ')}>
        {/* On a phone the words belong to what is pressed, on a TV only the cover grows */}
        {place ? <View><Lifts><Poster id={id} title={title} quiet none={none} /></Lifts><Stays><Place n={place} /></Stays></View> : <Lifts><Poster id={id} title={title} quiet none={none} /></Lifts>}
        {!DEVICE.tv && words}
      </Press>
      {DEVICE.tv && <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{words}</View>}
    </View>
  );
  return to ? <Opens to={to} before={onPress}>{card}</Opens> : card(onPress);
}

/** A number on a cover. The dark under it keeps white on it at more than 4.5 to 1, also when the cover is white there. */
const DARK = 'radial-gradient(ellipse 82% 74% at 0% 0%, rgba(8,9,11,.68) 48%, rgba(8,9,11,.56) 62%, rgba(8,9,11,.32) 76%, rgba(8,9,11,.1) 90%, rgba(8,9,11,0) 100%)';
function Place({ n }: { n: number }) {
  const pad = usePad(), letters = pad ? 34 : 28;
  return (
    <View style={{ width: '100%', aspectRatio: 1, borderTopLeftRadius: SIZE.poster, overflow: 'hidden', paddingTop: pad ? 9 : 6, paddingLeft: pad ? 13 : 9, experimental_backgroundImage: DARK }}>
      <T num maxFontSizeMultiplier={1.5} style={{ fontSize: letters, lineHeight: letters + 5, letterSpacing: -0.8, fontWeight: '800', color: '#fff' }}>{String(n)}</T>
    </View>
  );
}

/** Covers in columns that fit: three on a phone, more on a tablet, six on a TV. It scrolls by itself, so it is the whole screen; head stands over it. */
export function Grid<X>({ items, of, children, columns, head, foot, inset = 'automatic' }: { items: X[]; of: (item: X) => string; children: (item: X, i: number) => ReactNode; columns: number; head?: ReactNode; foot?: ReactNode; inset?: 'automatic' | 'never' }) {
  const edge = useEdge();
  return (
    <FlatList key={columns} data={items} numColumns={columns} keyExtractor={of} contentInsetAdjustmentBehavior={inset} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" ListHeaderComponent={<>{head}</>} ListFooterComponent={<>{foot}</>} initialNumToRender={columns * 5}
      columnWrapperStyle={columns > 1 ? { gap: SIZE.gap } : undefined} contentContainerStyle={{ paddingHorizontal: edge, paddingTop: DEVICE.tv ? SIZE.edgeTop : 8, paddingBottom: 40, gap: DEVICE.tv ? px(44) : 16 }}
      renderItem={({ item, index }) => <View style={{ flex: 1 / columns, maxWidth: `${100 / columns}%` }}>{children(item, index)}</View>} />
  );
}
