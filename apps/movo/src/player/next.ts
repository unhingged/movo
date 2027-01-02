import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { Playing } from './usePlayer';

const SECONDS = 10;
export interface Coming {
  /** The card is on the screen: the credits run, or the last ten seconds when the file doesn't say where they begin */
  on: boolean;
  /** The next episode begins by itself after so many seconds */
  left: number;
  /** Somebody wants to see the credits: nothing begins by itself any more */
  stays: boolean;
  stay: () => void;
  go: () => void;
}

/** What comes after an episode. hold: something is open over the picture, so nobody is taken away from it. */
export function useComing(playing: Playing, hold: boolean): Coming {
  const { film, credits, state, open, small } = playing, [left, setLeft] = useState(SECONDS), [stays, setStays] = useState(false), id = film?.id, on = credits && !!(film?.next ?? (film?.waits && !stays)) && !hold;
  const go = () => { if (film?.next) open({ titleId: film.titleId, season: film.next.season, episode: film.next.episode, from: 0 }); }, does = useRef(go);
  does.current = go;
  useEffect(() => { setLeft(SECONDS); setStays(false); }, [id]);
  // Going back into the episode begins it anew
  useEffect(() => { if (!credits) { setLeft(SECONDS); setStays(false); } }, [credits]);
  // Android stops the app's timers while only the small window is on the screen, so there the next one begins at the end
  const runs = on && !stays && !!film?.next && (state === 'playing' || state === 'ended'), over = small && state === 'ended' && Platform.OS === 'android';
  useEffect(() => {
    if (!runs) return;
    if (left <= 0 || over) { does.current(); return; }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [runs, left, over]);
  return { on, left: Math.max(1, left), stays, stay: () => setStays(true), go };
}
