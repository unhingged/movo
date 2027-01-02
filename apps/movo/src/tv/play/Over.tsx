import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, TVFocusGuideView, useTVEventHandler, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Couch } from '../../../modules/couch';
import { atEdge, focusOn, gone, heldAtEdge, last, nowhere, OverFilm } from '../stage/focus';
import { frame, type RoomState } from '../stage/keep';
import { FADES } from '../stage/move';
import { goesOn, isPlaying, usePlaying } from './now';
import { PlayScreen } from './Screen';
import type { What } from '@/player';

const OPENS = 260, SHUTS = 220;
/** The pages, and over them the film when one plays. It fades over the page, which stays whole until it is covered, and away from it again. What lies behind can't get the focus until then, and gets it back afterwards. */
export function Over({ children }: { children: ReactNode }) {
  const what = usePlaying(), was = useRef<{ view: unknown; room: RoomState } | null>(null), [covered, cover] = useState(false), [film, hold] = useState<What | null>(what), seen = useSharedValue(0.02);
  // The film that was stays until it has faded: taking it away at once would be a cut from one bright picture to another
  if (what && film !== what) hold(what);
  const shown = what ?? film, over = useAnimatedStyle(() => ({ opacity: seen.value }));
  const there = () => { if (isPlaying()) cover(true); }, leads = useRef<{ back: () => unknown; since: number } | null>(null);
  // Should the film still have been in the way of the focus, it goes there now. Whoever pressed a key meanwhile keeps their place
  const away = () => { if (isPlaying()) return; hold(null); const l = leads.current; leads.current = null; const back = l?.back(); if (l && back && last.view !== back && last.pressed <= l.since) focusOn(back); };
  useEffect(() => {
    if (what) seen.value = withTiming(1, { duration: OPENS, reduceMotion: FADES }, (done) => { if (done) runOnJS(there)(); });
    else seen.value = withTiming(0.02, { duration: SHUTS, reduceMotion: FADES }, (done) => { if (done) runOnJS(away)(); });
  }, [what]);
  useEffect(() => {
    // Noted when the film opens: when it closes, the TV puts the focus on the first button of the page by itself, and that would count as the last place
    if (what) {
      if (was.current) return;
      was.current = { view: last.view, room: frame.room };
      // What was chosen counts as covered as soon as the film lies over it. An Apple TV then goes back to what the app itself gave the focus to last, mostly the first button of the page, and the page runs up to it under the film. So that is the chosen one now, and the page stays where it is
      if (Platform.OS === 'ios' && last.view && !gone.has(last.view as object)) focusOn(last.view);
      return;
    }
    cover(false);
    if (!was.current) return;
    const { view, room } = was.current, stands = (v: unknown) => !!v && !gone.has(v as object), back = goesOn() ? () => (stands(frame.room.back) ? frame.room.back : frame.room.first) : () => (stands(view) ? view : last.begin);
    // The page somebody came from is further back now. It keeps the place they left, also if the TV has put the choice on something else there in the meantime
    if (goesOn() && room !== frame.room && stands(view)) { room.back = view; if (Platform.OS === 'ios') room.loses(); }
    was.current = null;
    // The page has to be visible again before the TV lets anything on it have the focus
    leads.current = { back, since: Date.now() };
    const t = setTimeout(() => { const to = back(); if (to) focusOn(to); }, 60);
    return () => clearTimeout(t);
  }, [what]);
  useEffect(() => { if (what) return; const s = Couch?.addListener('onNowhere', (e) => nowhere(e.x, e.y)); return () => s?.remove(); }, [!what]);
  useTVEventHandler((e) => { if (e.eventType !== 'focus' && e.eventType !== 'blur') last.pressed = Date.now(); if (!what && e.eventKeyAction === 1) atEdge(e.eventType); if (!what && e.eventKeyAction === 0) heldAtEdge(e.eventType); if (!what && (e.eventType === 'playPause' || e.eventType === 'play') && (Platform.OS === 'ios' || e.eventKeyAction === 1)) last.play?.(); });
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, opacity: what && covered ? 0 : 1 }} accessibilityElementsHidden={!!what} importantForAccessibility={what ? 'no-hide-descendants' : 'auto'}>{children}</View>
      {/* An Apple TV passes over what something else covers. An Android TV would give the focus to the first button of the page as soon as the film can't have it, and the page would run up to it: there it goes from the film straight to its place */}
      {shown && <Animated.View pointerEvents={what || Platform.OS === 'android' ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, over]}><TVFocusGuideView trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={StyleSheet.absoluteFill}><OverFilm.Provider value><PlayScreen key={`${shown.titleId}-${shown.season}-${shown.episode}`} first={shown} leaves={!what} /></OverFilm.Provider></TVFocusGuideView></Animated.View>}
    </View>
  );
}
