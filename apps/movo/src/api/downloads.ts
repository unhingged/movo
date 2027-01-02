/* Downloads, the apps that fetch them and the folders on their way, after web/src/slices/downloads/api.ts. */
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from '../kit/talk';
import { gb, many } from '../look/text';
import { api, ApiProblem, problem, queries, runs, useMe } from './client';
import type { AppKind, AppView, CheckChange, CheckCount, DownloadsView, DownloadView, Fault, FixChange, FixView, PlacesChange, PlacesView, PlaceView, PlayerView, ReleaseFacts, RequestLists, Settled, TagsChange, TagsView, TitleRef } from './types';

export { problem };
export const at = encodeURIComponent;
export const useRuns = () => runs(useMe().data?.person);

export const useDownloads = (on = true) => useQuery({ queryKey: ['downloads'], queryFn: () => api<DownloadsView>('GET', '/downloads'), enabled: on });
export const useApps = () => useQuery({ queryKey: ['clients'], queryFn: () => api<AppView[]>('GET', '/clients'), enabled: useRuns() });
// Both also depend on the library's folders, which another part changes
export const usePlaces = () => useQuery({ queryKey: ['clients', 'places'], queryFn: () => api<PlacesView>('GET', '/files/places'), enabled: useRuns(), staleTime: 0 });
export const useTags = () => useQuery({ queryKey: ['library', 'tags'], queryFn: () => api<TagsView>('GET', '/tags'), enabled: useRuns(), staleTime: 0 });
export const usePlayer = () => useQuery({ queryKey: ['player'], queryFn: () => api<PlayerView>('GET', '/player'), enabled: useRuns() });
/** One folder, also one that isn't there yet. what: where on the way of a download it would be used. */
export const usePlace = (path: string, what?: 'unfinished' | 'finished') => useQuery({ queryKey: ['clients', 'place', path, what], queryFn: () => api<PlaceView>('GET', `/files/place?path=${at(path)}${what ? `&what=${what}` : ''}`), enabled: !!path, staleTime: 0 }).data;
/** Requests, under the name the Requests part uses, so both share one answer. */
const lists = { queryKey: ['requests', 'lists', '', 50], queryFn: () => api<RequestLists>('GET', '/requests?take=50') };
export const useRequests = (on = true) => useQuery({ ...lists, enabled: on }).data;
export const freshRequests = () => queries.fetchQuery({ ...lists, staleTime: 0 }).catch(() => undefined);
/** A download that waits for room in the folder it downloads to. */
export const isFull = (d: DownloadView) => d.state === 'starting' && d.stuck?.code === 'space';
/** Requests that wait for room in the library. */
export function useNoRoom(on = true) {
  const full = useDownloads(on).data?.now.filter(isFull).map((d) => d.requestId) ?? [];
  return useRequests(on)?.moving.lines.filter((r) => r.stuck?.code === 'space' && !full.includes(r.id)) ?? [];
}
/** Nobody can say right now whether something waits for room. */
export function useNoRoomFault(on = true) {
  const q = [useDownloads(on), useQuery({ ...lists, enabled: on })].find((x) => x.error && !x.data);
  return q ? { error: q.error, refetch: q.refetch } : null;
}
/** How many wait for a silent app. */
export const waitsForApp = (r?: RequestLists) => r?.moving.lines.filter((l) => l.stuck?.code === 'client').length ?? 0;

// ---------- What is connected ----------

export const useWaiting = () => useQuery({ queryKey: ['checks', 'count'], queryFn: () => api<CheckCount>('GET', '/checks/count'), enabled: useRuns() }).data?.waiting ?? 0;

/** What is wrong with the folders on the way, the first one first. */
export const faults = (p?: PlacesView) => (p ? ([['unfinished', p.unfinished.fault], ['finished', p.finished.fault]] as const).filter((x): x is ['unfinished' | 'finished', Fault] => !!x[1]) : []);

// ---------- Changes ----------

const again = (...keys: string[]) => Promise.all(keys.map((k) => queries.invalidateQueries({ queryKey: [k] })));
export const answered = () => again('checks', 'downloads', 'library', 'requests', 'titles');

/**
 * Something that counts at once, without a button to save it. Whoever draws it says what went wrong (error). Two changes of one thing go one after the other, because on a slow network the
 * first could arrive last. The page only loads anew after the last one.
 */
function useNow<T>(what: string, run: (change: T) => Promise<unknown>, ...keys: string[]) {
  const mutationKey = ['now', what];
  return useMutation({ mutationKey, scope: { id: what }, mutationFn: run, onSettled: () => (queries.isMutating({ mutationKey }) > 1 ? undefined : again(...keys)) });
}
export const useTagsChange = () => useNow('tags', (c: Partial<TagsChange>) => api('PATCH', '/tags', { upperWins: null, ask: null, order: null, ...c }), 'library', 'checks');
export const useCheckChange = (id: string) => useNow(`check ${id}`, (c: Partial<CheckChange>) => api('PATCH', `/checks/${at(id)}`, { titleId: null, tags: null, folderId: null, film: null, ...c }), 'checks');
export const useAct = (id: string) => useNow(`act ${id}`, (what: 'pause' | 'resume' | 'retry') => api('POST', `/downloads/${at(id)}/${what}`), 'downloads');

/** Tries a silent app again, and says how many downloads went on. That it answers the page shows, and that it doesn't stands at the button (error). */
export function useTestApp(kind: AppKind, name: string, waiting: number) {
  return useMutation({ mutationFn: () => api('POST', `/clients/${kind}/test`), onMutate: () => waiting, onSuccess: (_, __, waited) => { if (waited) toast(`${name} answers, and ${many(waited, 'download')} carried on`); }, onSettled: () => again('clients', 'downloads', 'requests', 'health') });
}

export const previewFix = (id: string, change: Partial<FixChange>) => api<FixView>('POST', `/downloads/${at(id)}/fix/preview`, { titleId: null, tags: null, folderId: null, ...change });

/** Says what became of a press, with Undo for as long as movo can take it back. coming: it is a large file, and goes on by itself. */
export function useSaid() {
  return (s: Settled, done: string, coming: string) => toast(s.stayed ?? (s.coming ? coming : done), s.undo.length ? () => api('POST', '/downloads/undo', { ids: s.undo }).finally(answered) : undefined);
}

// ---------- Words ----------

export const APPS: Record<AppKind, { name: string; for: string; long: string; port: number }> = {
  qBittorrent: { name: 'qBittorrent', for: 'For torrents', long: 'For torrents, where people send each other the files', port: 8080 },
  sabnzbd: { name: 'SABnzbd', for: 'For Usenet', long: 'For Usenet, where files come from a paid provider', port: 8085 },
};
export const host = (address: string) => address.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
export const isHttp = (address: string) => /^(https?:\/\/)?[^\s/]+/.test(address.trim());
export const left = (seconds: number | null) => {
  const m = seconds === null ? null : Math.round(seconds / 60);
  return m === null ? '' : m < 2 ? 'Less than 2 min left' : m < 60 ? `About ${m} min left` : m < 2880 ? `About ${Math.floor(m / 60)} h${m % 60 >= 5 ? ` ${Math.round((m % 60) / 5) * 5} min` : ''} left` : `About ${Math.round(m / 1440)} days left`;
};
export const kindOf = (t: TitleRef) => [t.kind === 'series' ? 'Series' : 'Movie', t.year].filter(Boolean).join(', ');
const FROM: Record<string, string> = { 'WEB-DL': 'from a streaming service', WEBRip: 'from a streaming service', BluRay: 'from disc', Remux: 'untouched disc copy', HDTV: 'recorded from TV', DVD: 'from DVD', CAM: 'filmed in a cinema' };
/** "1080p, from disc", or nothing when the name of the release doesn't say. */
export const release = (f: ReleaseFacts) => [f.resolution === 2160 ? '4K' : f.resolution && `${f.resolution}p`, FROM[f.source ?? ''], (f.hdr || f.dolbyVision) && 'HDR'].filter(Boolean).join(', ');

/** Sizes and speeds, small ones too. */
export const size = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : gb(bytes));
/** Which disk a folder is on and what is free there: "Fast disk, SSD, 412 GB free" */
export const spot = (p?: PlaceView) => (!p ? '' : p.fault?.code === 'gone' ? `${p.disk ?? 'The disk'}, not connected` : [p.disk, p.diskKind, p.free !== null && `${gb(p.free)} free`].filter(Boolean).join(', '));
export const above = (path: string) => path.replace(/[\\/][^\\/]*$/, '') || (path.startsWith('/') ? '/' : '');

/** The first sentence says what is wrong, the rest what to do. */
export function parts(message: string): [title: string, text: string] {
  const n = message.search(/\.\s/);
  return n < 0 ? [message.replace(/\.$/, ''), ''] : [message.slice(0, n), message.slice(n + 2)];
}
export const said = (e: unknown) => (e instanceof ApiProblem ? e.message : problem(e));
