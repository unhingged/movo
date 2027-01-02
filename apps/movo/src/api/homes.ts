import type { Role, TakenPicture } from './types';
import { keyOf, type Key } from './who';

/* Which movo this device talks to, and who is signed in there. Only the bookkeeping, without the device, so that it can be tested. session.ts keeps it in the device's safe.
   A token belongs to one address. It lies in the seat of its home and is only ever looked up there. */

/** Somebody who signed in on this device. On a TV there can be several, and "Who is watching?" lists them. */
export interface Seat { id: string; name: string; token: string; /** Their picture. "Who is watching?" is shown before anybody asked movo, so it lies here. Missing: the letter */ picture?: string }
/** One movo, with whoever is signed in there. */
export interface Home {
  /** Where it is: "http://192.168.1.20:6686" */
  base: string;
  seats: Seat[];
  /** The id of whoever uses the app there */
  now: string | null;
  /** What it is called, and what that person is there. For the list of homes, which has to work without asking them all */
  name?: string;
  role?: Role;
  /** The public half of its lasting key (who.ts), from the first time it told one. An older movo has none */
  key?: Key;
}
/** What lies in the safe: the home that is open, and the others on this phone. */
export interface Kept extends Omit<Home, 'base'> { base: string | null; homes: Home[] }
export interface Session extends Kept {
  /** False until it was read from the device's safe */
  read: boolean;
  /** Somebody stands at the door of another movo and came from this one, which stays as it was until they are in */
  from: string | null;
  /** On the way from one home to another: nothing is on the screen and nobody has a sign-in */
  moving: boolean;
}

export const NOBODY: Session = { read: false, base: null, seats: [], now: null, homes: [], from: null, moving: false };

const text = (x: unknown): x is string => typeof x === 'string' && !!x;
/** Somebody as they are kept here. An older movo says nothing about pictures, and an older version of this app kept none. */
export const seatOf = (p: { id: string; name: string; picture?: unknown }, token: string): Seat => ({ id: p.id, name: p.name, token, ...(text(p.picture) ? { picture: p.picture } : {}) });
const ROLES: unknown[] = ['owner', 'admin', 'member', 'viewer'] satisfies Role[];
function home(x: unknown): Home | null {
  const h = (x ?? {}) as Partial<Home>;
  if (!text(h.base)) return null;
  const seats = (Array.isArray(h.seats) ? h.seats : []).filter((s): s is Seat => !!s && text(s.id) && text(s.token)).map((s) => seatOf({ id: s.id, name: text(s.name) ? s.name : '', picture: s.picture }, s.token));
  return { base: h.base, seats, now: seats.some((s) => s.id === h.now) ? h.now! : null, ...(text(h.name) ? { name: h.name } : {}), ...(ROLES.includes(h.role) ? { role: h.role } : {}), ...(keyOf(h.key) ? { key: keyOf(h.key) } : {}) };
}
/** What was saved, by this version or by one that knew a single home. Whatever makes no sense is left out, and the rest stays. */
export function carry(was: unknown): Kept {
  const open = home(was), rest = (was as Partial<Kept> | null)?.homes, homes = (Array.isArray(rest) ? rest : []).map(home).filter((h): h is Home => !!h?.now);
  return { ...(open ?? { base: null, seats: [], now: null }), homes: homes.filter((h, i) => h.base !== open?.base && homes.findIndex((o) => o.base === h.base) === i) };
}

const open = ({ base, seats, now, name, role, key }: Home) => ({ base, seats, now, name, role, key });
/** To the door of a movo, or straight in when somebody is signed in there. The home they came from stays with its sign-in. */
export function visit(s: Session, base: string): Session {
  if (base === s.base) return s;
  const first = s.base && s.now ? open({ ...s, base: s.base }) : null, homes = [...s.homes.filter((h) => h.base !== s.base), ...(first ? [first] : [])], there = homes.find((h) => h.base === base);
  return there ? { ...s, ...open(there), homes: homes.filter((h) => h !== there), from: null } : { ...s, ...open({ base, seats: [], now: null }), homes, from: first?.base ?? s.from };
}
/** Somebody is in, and only now the home they came from is one of the others. base: the movo that gave the sign-in. If another one is open by the time it answers, nothing changes: a sign-in never gets a seat in another home. */
export const sit = (s: Session, who: Seat, base: string | null): Session => (s.base !== base || s.moving ? s : { ...s, seats: [...s.seats.filter((x) => x.id !== who.id), who], now: who.id, from: null });
/** What movo says about people who are signed in here: their name and their picture, which may have been changed on another device. The very same session when nothing is new. */
export function know(s: Session, people: readonly { id: string; name: string; picture?: string | null }[]): Session {
  const seats = s.seats.map((x) => { const p = people.find((y) => y.id === x.id); return p && (p.name !== x.name || (p.picture || undefined) !== x.picture) ? seatOf(p, x.token) : x; });
  return seats.some((x, i) => x !== s.seats[i]) ? { ...s, seats } : s;
}
/** The same for everybody but the one who asked, from the list of pictures that somebody else has. Whoever isn't in it has the letter. */
export const knowOthers = (s: Session, me: string, taken: readonly TakenPicture[]) => know(s, s.seats.filter((x) => x.id !== me).map((x) => { const t = taken.find((y) => y.person.id === x.id); return t ? { ...t.person, picture: t.picture } : { id: x.id, name: x.name }; }));
/** Out of the home that is open. The others keep their sign-ins. With the last one its key goes: whoever signs in anew takes what is there then, also a movo that was set up anew. */
export const stand = (s: Session, id: string | null): Session => { const seats = s.seats.filter((x) => x.id !== id); return { ...s, seats, now: s.now === id ? null : s.now, ...(seats.length ? {} : { key: undefined }) }; };
/** What is worth saving. While somebody only stands at another door, that is the home they came from. */
export function kept(s: Session): Kept { const { base, seats, now, name, role, key, homes } = s.from ? visit(s, s.from) : s; return { base, seats, now, name, role, ...(key ? { key } : {}), homes }; }
/** The same movo at another address. Only after it has proven who it is: from here on every sign-in of this home goes there. */
export const moved = (s: Session, base: string): Session => ({ ...s, base, homes: s.homes.filter((h) => h.base !== base) });
/** Under which name the answer to "Who am I?" is remembered. Every home and every person has their own: another home's "nobody" must never sign somebody out here. */
export const meKey = ({ base, now }: Pick<Session, 'base' | 'now'>) => ['me', base, now] as const;
/** The sign-in for the movo that is open, and for no other. */
export const tokenOf = (s: Session) => (s.moving ? null : s.seats.find((x) => x.id === s.now)?.token ?? null);
