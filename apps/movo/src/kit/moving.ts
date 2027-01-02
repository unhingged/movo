import { useNavigation } from 'expo-router';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { DEVICE } from '../api/device';

/** comes: it was just opened, or has only begun to move. moves: it is on its way. stands: it is there. */
export type Phase = 'comes' | 'moves' | 'stands';
interface Moves { addListener: (what: 'transitionStart' | 'transitionEnd', then: (e: { data: { closing: boolean } }) => void) => () => void }
/** So long a page waits for a movement that may not come at all: the first page after a link just stands there. */
const BEGINS = 500;
/** What comes so soon after the page began to grow still grows with it: it is small by then, and hardly seen. */
const EARLY = 120;
/** An iPhone says that a page is there some 0.9 s after it began to grow, but after 0.35 s nobody sees it move any more. So nothing waits longer than this. */
const LONGEST = 420;
/**
 * How far a page is on its way in, on an iPhone and an iPad. The device moves it by itself, also while the app is busy. What the app draws meanwhile comes late and in one step, and a large picture or many views take pictures away from the movement.
 * So what is known at the start belongs to the first picture, and everything else comes when the page stands.
 * Android has a movement of its own (kit/grow.tsx) that lies over the page, so there a page stands from the start.
 */
export function usePhase(): Phase {
  const nav = useRef(useNavigation() as unknown as Moves), [phase, turn] = useState<Phase>(() => (Platform.OS === 'ios' && !DEVICE.tv ? 'comes' : 'stands'));
  useEffect(() => {
    if (phase === 'stands') return;
    let all = [setTimeout(() => turn('stands'), BEGINS)];
    const stop = () => { all.forEach(clearTimeout); all = []; }, off = [
      nav.current.addListener('transitionStart', (e) => { if (e.data.closing) return; stop(); all = [setTimeout(() => turn((p) => (p === 'comes' ? 'moves' : p)), EARLY), setTimeout(() => turn('stands'), LONGEST)]; }),
      nav.current.addListener('transitionEnd', (e) => { if (!e.data.closing) { stop(); turn('stands'); } }),
    ];
    return () => { stop(); off.forEach((f) => f()); };
  }, []);
  return phase;
}
/** The page moves, and what changes on it waits. */
export const Holds = createContext(false);
/** What it was before the page began to move, until it stands. */
export function useHeld<T>(now: T, hold = useContext(Holds)): T { const last = useRef(now); if (!hold) last.current = now; return last.current; }
