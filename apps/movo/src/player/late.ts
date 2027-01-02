import * as SecureStore from 'expo-secure-store';
import { play } from '../api/play';
import { ApiProblem } from '../api/client';
import { session } from '../api/session';
import type { PlayLate } from '../api/types';

/* Places that movo couldn't be told, because it was out of reach. They wait on the device, for each person apart, and go out as soon as movo answers. */
interface Kept extends PlayLate { titleId: string; who: string; /** The movo it is for. Not in what an earlier version kept */ base?: string }
const KEY = 'movo.places';
const read = async (): Promise<Kept[]> => { try { return JSON.parse((await SecureStore.getItemAsync(KEY)) ?? '[]') as Kept[]; } catch { return []; } };
const same = (a: Kept, b: Kept) => a.who === b.who && a.base === b.base && a.titleId === b.titleId && a.season === b.season && a.episode === b.episode;

export async function keepPlace(titleId: string, place: PlayLate) {
  const { now: who, base } = session();
  if (!who || !base) return;
  const one: Kept = { ...place, titleId, who, base };
  await SecureStore.setItemAsync(KEY, JSON.stringify([one, ...(await read()).filter((k) => !same(k, one))].slice(0, 12)));
}

/** Called when the app opens and when movo answers again. */
export async function sendPlaces() {
  const { now: who, base } = session(), ours = (k: Kept) => k.who === who && (k.base ?? base) === base, all = await read(), mine = all.filter(ours), left = all.filter((k) => !ours(k));
  if (!mine.length) return;
  for (const one of mine) {
    const { titleId, who: _, base: __, ...place } = one;
    // Somebody may go to another home in the middle of it
    if (session().now !== who || session().base !== base) { left.push(one); continue; }
    try { await play.late(titleId, place); } catch (e) { if (e instanceof ApiProblem && e.code === 'offline') left.push(one); }
  }
  await SecureStore.setItemAsync(KEY, JSON.stringify(left));
}
