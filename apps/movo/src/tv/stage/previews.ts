import * as SecureStore from 'expo-secure-store';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import { Couch } from '../../../modules/couch';
import { levels } from '../../../modules/levels';

/** movo is in front. Not under the Home Screen, and not under the screen saver. */
export function useAwake() {
  const [on, set] = useState(AppState.currentState === 'active' || AppState.currentState === null);
  useEffect(() => { const s = AppState.addEventListener('change', (to) => set(to === 'active')); return () => s.remove(); }, []);
  return on;
}
/** Whether somebody has the screen read to them. */
export function useReader() {
  const [on, set] = useState(false);
  useEffect(() => { void AccessibilityInfo.isScreenReaderEnabled().then(set); const s = AccessibilityInfo.addEventListener('screenReaderChanged', set); return () => s.remove(); }, []);
  return on;
}
/** An Android TV has no switch for it, so movo has one, for this TV and everybody on it. */
export const OWN_SWITCH = Platform.OS === 'android';
const KEY = 'movo.previews', ears = new Set<() => void>();
let own = true;
if (OWN_SWITCH) void SecureStore.getItemAsync(KEY).then((x) => { if (x === 'off') { own = false; ears.forEach((f) => f()); } }).catch(() => {});
export function letPlay(on: boolean) { own = on; ears.forEach((f) => f()); void SecureStore.setItemAsync(KEY, on ? 'on' : 'off').catch(() => {}); }
/** Whether pieces of films may play by themselves. An Apple TV has a switch for that (Settings, Accessibility, Motion). Without a word from the TV they may. */
export const usePreviews = () => useSyncExternalStore(hears, now);
const now = () => (OWN_SWITCH ? own : Couch?.previews() ?? true), hears = (f: () => void) => { ears.add(f); const s = Couch?.addListener('onPreviews', f); return () => { ears.delete(f); s?.remove(); }; };

/** Pieces of films have their sound, on this TV and for everybody on it (account.tsx). */
const SOUND = 'movo.previews.sound', listens = new Set<() => void>();
let sound = true;
void SecureStore.getItemAsync(SOUND).then((x) => { if (x === 'off') { sound = false; listens.forEach((f) => f()); } }).catch(() => {});
export function letSound(on: boolean) { sound = on; listens.forEach((f) => f()); void SecureStore.setItemAsync(SOUND, on ? 'on' : 'off').catch(() => {}); }
const heard = (f: () => void) => { listens.add(f); return () => void listens.delete(f); };
export const useSoundOn = () => useSyncExternalStore(heard, () => sound);
/** Whether one may be heard. Never while the screen is read to somebody, and no more once something else on this TV has begun to play */
export function useSounds() {
  const on = useSoundOn(), reads = useReader(), [others, set] = useState(false);
  useEffect(() => { const s = Couch?.addListener('onOthers', (e) => set(e.on)); return () => s?.remove(); }, []);
  return on && !reads && !others;
}
/** How many pieces of movo's own play just now, and what was the answer before they did */
let pieces = 0, knew = false;
export const pieceRuns = (more: 1 | -1) => { pieces += more; };
/** Something else on this TV plays: music that goes on behind movo. An app that was built before this doesn't know, and stays silent. An Android TV counts movo's own pieces too, so it is only asked while none plays. */
export function othersPlay() { if (Couch) return Couch.others?.() ?? true; if (pieces <= 0) knew = levels?.others?.() ?? true; return knew; }
