import { useIsFocused, useNavigation } from 'expo-router';
import { useNavigationState, useRoute } from 'expo-router/react-navigation';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, RefreshControl, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, InTheDark, T, useColours, useEdge, usePane, useWide, veil } from '../look';
import { useLittleRoom } from '../player/little';
import { Shaped } from './Bones';
import { goes } from './grow';
import { useKeys } from './keys';
import { Hears, type Over } from './hears';
import { Press } from './Press';
import type { PageProps, Scroller } from './props';
import { PageAt, useAt } from './Stretch';

/* A page on an Android phone. The bar at the top is movo's own, with the numbers of prototype/demo/phone-more.css: Android's can't have a large title under it, no round ground behind its arrow and no light behind it. */

/** An Android phone or tablet, for what only that needs. */
export const DROID = Platform.OS === 'android';
const ROW = 48, UP = 2;
/** A light behind the whole page, which doesn't scroll. A poster gives it from anywhere in the page (phone/parts/Light.tsx). */
export const Lights = createContext<((light: ReactNode) => void) | null>(null);
/** The tab that is open was pressed once more: its page goes back to the top. The page that is seen puts itself here. */
export const again: { go: (() => void) | null } = { go: null };
/** The large title. It goes away with the page, and then the bar says it. */
export const BigTitle = ({ children }: { children: string }) => /* Over what comes after it: the covers of an empty page reach up to here */ <View style={{ paddingHorizontal: 4, paddingBottom: 12, zIndex: 1 }}><T kind="big" style={{ fontSize: 30, lineHeight: 36, letterSpacing: -1.2 }}>{children}</T></View>;

/** A round button of the bar while it lies on a picture */
const DARK = 'rgba(24,25,28,.82)';
interface Frame { /** Where the page begins under the bar */ top: number; onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void }
/** The bar and the light. For a page that brings its own list; everything else takes <Page>. */
export function DroidFrame({ title, tools, art, still, children }: Pick<PageProps, 'title' | 'tools' | 'art' | 'still'> & { children: (at: Frame) => ReactNode }) {
  const c = useColours(), edge = useEdge(), { top } = useSafeAreaInsets(), nav = useNavigation(), route = useRoute().key, deeper = useNavigationState((s) => s.routes[0]?.key !== route);
  const [over, setOver] = useState<Over>(null), [light, setLight] = useState<ReactNode>(null), y = useSharedValue(0), far = useSharedValue(0), past = !!over?.past, pictured = !!art;
  useEffect(() => { far.value = withTiming(past ? 1 : 0, { duration: 160 }); }, [far, past]);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => { y.value = e.nativeEvent.contentOffset.y; }, [y]);
  const seen = useAnimatedStyle(() => ({ opacity: pictured ? far.value : interpolate(y.value, [24, 56], [0, 1], 'clamp') }));
  return (
    <Hears value={setOver}><Lights value={setLight}>
      <View style={{ flex: 1, backgroundColor: c.ground }}>
        {light}
        {children({ top: art ? 0 : top + UP + ROW + 2, onScroll })}
        {!still && <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0 }}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: top + UP + ROW + 10 }, seen]}><LinearGradient colors={[c.ground, c.ground, veil(c.ground, 0)]} locations={[0, 0.74, 1]} style={{ flex: 1 }} /></Animated.View>
          <View pointerEvents="box-none" style={{ marginTop: top + UP, height: ROW, paddingLeft: edge - 8, paddingRight: edge - 4, flexDirection: 'row', alignItems: 'center' }}>
            <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'flex-start' }}>
              {deeper && <Press label="Back" round={24} onPress={() => { if (!goes.back?.()) nav.goBack(); }}><View style={{ width: ROW, height: ROW, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: art !== true ? undefined : /* On a picture it is dark in light too, as drawn */ past ? veil(c.card, 0.88) : DARK }}><View style={{ transform: [{ rotate: '180deg' }] }}><Icon name="arrow" size={21} color={art === true && !past ? '#ffffff' : undefined} /></View></View></Press>}
            </View>
            {/* The page has the same words as its heading, so a screen reader hears them once */}
            <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[{ maxWidth: 190 }, seen]}><T kind="strong" accessibilityRole="none" numberOfLines={1} maxFontSizeMultiplier={1.4}>{over?.title || title}</T></Animated.View>
            <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'flex-end' }}>{tools && <View style={{ flexDirection: 'row', borderRadius: 24, backgroundColor: art !== true ? undefined : /* As the arrow beside it */ deeper && !past ? DARK : veil(c.card, 0.86) }}>{art === true && deeper && !past ? <InTheDark>{tools}</InTheDark> : tools}</View>}</View>
          </View>
        </View>}
      </View>
    </Lights></Hears>
  );
}

export function DroidPage({ title, tools, art, onRefresh, wide, most, foot, onScroll, scroller, still, behind, children }: PageProps) {
  const c = useColours(), broad = useWide(), { width } = usePane(), edge = useEdge(), here = useIsFocused(), /* A film in the small window would cover the last row */ room = useLittleRoom(), /* The bar of the search goes up with the keyboard, and its page ends above it anyway */ lifted = useRoute().name === 'search', keys = useKeys(), [pulled, setPulled] = useState(false);
  const pull = useCallback(() => { setPulled(true); void onRefresh?.().catch(() => {}).finally(() => setPulled(false)); }, [onRefresh]);
  const { at, find } = useAt(art === true), own = useRef<Scroller | null>(null), hold = useCallback((v: Scroller | null) => { own.current = v; find(v); if (typeof scroller === 'function') scroller(v); else if (scroller) scroller.current = v; }, [scroller, find]);
  useEffect(() => { if (here) again.go = () => own.current?.scrollTo({ y: 0, animated: true }); }, [here]);
  const limit = (wide ? most ?? 0 : 640) + edge * 2, column = broad && (!wide || (!!most && width > limit));
  return (
    <DroidFrame title={title} tools={tools} art={art} still={still}>
      {({ top, onScroll: moved }) => (
        <>
          {behind}
          <ScrollView ref={hold} scrollEnabled={!still} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" scrollEventThrottle={16} onScroll={(e) => { moved(e); onScroll?.(e); }}
            refreshControl={/* Taken away, Android would build the whole list anew */ onRefresh && <RefreshControl enabled={!still} refreshing={pulled} onRefresh={pull} progressViewOffset={top} colors={[c.run]} progressBackgroundColor={c.card} />}
            contentContainerStyle={{ flexGrow: 1, paddingHorizontal: edge, paddingTop: top, paddingBottom: 18 + room + (here && !lifted ? keys : 0), width: '100%', maxWidth: column ? limit : undefined, alignSelf: 'center' }}>
            {!art && <BigTitle>{title}</BigTitle>}
            <PageAt value={art === true ? at : null}><Shaped value="rows">{children}</Shaped></PageAt>
          </ScrollView>
          {foot && <View style={{ paddingHorizontal: edge, paddingTop: 10, paddingBottom: 14, backgroundColor: c.ground }}>{foot}</View>}
        </>
      )}
    </DroidFrame>
  );
}
