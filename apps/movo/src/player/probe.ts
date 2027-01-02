import { Platform, Settings } from 'react-native';
import { given } from '../api/lent';

/**
 * Only while building: what the player does, where a test can read it. No addresses, they hold a secret.
 * iPhone: xcrun simctl spawn <device> defaults read com.unhingged.movo.dev movo_film. Android, when a test started the app: adb logcat -d -s ReactNativeJS | grep movo_film | tail -1
 */
let all: Record<string, unknown> = {};
const ios = Platform.OS === 'ios';
export const probe: (what: Record<string, unknown>) => void = __DEV__ && !Platform.isTV && (ios || given('open')) ? (what) => {
  const next = { ...all, ...what };
  if (JSON.stringify(next) === JSON.stringify(all)) return;
  all = next;
  if (ios) Settings.set({ movo_film: JSON.stringify(all) }); else console.log('movo_film', JSON.stringify(all));
} : () => {};

/** How long the controls stay after a press. A test needs longer to find them, and says so with `rests`. */
export const RESTS: number = Number(given('rests')) || 3000;
