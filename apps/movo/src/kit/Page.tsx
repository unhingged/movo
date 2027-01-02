import { Stack, useIsFocused, useNavigation } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform, RefreshControl, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Side, SIZE, T, useColours, useEdge, usePane, useWide, veil, type IconName } from '../look';
import { useLittleRoom } from '../player/little';
import { Shaped, Tall } from './Bones';
import { DROID, DroidPage } from './Droid';
import { PadPage } from './Pad';
import { Press } from './Press';
import { PageAt, useAt } from './Stretch';
import type { PageProps, Scroller } from './props';

export type { PageProps };

/** A screen of the phone or the tablet, and everything under its bar scrolls. On an iPhone that is the device's own bar, on a tablet and on Android movo's (Pad.tsx, Droid.tsx). The TV has its own page, Page.tv.tsx. */
export function Page(props: PageProps) { return useContext(Side) > 0 ? <PadPage {...props} /> : DROID ? <DroidPage {...props} /> : <HandPage {...props} />; }

function HandPage({ title, tools, large, art, onRefresh, wide, most, foot, onScroll, scroller, still, behind, children }: PageProps) {
  const c = useColours(), broad = useWide(), { width, height } = usePane(), edge = useEdge(), here = useIsFocused(), bar = useHeaderHeight(), { top } = useSafeAreaInsets(), /* A film in the small window would cover the last row */ room = useLittleRoom(), [pulled, setPulled] = useState(false);
  const pull = useCallback(() => { setPulled(true); void onRefresh?.().catch(() => {}).finally(() => setPulled(false)); }, [onRefresh]);
  const { at, find } = useAt(!!art), own = useRef<Scroller | null>(null), hold = useCallback((v: Scroller | null) => { own.current = v; find(v); if (typeof scroller === 'function') scroller(v); else if (scroller) scroller.current = v; }, [scroller, find]);
  // On a tablet the device puts its large title at the edge of the window, and it can't be moved. Over a centred column the page has its own instead, and the bar says the title once that one is gone
  const limit = (wide ? most ?? 0 : 640) + edge * 2, column = broad && (!wide || (!!most && width > limit)), mine = !!large && !art && column, [gone, setGone] = useState(false), under = useRef(80);
  const moved = useTop(own, !!large && !art && !mine);
  // No colour on this view, the stack has it (phone/look.ts): with one it becomes a view of its own, the iPhone no longer finds what scrolls, and the large title stays where it is
  // The same goes for the soft edge under the bar, and for anything that stands before the list: a light belongs into the page (phone/parts/Light.tsx, within)
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: art || (mine && !gone) ? '' : title, headerLargeTitleEnabled: !!large && !art && !mine, ...(art ? { headerTransparent: true } : /* Said again, or a page whose picture went away keeps the white arrow */ { headerTintColor: c.label }), headerRight: tools ? () => <View style={{ flexDirection: 'row' }}>{tools}</View> : undefined }} />
      {behind}
      <ScrollView ref={hold} scrollEnabled={!still} contentInsetAdjustmentBehavior={art ? 'never' : 'automatic'} /* Not for the keyboard of a sheet on top of it */ automaticallyAdjustKeyboardInsets={here} /* Otherwise the page jumps under the bar when the keyboard comes: React Native doesn't count the bar */ scrollToOverflowEnabled keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" scrollEventThrottle={/* As often as the screen is drawn */ art ? 1 : 16} onScroll={(e) => { moved(e); if (mine) setGone(e.nativeEvent.contentOffset.y + bar > under.current); onScroll?.(e); }}
        refreshControl={/* Under a big picture the pull belongs to the picture */ onRefresh && !art ? <RefreshControl refreshing={pulled} onRefresh={pull} tintColor={c.label2} colors={[c.run]} progressBackgroundColor={c.card} /> : undefined}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: edge, paddingTop: art ? 0 : large ? 4 : 12, paddingBottom: 40 + room, width: '100%', maxWidth: column ? limit : undefined, alignSelf: 'center' }}>
        {mine && <View onLayout={(e) => { under.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height - 8; }} style={{ marginTop: 2.5, marginLeft: 4, marginBottom: 14 }}><T kind="big" style={{ letterSpacing: 0 }}>{title}</T></View>}
        <Tall value={Platform.OS === 'ios' && !Platform.isPad && height > width && large && !art && !mine ? top + 107 : 0}><PageAt value={art ? at : null}><Shaped value="rows">{children}</Shaped></PageAt></Tall>
      </ScrollView>
      {foot && <View style={{ paddingHorizontal: edge, paddingTop: 10, paddingBottom: 14, backgroundColor: c.ground }}>{foot}</View>}
    </View>
  );
}

/**
 * Coming from a page without a large title, such as Home, the iPhone starts the next one scrolled past its title. This moves it to its real top, once, before anybody could have scrolled.
 * Only the page's own place says whether that happened. The bar's height is a guess until the iPhone reports it, and a tab that is opened for the first time still has the guess here.
 */
function useTop(list: { current: Scroller | null }, large: boolean) {
  const nav = useNavigation(), bar = useHeaderHeight(), { top } = useSafeAreaInsets(), high = useRef(0), at = useRef<number | null>(null);
  useEffect(() => { high.current = bar; }, [bar]);
  useEffect(() => {
    if (!large || Platform.OS !== 'ios') return;
    let done = false;
    return nav.addListener('transitionEnd' as never, () => {
      if (done) return;
      done = true;
      // It stands right under a bar without its large title. That one is 54 high, and 108 on a tablet, where the tabs lie above it
      if (at.current === null || Math.abs(at.current + high.current) > 3 || high.current - top > (Platform.OS === 'ios' && Platform.isPad ? 130 : 80)) return;
      // The bar grows with the first move and pushes the page on by as much again, so the second one puts it where it belongs
      const y = -(high.current + 53), go = () => list.current?.scrollTo({ y, animated: false });
      go(); requestAnimationFrame(() => requestAnimationFrame(go));
    });
  }, [large, list, nav, top]);
  // A page whose picture went away, such as Home without movo, gets its large title only now, and stands scrolled past it too
  const was = useRef(large);
  useEffect(() => {
    const before = was.current; was.current = large;
    if (before || !large || Platform.OS !== 'ios') return;
    const n = [80, 200].map((ms) => setTimeout(() => list.current?.scrollTo({ y: -(top + (Platform.OS === 'ios' && Platform.isPad ? 108 : 54) + 53), animated: false }), ms));
    return () => n.forEach(clearTimeout);
  }, [large, list, top]);
  return useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => { at.current = e.nativeEvent.contentOffset.y; }, []);
}

/**
 * The iPhone draws the glass of the bar 4 wider than what is in it, left and right. That rim lights up under a finger, but the press would go nowhere, so whatever stands at an end reaches over it.
 * With two buttons only outwards: what is on top would take the press from the other.
 */
export const RIM = { left: { left: 8 }, right: { right: 8 }, both: { left: 8, right: 8 } } as const;

/** A button in the bar at the top. The device puts its own glass around it. dot: something new is behind it. rim: at which end of the bar's buttons it stands, both when it is the only one. */
export function Tool({ icon, label, onPress, dot, rim = 'both' }: { icon: IconName; label: string; onPress: () => void; dot?: boolean; rim?: keyof typeof RIM }) {
  const c = useColours(), beside = useContext(Side) > 0, hit = DROID && !beside ? 48 : SIZE.hit;
  return (
    <Press label={dot ? `${label}, something new` : label} onPress={onPress} round={hit / 2} slop={DROID ? undefined : RIM[rim]} style={{ width: hit, height: hit }}>
      <View style={{ width: hit, height: hit, alignItems: 'center', justifyContent: 'center', ...(beside ? { borderRadius: 22, backgroundColor: c.fill } : {}) }}>
        <Icon name={icon} size={22} />
        {dot && <View style={{ position: 'absolute', top: 9, right: 10, width: 10, height: 10, borderRadius: 10, backgroundColor: c.need, boxShadow: `0 0 0 2px ${veil(c.card, 0.8)}` }} />}
      </View>
    </Press>
  );
}
