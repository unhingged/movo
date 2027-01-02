import { useIsFocused, useNavigation } from 'expo-router';
import { useNavigationState, useRoute } from 'expo-router/react-navigation';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, RefreshControl, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InTheDark, OVER, RIM_PAD, Side, T, Tinted, useColours, usePane, veil, type Colours } from '../look';
import { HIGH } from './bar';
import { DROID, Lights } from './Droid';
import { Hears, type Over } from './hears';
import { goes } from './grow';
import { useHere } from './here';
import { useLittleRoom } from '../player/little';
import { Shaped } from './Bones';
import { Button } from './Button';
import type { PageProps, Scroller } from './props';
import { PageAt, useAt } from './Stretch';

/* A page on a tablet: the web app's, beside its side list. The bar at the top is movo's own, because the device's can't stand on the line of the text. */

const COLUMN = 816;
/** In the bar over a picture, what one can press lies on dark glass. */
const TOOLS: Partial<Colours> = { ...OVER, fill: 'rgba(18,19,22,.42)', fill2: 'rgba(18,19,22,.62)', card: 'rgba(18,19,22,.42)' };
/** A picture lies behind the bar: it says so, and when it is past. */
export function useBarOver(title: string, past: boolean) {
  const hear = useContext(Hears);
  useEffect(() => { hear({ title, past }); }, [hear, title, past]);
  useEffect(() => () => hear(null), [hear]);
}

interface Frame { /** Where the page begins under the bar */ top: number; left: number; right: number; /** For the list's scrollsToTop. An iPad sends it to its top when somebody presses this high up, and the Back button of the page above lies there: with it the list would lose its place */ up: boolean; onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void }
/** The bar and the room under it. For a page that brings its own list; everything else takes <Page>. column: how wide its text gets, nothing: all of it. */
export function PadFrame({ title, tools, art, named, field, column = Infinity, children }: Pick<PageProps, 'title' | 'tools' | 'art' | 'named' | 'field'> & { column?: number; children: (at: Frame) => ReactNode }) {
  const c = useColours(), side = useContext(Side), { width } = usePane(), inset = useSafeAreaInsets(), nav = useNavigation(), route = useRoute().key, deeper = useNavigationState((s) => s.routes[0]?.key !== route), up = useHere(), down = Math.max(0, inset.top - 10), rim = Math.max(RIM_PAD, (width - column) / 2);
  const [over, setOver] = useState<Over>(null), /* The screen of an Android tablet can't be painted with a light either, so there it lies behind the page (kit/Droid.tsx) */ [light, setLight] = useState<ReactNode>(null), [moved, setMoved] = useState(false), [bar, setBar] = useState(HIGH + down), on = !!art && !!over && !over.past, ground = art ? moved || !!over?.past : moved;
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => setMoved(e.nativeEvent.contentOffset.y > 4), []), name = art && !named ? (over && !over.past ? '' : over?.title ?? '') : title, one = art && !named;
  const ink = on ? OVER : null, shade = on ? 'rgba(18,19,22,1)' : c.ground, inside = (
    <View onLayout={(e) => setBar(Math.round(e.nativeEvent.layout.height))} pointerEvents="box-none" style={{ position: 'absolute', left: side, right: 0, top: 0 }}>
      {ground && <LinearGradient pointerEvents="none" colors={on ? [veil(shade, 0.5), veil(shade, 0.34), veil(shade, 0)] : [veil(shade, 0.96), veil(shade, 0.88), veil(shade, 0)]} locations={[0, 0.62, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: -14 }} />}
      <View pointerEvents="box-none" style={{ minHeight: HIGH, marginTop: down, paddingTop: 16, paddingBottom: 12, paddingHorizontal: rim, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {deeper && <Button round icon="back" label="Back" onPress={() => { if (!goes.back?.()) nav.goBack(); }} />}
        {field ?? <View pointerEvents="none" style={{ flexGrow: 1, flexShrink: 1, minWidth: tools ? undefined : 0 }}>{!!name && (one ? <T kind="strong" accessibilityRole="header" numberOfLines={1}>{name}</T> : <T kind="title" numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ fontSize: 29, lineHeight: 34, letterSpacing: -1.04 }}>{name}</T>)}</View>}
        {tools && <Tinted by={on ? TOOLS : null}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0 }}>{tools}</View></Tinted>}
      </View>
    </View>
  );
  return (
    <Hears value={setOver}><Lights value={DROID ? setLight : null}>
      <View style={{ flex: 1 }}>
        {light}
        {children({ top: art ? 0 : bar + 10, left: side + rim, right: rim, up, onScroll })}
        {on ? <InTheDark><Tinted by={ink}>{inside}</Tinted></InTheDark> : inside}
      </View>
    </Lights></Hears>
  );
}

export function PadPage({ title, tools, art, named, field, onRefresh, wide, most, foot, onScroll, scroller, behind, children }: PageProps) {
  const c = useColours(), here = useIsFocused(), /* A film in the small window would cover the last row */ room = useLittleRoom(), [pulled, setPulled] = useState(false), pull = useCallback(() => { setPulled(true); void onRefresh?.().catch(() => {}).finally(() => setPulled(false)); }, [onRefresh]);
  const { at, find } = useAt(!!art), { top: safe } = useSafeAreaInsets(), hold = useMemo(() => (v: Scroller | null) => { find(v); if (typeof scroller === 'function') scroller(v); else if (scroller) scroller.current = v; }, [scroller, find]);
  return (
    <PadFrame title={title} tools={tools} art={art} named={named} field={field} column={wide ? most : COLUMN}>
      {({ top, left, right, up, onScroll: moved }) => (
        <>
          {behind}
          <ScrollView ref={hold} scrollsToTop={up} contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets={here} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} scrollEventThrottle={art ? 1 : 16} onScroll={(e) => { moved(e); onScroll?.(e); }}
            refreshControl={/* Under a big picture the pull belongs to the picture. Android doesn't stretch it, and keeps its own pull */ onRefresh && !(art && Platform.OS === 'ios') ? <RefreshControl refreshing={pulled} onRefresh={pull} progressViewOffset={top} tintColor={c.label2} colors={[c.run]} progressBackgroundColor={c.card} /> : undefined}
            contentContainerStyle={{ flexGrow: 1, paddingTop: top, paddingLeft: left, paddingRight: right, paddingBottom: 44 + room }}>
            <PageAt value={art ? at : null}><Shaped value="rows">{children}</Shaped></PageAt>
          </ScrollView>
          {foot && <View style={{ paddingLeft: left, paddingRight: right, paddingTop: 10, paddingBottom: 24, backgroundColor: c.ground }}>{foot}</View>}
        </>
      )}
    </PadFrame>
  );
}
