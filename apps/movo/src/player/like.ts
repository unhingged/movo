import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

export type WordSize = 'small' | 'normal' | 'large';
export const WORD_SIZES: [WordSize, string][] = [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']];

/* How large the subtitles are belongs to this screen and how far away somebody sits, so it stays on the device. */
const KEY = 'movo.words', ears = new Set<() => void>();
let size: WordSize = 'normal', asked = false;
const put = (to: WordSize) => { size = to; ears.forEach((f) => f()); };
export function useWordSize(): [WordSize, (to: WordSize) => void] {
  if (!asked) { asked = true; void SecureStore.getItemAsync(KEY).then((v) => { if (WORD_SIZES.some(([k]) => k === v)) put(v as WordSize); /* A TV had one more until December 2026 */ else if (v === 'huge') put('large'); }).catch(() => {}); }
  return [useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, () => size), (to) => { put(to); void SecureStore.setItemAsync(KEY, to).catch(() => {}); }];
}
