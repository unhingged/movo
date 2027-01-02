import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

export type Dress = 'box' | 'shadow' | 'yellow';

/* How the subtitles look belongs to this TV and to the room it stands in, so it stays on the device, as their size does. */
const KEY = 'movo.dress', ears = new Set<() => void>();
let dress: Dress = 'box', asked = false;
const put = (to: Dress) => { dress = to; ears.forEach((f) => f()); };
export function useDress(): [Dress, (to: Dress) => void] {
  if (!asked) { asked = true; void SecureStore.getItemAsync(KEY).then((v) => { if (v === 'box' || v === 'shadow' || v === 'yellow') put(v); }).catch(() => {}); }
  return [useSyncExternalStore((f) => { ears.add(f); return () => void ears.delete(f); }, () => dress), (to) => { put(to); void SecureStore.setItemAsync(KEY, to).catch(() => {}); }];
}
