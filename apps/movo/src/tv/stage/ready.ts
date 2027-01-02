/* Makes a title ready before anybody sees it: its picture decoded and not only downloaded, its colours, its lettering, and what its page says. */
import { Image, type ImageRef } from 'expo-image';
import { api, art, queries } from '@/api/client';
import { playTitle } from '@/api/play';
import { cardOf, titleQuery } from '@/api/titles';
import type { EpisodeView, PlayTitle, RequestLine, TitleAsk, TitleView } from '@/api/types';
import { held } from '@/phone/find/answer';
import { seasonFirst } from '@/phone/find/facts';
import { litReady } from '@/phone/find/lit';
import { fresh } from '@/phone/find/watch';
import { isMeasured, measured } from './bright';
import { letteringReady } from './letters';
import { Few, readyOf, Shelfful, type Asked } from './turn';

export interface Seen { id: string; hasPoster: boolean; hasBackdrop: boolean; hasLettering: boolean }
const at = encodeURIComponent;

/** Decoded pictures are large: about 8 MB each. */
const shots = new Shelfful<ImageRef>(8), going = new Map<string, Promise<ImageRef>>();
const pathOf = (t: Pick<Seen, 'id' | 'hasBackdrop'>): `/${string}` => `/art/${at(t.id)}/${t.hasBackdrop ? 'backdrop?size=large' : 'poster'}`;
/** The large picture of a title, if it is decoded already. Then it can be shown at once. */
export const shotOf = (t: Pick<Seen, 'id' | 'hasBackdrop'>) => shots.get(pathOf(t));
const measures = (id: string, ref: ImageRef) => Image.generateThumbhashAsync(ref).then((hash) => measured(id, hash), () => { /* It stays as dark as for the lightest one */ });
/** How bright its picture is. The page of a title asks, however somebody came to it. */
export function lightReady(t: Pick<Seen, 'id' | 'hasPoster' | 'hasBackdrop'>) { if (!isMeasured(t.id) && (t.hasBackdrop || t.hasPoster)) void Image.loadAsync(art(`/art/${at(t.id)}/${t.hasBackdrop ? 'backdrop' : 'poster'}`)).then((ref) => measures(t.id, ref), () => { /* There is none to stand on */ }); }
function shotReady(t: Seen): Promise<unknown> {
  const path = pathOf(t);
  if (shots.get(path) || (!t.hasBackdrop && !t.hasPoster)) return Promise.resolve();
  const old = going.get(path);
  if (old) return old;
  const now = Image.loadAsync(art(path)).then((ref) => { shots.put(path, ref); measures(t.id, ref); return ref; }).finally(() => going.delete(path));
  going.set(path, now);
  return now;
}

const asked = new Map<string, Asked>();
/** Whether a title can be shown without anything missing. */
export function readiness(t: Seen) { const x = asked.get(t.id); return readyOf(x?.came && !shotOf(t) && (t.hasBackdrop || t.hasPoster) ? undefined : x, Date.now()); }
/** Its picture, its colours and its lettering. Only a picture that doesn't come fails: without the others there is the plain dark and the name in movo's font. */
export function titleReady(t: Seen): Promise<void> {
  if (readiness(t) === 'yes') return Promise.resolve();
  const was = asked.get(t.id), now: Asked = was && !was.came && was.failed === undefined ? was : { at: Date.now() };
  asked.set(t.id, now);
  return Promise.all([shotReady(t), t.hasLettering ? letteringReady(t.id) : null, litReady(t.id, t.hasPoster)]).then(() => { now.came = true; delete now.failed; }, (e: unknown) => { now.failed = Date.now(); throw e; });
}

/** Only its picture: it stands beside the one somebody looks at, as a large card. */
export function shotReadyFor(id: string) { const t = cardOf(id); if (t) void shotReady(t).catch(() => {}); }

/** What somebody can do about it. With look movo may ask the indexers, and only an open page is a reason for that: so this asks without, and the page asks again. */
const askOf = (id: string) => ({ queryKey: ['requests', 'title', id, false], queryFn: () => api<TitleAsk>('GET', `/requests/title/${at(id)}`) });
/** What the buttons under a title need. */
export const doable = (id: string, here: boolean) => Promise.all([queries.prefetchQuery(askOf(id)), here ? queries.prefetchQuery(playTitle(id)) : null]);
/** The page begins with what is known, and what it asks itself comes over it. */
function lend(id: string) {
  const known = queries.getQueryData<TitleAsk>(['requests', 'title', id, false]), key = ['requests', 'title', id, true];
  if (known && !queries.getQueryData(key)) queries.setQueryData(key, known, { updatedAt: 1 });
}

/** One request, as a list that is still here says it. Its page is never asked for ahead of time: the server takes that as somebody looking, and may ask the indexers. */
export function requestOf(id: string): RequestLine | undefined {
  const look = (x: unknown, deep: number): RequestLine | undefined => {
    if (!x || typeof x !== 'object' || deep > 4) return undefined;
    if ('titleName' in x && 'state' in x && 'id' in x) return x.id === id ? (x as unknown as RequestLine) : undefined;
    for (const v of Object.values(x)) { const found = look(v, deep + 1); if (found) return found; }
    return undefined;
  };
  return look(queries.getQueriesData({ queryKey: ['requests'] }).map(([, data]) => data), 0);
}

const few = new Few(2);
/** The focus rests on a card: the page behind it gets ready. */
export const pageReady = (id: string) => few.ask(id, async () => {
  const t = cardOf(id), none = () => { /* Its page shows what there is */ };
  // A card of a row doesn't know whether there is a lettering, only the title itself does
  const known = queries.prefetchQuery(titleQuery(id)).then(() => queries.getQueryData<TitleView>(titleQuery(id).queryKey));
  await Promise.all([t && shotReady(t).catch(none), known.then((v) => v && titleReady(v).catch(none)), doable(id, true)]);
  lend(id);
});
/** Which season its page begins with: the one somebody is in, or the first. */
export const seasonOf = (t: TitleView, p: PlayTitle | undefined) => { const n = p && held(t) && !fresh(p) ? p.next?.season : undefined; return n != null && t.seasons.some((s) => s.number === n) ? n : seasonFirst(t); };
/** The same, for who has to know when everything its words and its first row say is there. */
export async function pageKnown(id: string) {
  pageReady(id);
  await Promise.all([queries.prefetchQuery(titleQuery(id)), doable(id, true)]);
  const t = queries.getQueryData<TitleView>(titleQuery(id).queryKey), n = t?.kind === 'series' && t.seasons.length ? seasonOf(t, queries.getQueryData<PlayTitle>(playTitle(id).queryKey)) : null;
  // The same question as useSeason asks
  if (n !== null) await queries.prefetchQuery({ queryKey: ['titles', 'one', id, 'season', n], queryFn: () => api<EpisodeView[]>('GET', `/titles/${at(id)}/seasons/${n}`), staleTime: 60_000 });
}
/** The focus went on before anything began. */
export const notNow = (id: string) => few.drop(id);
/** Just before its page opens. */
export const opens = (id: string) => { lend(id); few.drop(id); };
