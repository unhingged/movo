import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { BackHandler, Platform, TVEventControl } from 'react-native';

/** Screens that answer Back themselves right now. An Apple TV gives an app its Menu key only when it is asked for, and at the start it has to stay with the TV. */
let asked = 0;
const ask = (n: number) => { asked += n; if (Platform.OS === 'ios') { if (asked > 0) TVEventControl.enableTVMenuKey(); else TVEventControl.disableTVMenuKey(); } };

/** Back does this instead of leaving the screen, as long as `on`. Without it the screen before comes, and from the first one the TV's own start. */
export function useBack(on: boolean, does: () => void) {
  const now = useRef(does); now.current = does;
  useFocusEffect(useCallback(() => {
    if (!on) return;
    ask(1);
    const s = BackHandler.addEventListener('hardwareBackPress', () => { now.current(); return true; });
    return () => { s.remove(); ask(-1); };
  }, [on]));
}
/** The same for what lies over every screen and is none itself: the page that speaks while movo is looked for (src/lost). */
export function useBackOver(on: boolean, does: () => void) {
  const now = useRef(does); now.current = does;
  useEffect(() => {
    if (!on) return;
    ask(1);
    const s = BackHandler.addEventListener('hardwareBackPress', () => { now.current(); return true; });
    return () => { s.remove(); ask(-1); };
  }, [on]);
}
