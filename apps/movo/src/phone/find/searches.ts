import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { added } from './words';

/* The last searches stay on this device. They are nobody else's business, so they lie in its safe, and each person has their own. */
const key = (person: string) => `movo.searches.${person.replace(/[^\w.-]/g, '_')}`;
const all = new Map<string, string[]>(), ears = new Set<() => void>();
const set = (person: string, to: string[]) => { all.set(person, to); ears.forEach((f) => f()); };

const read = async (person: string): Promise<string[]> => { try { const x: unknown = JSON.parse((await SecureStore.getItemAsync(key(person))) ?? '[]'); return Array.isArray(x) ? x.filter((q) => typeof q === 'string').slice(0, 6) : []; } catch { return []; } };
export const save = (person: string, to: string[]) => { set(person, to); void SecureStore.setItemAsync(key(person), JSON.stringify(to)).catch(() => { /* Then it is only known until the app closes */ }); };
/** Somebody leaves this device: what they looked for goes too. */
export const forget = (person: string) => save(person, []);
export async function remember(person: string, text: string) { save(person, added(all.get(person) ?? await read(person), text)); }

/** Undefined while the safe is being read. */
export function useSearches(person: string): string[] | undefined {
  const [now, show] = useState(all.get(person));
  useEffect(() => {
    const hear = () => show(all.get(person));
    ears.add(hear);
    if (all.has(person)) hear(); else void read(person).then((x) => { if (!all.has(person)) set(person, x); });
    return () => void ears.delete(hear);
  }, [person]);
  return now;
}

// ---------- Whether somebody has pressed Trailer before ----------

const SEEN = 'movo.trailer';
let pressed: boolean | undefined;
/** The sentence about YouTube stays until somebody has pressed it once. */
export function useTrailerPressed() {
  const [on, setOn] = useState(pressed ?? true);
  useEffect(() => { if (pressed === undefined) void SecureStore.getItemAsync(SEEN).catch(() => null).then((x) => { pressed ??= !!x; setOn(pressed); }); else setOn(pressed); }, []);
  return { on, press: () => { pressed = true; setOn(true); void SecureStore.setItemAsync(SEEN, '1').catch(() => {}); } };
}
