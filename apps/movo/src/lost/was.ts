import { dehydrate, hydrate, type DehydratedState } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { queries } from '../api/client';
import { DEVICE } from '../api/device';
import { EVERYTHING, libraryQuery } from '../api/library';
import { knownGone, wayNow } from '../api/reach';
import { onSession, session, useSession } from '../api/session';

/*
 * "Look at what was here": the library as it was when movo answered last. It lies in a file of its own for each home and each person, in the folder that the device may empty when it needs room.
 * There is no sign-in in it. It goes when that person signs out. The covers are the ones the device has kept anyway. A TV has none: there one can only play, and for that movo has to be there.
 */

const START = 'was-', PAGES = 60;
const code = (s: string) => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const nameOf = (base: string, who: string) => `${START}${code(base)}-${code(who)}.json`;
const mine = () => { const { base, now, moving } = session(); return base && now && !moving ? new File(Paths.cache, nameOf(base, now)) : null; };

/** Who that is, the wall of covers, what was seen, and the pages of the titles somebody opened lately. */
const wanted = (key: readonly unknown[]) => key[0] === 'me' || (key[0] === 'library' && (key[1] === 'folders' || (key[1] === 'list' && JSON.stringify(key[2]) === JSON.stringify(EVERYTHING)))) || (key[0] === 'play' && key[1] === 'seen');
const page = (key: readonly unknown[]) => key[0] === 'titles' && key[1] === 'one' && (key.length === 3 || key[3] === 'season');

function save() {
  const file = mine(), cache = queries.getQueryCache();
  if (!file || wayNow().lost || !queries.getQueryData(libraryQuery(EVERYTHING).queryKey)) return;
  const pages = new Set(cache.getAll().filter((q) => q.state.status === 'success' && page(q.queryKey)).sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt).slice(0, PAGES).map((q) => q.queryHash));
  // No room: then there is nothing to look at
  void file.write(JSON.stringify(dehydrate(queries, { shouldDehydrateQuery: (q) => q.state.status === 'success' && (wanted(q.queryKey) || pages.has(q.queryHash)) }))).catch(() => {});
}

/** Takes away what belongs to nobody on this device any more. */
function tidy() {
  const { read, from, base, seats, homes } = session();
  if (!read || from) return;
  const all = new Set([...(base ? [{ base, seats }] : []), ...homes].flatMap((h) => h.seats.map((s) => nameOf(h.base, s.id))));
  try { for (const f of Paths.cache.list()) if (f instanceof File && f.name.startsWith(START) && !all.has(f.name)) f.delete(); } catch { /* next time */ }
}

let begun = false;
/** Once, for the whole app. It writes four seconds after the last change of something in it. */
export function keepWhatWasHere() {
  if (begun || DEVICE.tv) return;
  begun = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  queries.getQueryCache().subscribe((e) => { if (e.type !== 'updated' || e.action.type !== 'success' || !(wanted(e.query.queryKey) || page(e.query.queryKey))) return; clearTimeout(timer); timer = setTimeout(save, 4000); });
  onSession(tidy);
  tidy();
}
/** Whoever never opened the library has it there too. It is asked for when Home has long been on the screen. */
export function useLibraryAhead() {
  const { base, now } = useSession();
  useEffect(() => { if (DEVICE.tv) return; const t = setTimeout(() => { if (!wayNow().lost) void queries.prefetchInfiniteQuery({ ...libraryQuery(EVERYTHING), staleTime: 3_600_000 }); }, 8000); return () => clearTimeout(t); }, [base, now]);
}

/** When it was kept. null: there is nothing to look at. */
export function useWasHere(): number | null {
  const { base, now, moving } = useSession(), look = () => { if (DEVICE.tv) return null; try { const f = mine(); return f?.exists ? f.modificationTime ?? null : null; } catch { return null; } }, [at, setAt] = useState(look);
  useEffect(() => { setAt(look()); }, [base, now, moving]);
  return at;
}
/** Puts it on the screen. The pages say themselves that it is old, and movo goes on looking. */
export function lookAtWhatWasHere(): boolean {
  try { const f = mine(); if (!f?.exists) return false; hydrate(queries, JSON.parse(f.textSync()) as DehydratedState); knownGone(); return true; } catch { return false; }
}
