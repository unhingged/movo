/*
 * Films on the Home Screen of an Apple TV. movo leaves a list and the pictures in a folder that its part on the Home Screen reads (plugins/top-shelf). That part has no sign-in and asks nobody.
 * The list belongs to whoever is watching. When they sign out, or somebody else sits down, it is gone before anything else happens. While "Who is watching?" is asked, nothing stands there.
 * What stands when movo is left stays.
 */
import { applicationId } from 'expo-application';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { api, art, lettering as named, queries } from '@/api/client';
import { onLive } from '@/api/live';
import { onSession, session } from '@/api/session';
import { playTitle } from '@/api/play';
import { titleQuery } from '@/api/titles';
import type { CarryOn, DiscoverView, TitleCard } from '@/api/types';
import { ink } from '@/phone/find/colour';
import { homeShelf } from '../../modules/top-shelf';
import { covered, placed, written, type From, type Ways } from './cover';
import { item, list, pick, rows, stood } from './pick';
import { inkOf } from '@/phone/find/inks';

const KEY = 'movo.shelf', HOUR = 3_600_000;
/** After opening, the page and its pictures come first. LATE: a picture or a lettering didn't come in time */
const OPENED = 8000, CHANGED = 3000, LATE = 600_000;
/** No picture waits longer for its lettering */
const PATIENCE = 4000;

let on = true, film = false;
/** Whose list it is. undefined: the device's safe wasn't read yet */
let who: string | null | undefined;
/** Something happened that may change the list */
let stale = true, renewed = 0;
/** Whoever sits down or leaves makes what is still on its way worthless */
let turn = 0, timer: ReturnType<typeof setTimeout> | undefined, busy: Promise<void> | null = null;
const ears = new Set<() => void>();
/** When the server was asked last whether a picture is still the same */
const asked = new Map<string, number>();

const gone = () => { turn++; clearTimeout(timer); homeShelf?.clear(); };
const soon = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => void renew(), ms); };

function look() {
  const s = session();
  if (!s.read) return;
  const now = s.now && !s.moving ? `${s.base} ${s.now}` : null, first = who === undefined;
  if (now === who) return;
  who = now; stale = true;
  // At the start it is still theirs: nobody can sit down while movo is closed
  if (!now || !first) gone();
  if (now) soon(first ? OPENED : CHANGED);
}

/** One at a time. Whatever comes in between is done after it. */
async function renew() {
  while (busy) await busy;
  if (!homeShelf?.folder || !homeShelf.cover || !on || !who || !stale || (film && AppState.currentState === 'active')) return;
  busy = write(homeShelf.folder).catch(() => { stale = true; }).finally(() => { busy = null; });
  await busy;
}

const ask = <T>(queryKey: string[], path: `/${string}`, staleTime: number) => queries.fetchQuery({ queryKey, queryFn: () => api<T>('GET', path), staleTime });
async function write(folder: string) {
  const mine = turn, off = () => mine !== turn;
  stale = false;
  // The keys are those of the pages, so what Home has just asked for isn't asked for again. Without what somebody carries on with there is no list, and what was there stays
  const carry = await ask<CarryOn[]>(['play', 'carry-on'], '/play/carry-on', 5000);
  const unseen = await ask<TitleCard[]>(['play', 'unseen'], '/play/unseen?take=20', 60_000).catch(() => []), popular = await ask<DiscoverView>(['titles', 'discover'], '/discover', HOUR).then((d) => d.popular, () => []);
  const about = { app: applicationId ?? 'movo', several: session().seats.length > 1 };
  if (off()) return;
  homeShelf!.open();
  const were = stood(homeShelf!.list());
  let late = false;
  const items = await pick(rows(carry, unseen, popular), async (id, why) => {
    if (off()) return null;
    try {
      const [t, p] = await Promise.all([queries.fetchQuery({ ...titleQuery(id), staleTime: HOUR }), queries.fetchQuery({ ...playTitle(id), staleTime: 5000 })]), one = item(why, t, p, about);
      if (!one || off()) return null;
      const got = await covered(one, t.hasLettering, were.get(id), Date.now() - (asked.get(id) ?? 0) < 12 * HOUR, ways(folder, id, one.title, inkOf(t) ?? undefined), inkOf(t) ?? undefined);
      if (off()) { if (got.item) new File(folder, got.item.picture).delete(); return null; }
      if (got.late) late = true; else asked.set(id, Date.now());
      return got.item;
    } catch { return null; }
  });
  if (off()) return;
  renewed = Date.now();
  if (!items.length) { homeShelf!.clear(); return; }
  const next = list(items);
  if (next !== homeShelf!.list()) homeShelf!.show(next, items.map((i) => i.picture));
  if (late) { stale = true; soon(LATE); }
}

/** How covered() asks and draws on this TV, for one title. */
const ways = (folder: string, id: string, title: string, says?: From['ink']): Ways => ({
  there: (picture) => new File(folder, picture).exists,
  async ask(what, was) {
    const { uri, headers } = what === 'back' ? art(`/art/${encodeURIComponent(id)}/backdrop?size=large`) : named(id, says === 'white'), stop = new AbortController(), end = setTimeout(() => stop.abort(), what === 'back' ? 60_000 : PATIENCE);
    try {
      // no-store: or the device answers by itself for a day, and keeps a second copy of every picture
      // And as TMDB has it: what draws the Home Screen was only tried with JPEG and PNG
      const r = await fetch(uri, { headers: { ...headers, Accept: '*/*', 'Cache-Control': 'no-store', ...(was && { 'If-None-Match': was }) }, signal: stop.signal }), mark = r.headers.get('etag') ?? '';
      if (was && (r.status === 304 || (r.ok && mark === was))) return 'same';
      return r.ok ? { mark, bytes: new Uint8Array(await r.arrayBuffer()) } : r.status === 404 ? 'none' : 'failed';
    } catch { return 'failed'; } finally { clearTimeout(end); }
  },
  async draw(back, letters, as) {
    const files = { back: new File(Paths.cache, 'shelf-back'), letters: new File(Paths.cache, 'shelf-letters') };
    try {
      files.back.write(back);
      if (letters) files.letters.write(letters);
      const drawn = letters ? await lettering(files.letters.uri, says) : null, item = as(!drawn);
      await homeShelf!.cover!(item.picture, { back: files.back.uri, letters: drawn && files.letters.uri, name: title, ...(drawn ?? { white: true, ...written(title) }) });
      return item;
    } finally { for (const f of Object.values(files)) if (f.exists) f.delete(); }
  },
});
/** Black letters come in white, unless the server says that they keep their colours, and a picture that isn't a lettering isn't one here either, as on movo's pages (src/tv/stage/letters.ts). */
async function lettering(uri: string, says?: From['ink']) {
  try {
    // From the file and not with loadAsync(), which remembers a picture by its address: all letterings come through this one
    const kind = ink(await Image.generateThumbhashAsync(uri)), size = kind ? await homeShelf!.letters(uri) : null;
    return size && { white: kind === 'dark' && says !== 'colours', ...placed(size) };
  } catch { return null; }
}

/** Somebody goes to the Home Screen: what they have just watched has to stand there now. */
async function left() {
  clearTimeout(timer);
  if (film) stale = true;
  if (!homeShelf || !on || !who || !stale) return;
  await homeShelf.stay();
  // The film tells movo first where it was
  try { if (film) await new Promise((go) => setTimeout(go, 1000)); await renew(); } finally { await homeShelf.leave(); }
}

/** Once, around all pages of the TV. playing: a film lies over them. Nothing is asked for while it plays. */
export function useShelf(playing: boolean) {
  useEffect(() => {
    if (!homeShelf?.folder) return;
    let off = false;
    const ends = [
      onSession(look),
      onLive((topics) => { if (topics.some((t) => /^(play|library|titles|lists)$/.test(t))) stale = true; }),
      AppState.addEventListener('change', (to) => { if (to === 'background') void left(); else if (to === 'active' && Date.now() - renewed > 3 * HOUR) { stale = true; soon(OPENED); } }).remove,
    ];
    void SecureStore.getItemAsync(KEY).catch(() => null).then((was) => { if (off) return; on = was !== 'off'; ears.forEach((f) => f()); look(); });
    return () => { off = true; ends.forEach((end) => end()); clearTimeout(timer); };
  }, []);
  useEffect(() => {
    const was = film;
    film = playing;
    if (was && !playing) { stale = true; soon(CHANGED); }
  }, [playing]);
}

// ---------- The switch "Show films on the Home Screen", for this TV and not for one person ----------

/** False: there is nothing to switch, as on an Android TV. */
export const HAS_SHELF = !!homeShelf?.folder;
export const useShelfOn = () => useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, () => on);
export function showOnHome(to: boolean) {
  on = to; stale = true;
  ears.forEach((f) => f());
  if (to) soon(0); else gone();
  void SecureStore.setItemAsync(KEY, to ? 'on' : 'off').catch(() => {});
}
