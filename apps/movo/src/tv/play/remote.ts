import { useEffect, useRef } from 'react';
import { AccessibilityInfo, AppState, Platform, useTVEventHandler } from 'react-native';
import { useBack } from '../back';
import type { Couch, Way } from './couch';

const WAYS: Record<string, Way> = { left: 'left', right: 'right', up: 'up', down: 'down', swipeLeft: 'left', swipeRight: 'right', swipeUp: 'up', swipeDown: 'down', longLeft: 'left', longRight: 'right', longUp: 'up', longDown: 'down' };
/** How often a list goes on while a key is held. */
const AGAIN = 110;

/** Hands the keys of every remote to the couch. OK comes from what is chosen (kit.tsx), because a screen reader presses that too. */
export function useRemote(couch: Couch, does: { runs: () => boolean; next: () => void; close: () => void }, on = true) {
  const held = useRef<ReturnType<typeof setInterval>>(undefined), now = useRef(does); now.current = does;
  const stop = () => { clearInterval(held.current); held.current = undefined; };
  useBack(on, () => couch.key('back'));
  useTVEventHandler((e) => {
    if (!on) return;
    // Both kinds of TV tell of a short press when it ends, and of a long one when it begins and when it ends. Android could tell the beginning of a short one too, and would then count it twice
    const kind = e.eventType, begins = e.eventKeyAction !== 1, way = WAYS[kind];
    if (kind.startsWith('long')) {
      stop();
      if (!way) return;
      if (!begins) { couch.key(way, 'let'); return; }
      couch.key(way, 'held'); held.current = setInterval(() => couch.key(way, 'held'), AGAIN);
      return;
    }
    if (Platform.OS !== 'ios' && begins) return;
    // A thumb that only lies on the glass of the remote must not move the film
    if (way) { if (kind.startsWith('swipe') && (way === 'left' || way === 'right') && couch.on === null) return; stop(); couch.key(way); return; }
    switch (kind) {
      case 'playPause': couch.key('play'); return;
      case 'play': if (!now.current.runs()) couch.key('play'); return;
      case 'pause': if (now.current.runs()) couch.key('play'); return;
      // Keys that only some remotes for Android have. The two that wind are only told when they are let go, however long they were held: so one press lets it run, and the next one stops there
      case 'fastForward': couch.ride(1); return;
      case 'rewind': couch.ride(-1); return;
      case 'next': now.current.next(); return;
      case 'previous': couch.again(); return;
      case 'stop': now.current.close(); return;
    }
  });
  useEffect(() => {
    const reads = (on: boolean) => { couch.reads = on; if (on) couch.show(); };
    void AccessibilityInfo.isScreenReaderEnabled().then(reads);
    const a = AccessibilityInfo.addEventListener('screenReaderChanged', reads);
    // Whoever holds a key and leaves with the TV's own button never lets it go in here
    const b = AppState.addEventListener('change', (to) => { if (to === 'active') return; stop(); if (couch.run?.hold) couch.key('right', 'let'); });
    return () => { a.remove(); b.remove(); stop(); };
  }, [couch]);
}
