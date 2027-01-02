import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { knock, useReach } from '../api/client';
import { wayNow } from '../api/reach';
import { haptic, useCalm } from '../look';
import { useNow } from '../lost/about';
import { dated } from '../lost/flow';
import { openWays } from '../lost/open';
import { reasonOf, noteOf } from '../lost/words';
import { Button } from './Button';
import { Empty } from './Empty';
import { Note } from './pieces';
import { SOFTLY } from './soft';

/** How high the bar over a page is, without what the device itself needs above it */
const BAR = 44;

/** The page that is seen now says it itself, so the small note over the pages stays away (lost/Note.tsx). */
const useDated = (on: boolean) => useFocusEffect(useCallback(() => (on ? dated() : undefined), [on]));

/** Over what a page still knows from before, while movo can't be reached: one can look, but nothing can be changed. It stands there for whoever comes to the page while movo is away. When it drops under somebody's hands the page stays where it is, and the small note says it.
 *  What somebody looks at never moves because of it: further down in a list it doesn't come, and when movo answers it only folds where it can be seen. Until then its place stays empty. */
export function Stale({ at, onAgain }: { /** When this was asked for */ at?: number; onAgain: () => unknown }) {
  const reach = useReach(), calm = useCalm(), [on, setOn] = useState(reach === 'gone'), [busy, setBusy] = useState(false), high = useRef(0), h = useSharedValue(-1), folds = useAnimatedStyle(() => (h.value < 0 ? { height: 'auto', opacity: 1 } : { height: h.value, opacity: interpolate(h.value, [0, 90], [0, 1], 'clamp') }));
  const { top } = useSafeAreaInsets(), place = useRef<ComponentRef<typeof View>>(null), [waits, setWaits] = useState(false), /* Whether its place ends below the bar at the top */ seen = useCallback((then: (yes: boolean) => void) => { if (place.current) place.current.measureInWindow((_x, y, _w, tall) => then(y + tall > top + BAR)); else then(true); }, [top]);
  useFocusEffect(useCallback(() => { let here = true; if (wayNow().reach === 'gone') seen((yes) => { if (here && yes && wayNow().reach === 'gone') setOn(true); }); return () => { here = false; }; }, [seen]));
  useDated(on && reach === 'gone');
  // It answers: what is under it glides up, it doesn't jump
  useEffect(() => {
    if (reach === 'gone' || !on) { h.value = -1; setWaits(false); return; }
    let here = true, timer: ReturnType<typeof setTimeout> | undefined;
    const fold = () => {
      if (calm || !high.current) { setOn(false); return; }
      h.value = high.current;
      h.value = withTiming(0, { duration: 320, easing: SOFTLY }, (ok) => { 'worklet'; if (ok) scheduleOnRN(setOn, false); });
    };
    const look = () => seen((yes) => { if (!here) return; if (yes) fold(); else { setWaits(true); timer = setTimeout(look, 200); } });
    look();
    return () => { here = false; clearTimeout(timer); };
  }, [reach, on, seen]);
  if (!on) return <View ref={place} collapsable={false} pointerEvents="none" style={{ position: 'absolute' }} />;
  const go = async () => { setBusy(true); const there = await knock(); setBusy(false); if (there) { haptic.done(); onAgain(); } else haptic.wrong(); };
  return (
    <Animated.View style={[{ overflow: 'hidden' }, folds]}><View ref={place} collapsable={false} accessibilityElementsHidden={waits} importantForAccessibility={waits ? 'no-hide-descendants' : 'auto'} style={waits && { opacity: 0 }} onLayout={(e) => { high.current = e.nativeEvent.layout.height; }}>
      <Note tone="need" title="Out of reach" actions={<Button busy={busy} onPress={() => void go()}>{busy ? 'Trying' : 'Try again'}</Button>}>{`${at ? `This is how it was at ${new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. ` : ''}You can look, but changes have to wait${at ? '' : ' until this phone reaches movo'}.`}</Note>
    </View></Animated.View>
  );
}

/** movo can't be reached, and this page knows nothing from before. It says what is known about why, in the words of the page that speaks (lost/words.ts), and the ways out are the same. */
export function Gone({ onAgain }: { onAgain: () => void }) {
  const { width } = useWindowDimensions(), now = useNow(), last = useRef(now), [busy, setBusy] = useState(false);
  if (now) last.current = now;
  useDated(true);
  const go = async () => { if (busy) return; setBusy(true); const [there] = await Promise.all([knock(), new Promise((r) => setTimeout(r, 900))]); setBusy(false); if (there) { haptic.done(); onAgain(); } else haptic.wrong(); }, x = last.current;
  return (
    <Empty icon="wifioff" title={x ? noteOf(x) : "movo doesn't answer"} action={<View style={{ alignSelf: 'stretch', minWidth: Platform.OS === 'android' ? Math.min(340, width - 60) : 340, gap: 10 }}>
      <Button main big wide busy={busy} onPress={() => void go()}>{busy ? 'Trying' : 'Try now'}</Button>
      <Button big wide onPress={() => openWays('ways', true)}>Other ways</Button>
    </View>}>{x ? reasonOf(x) : undefined}</Empty>
  );
}
