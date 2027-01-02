import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { save as saveWords } from '@/phone/find/searches';
import { latelyFrom, put, type Lately } from './lately';

/* The titles somebody opened from search stay on this TV, in its safe. Nobody else gets to see them: each person has their own, and a person's number belongs to one home only. movo isn't told. */
const key = (person: string) => `movo.opened.${person.replace(/[^\w.-]/g, '_')}`, all = new Map<string, Lately[]>(), asked = new Map<string, Promise<void>>(), ears = new Set<() => void>();
const set = (person: string, to: Lately[]) => { all.set(person, to); ears.forEach((f) => f()); };
const read = (person: string) => { const old = asked.get(person); if (old) return old; const now = SecureStore.getItemAsync(key(person)).catch(() => null).then((x) => { if (!all.has(person)) set(person, latelyFrom(x)); }); asked.set(person, now); return now; };
const save = (person: string, to: Lately[]) => { set(person, to); void SecureStore.setItemAsync(key(person), JSON.stringify(to)).catch(() => { /* Then it is only known until the app closes */ }); };

export async function keep(person: string, one: Lately) { await read(person); save(person, put(all.get(person) ?? [], one)); }
export const drop = (person: string, id: string) => save(person, (all.get(person) ?? []).filter((x) => x.id !== id));
export const clear = (person: string) => save(person, []);
/** Somebody is signed out on this TV: what they looked for goes too, the titles and the words. */
export const forget = (person: string) => { clear(person); saveWords(person, []); };
/** Undefined while the safe is being read. */
export function useOpened(person: string): Lately[] | undefined {
  void read(person);
  return useSyncExternalStore((f) => { ears.add(f); return () => void ears.delete(f); }, () => all.get(person));
}
