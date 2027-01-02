import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { carry, kept, know, knowOthers, NOBODY, seatOf, sit, stand, tokenOf, visit, type Session } from './homes';
import { given, lent } from './lent';
import type { PersonView, Role, TakenPicture } from './types';
import { sameKey, type Key } from './who';

export type { Home, Seat, Session } from './homes';

const KEY = 'movo.session', SAFE: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
let at = NOBODY;
let borrowed = false;
const ears = new Set<() => void>();

function set(next: Partial<Session>, save = true) {
  at = { ...at, ...next };
  ears.forEach((f) => f());
  if (!save || borrowed) return Promise.resolve();
  // A device whose safe refuses still gets in. It only forgets it when the app closes, which is better than a button that does nothing
  return SecureStore.setItemAsync(KEY, JSON.stringify(kept(at)), SAFE).catch(() => {});
}

export async function readSession() {
  const other = lent();
  if (other) { borrowed = true; await set({ ...carry(other), read: true }, false); return; }
  try {
    const was = carry(JSON.parse((await SecureStore.getItemAsync(KEY, SAFE)) ?? 'null'));
    // A TV belongs to the room and not to one person, so it asks first when several use it
    const start = { ...at, ...was, ...(Platform.isTV && was.seats.length > 1 ? { now: null } : {}) }, to = given('home');
    await set({ ...(!to || to === start.base ? start : Platform.isTV ? { ...start, base: to, seats: [], now: null, name: undefined, role: undefined, key: undefined } : visit(start, to)), read: true }, false);
  } catch { await set({ read: true }, false); }
}

export const session = () => at;
export const token = () => tokenOf(at);
export const useSession = () => useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, session, /* Only a test draws without a device */ session);
/** Tells whoever isn't a component when another movo or another person took over. */
export const onSession = (f: () => void) => { ears.add(f); return () => void ears.delete(f); };

/** For a TV, which stands in one home: another movo knows none of the people of this one. A phone goes with move.ts and keeps the first. */
export const goTo = (base: string) => set(base === at.base ? { base } : { base, seats: [], now: null, name: undefined, role: undefined, key: undefined });
/** False: the movo that gave this sign-in isn't the one that is open any more, and nothing was kept. */
export async function sitDown(p: Pick<PersonView, 'id' | 'name' | 'picture'>, t: string, base: string | null) {
  const next = sit(at, seatOf(p, t), base);
  if (next === at) return false;
  await set(next);
  return true;
}
/** null: nobody, so a TV shows "Who is watching?" */
export const switchTo = (id: string | null) => set({ now: id });
export const rename = (id: string, name: string) => set({ seats: at.seats.map((s) => (s.id === id ? { ...s, name } : s)) });
const learn = (next: Session) => { if (next !== at && !at.moving) void set({ seats: next.seats }); };
/** What movo has just said about people who are signed in here, and about everybody else it knows a picture of. For the seats, which are shown before anybody can ask. */
export const knowPeople = (people: Parameters<typeof know>[1]) => learn(know(at, people));
export const knowTheOthers = (me: string, taken: readonly TakenPicture[]) => learn(knowOthers(at, me, taken));
/** Takes this person off the device. movo itself is told by signOut in door.ts. */
export const standUp = (id: string | null = at.now) => set(stand(at, id));
/** What this home is called and what somebody is there, for the list of homes. */
export const knowHome = (name: string, role: Role) => { if (at.now && !at.moving && (at.name !== name || at.role !== role)) void set({ name, role }); };
/** Its lasting key, as it told it to somebody who is signed in there. */
export const knowKey = (key: Key) => { if (at.now && !at.moving && !sameKey(at.key, key)) void set({ key }); };
/** Only for move.ts, which clears everything of the old home in between. save false: just for now. */
export const put = (next: Session, save = true) => set(next, save);
