import { getLinkingURL } from 'expo-linking';
import { Platform, Settings } from 'react-native';
import type { Session } from './session';

/**
 * Only while building: what a test hands over when it starts the app (tests/flows/start.yaml). `seat`: somebody at another movo, for that one start. `open`: the screen to
 * begin with. `rests`: how long the player's buttons stay. `home`: the address of a movo to begin at. Whoever signs in there stays signed in, as if they had typed the address. `near`: the movos that answer on this Wi-Fi, with a comma between them. An iPhone gets them as launch arguments. Android can't read those here, so there they come in a link,
 * movo://test?open=…&seat=…&rests=…&home=…&near=…, and only the link that started the app counts. A finished app reads neither.
 */
const link = __DEV__ && Platform.OS === 'android' ? getLinkingURL() : null, told = link?.startsWith('movo://test?') ? new URL(link).searchParams : null;
export const given = (what: 'seat' | 'open' | 'rests' | 'home' | 'near'): string | null => (!__DEV__ ? null : Platform.OS === 'ios' ? ((Settings.get(`movo_${what}`) as string | undefined) ?? null) : (told?.get(what) ?? null)) || null;

/** Nothing of a lent seat is saved, so whoever shares the simulator keeps their own sign-in. It is the JSON of a session, percent-encoded, because iOS reads a bare brace as something else. */
export function lent(): Omit<Session, 'read'> | null {
  try { const s = given('seat'); return s ? (JSON.parse(decodeURIComponent(s)) as Omit<Session, 'read'>) : null; } catch { return null; }
}
