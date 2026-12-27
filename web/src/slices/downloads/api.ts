import { useMutation, useQuery } from '@tanstack/react-query';
import { api, ApiProblem, problem, queries } from '../../api/client';
import { runs, useMe } from '../../api/me';
import type { AppKind, AppView, CheckChange, CheckCount, CheckView, DownloadsView, DownloadView, Fault, FixChange, FixView, PlacesChange, PlacesView, PlaceView, PlayerView, ReleaseFacts, RequestLists, Settled, TagsChange, TagsView, TitleRef } from '../../api/types';
import { gb, many, useToast } from '../../kit';

export { problem };
export const at = encodeURIComponent;
export const useRuns = () => runs(useMe().data?.person);

export const useDownloads = (on = true) => useQuery({ queryKey: ['downloads'], queryFn: () => api<DownloadsView>('GET', '/downloads'), enabled: on });
export const useChecks = (on = true) => useQuery({ queryKey: ['checks'], queryFn: () => api<CheckView[]>('GET', '/checks'), enabled: on });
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
/** A download that waits for room in the temporary folder. */
export const isFull = (d: DownloadView) => d.state === 'starting' && d.stuck?.code === 'space';
/** Requests that wait for room in the library. */
export function useNoRoom(on = true) {
  const full = useDownloads(on).data?.now.filter(isFull).map((d) => d.requestId) ?? [];
  return useRequests(on)?.moving.lines.filter((r) => r.stuck?.code === 'space' && !full.includes(r.id)) ?? [];
}
/** How many wait for a silent app. */
export const waitsForApp = (r?: RequestLists) => r?.moving.lines.filter((l) => l.stuck?.code === 'client').length ?? 0;

// ---------- The sidebar, the setup guide and the settings page ----------

export const useWaiting = () => useQuery({ queryKey: ['checks', 'count'], queryFn: () => api<CheckCount>('GET', '/checks/count'), enabled: useRuns() }).data?.waiting ?? 0;
export const useAnyApp = () => !!useApps().data?.length;
export const usePlayerOn = () => !!usePlayer().data?.connected;

export const useAppsSub = () => { const all = useApps().data; return all ? all.map((a) => `${a.name}${a.answers ? '' : ", doesn't answer"}`).join('. ') || 'None yet' : ''; };
export const useAppsTone = () => (useApps().data?.some((a) => !a.answers) ? 'need' as const : undefined);
/** What is wrong with the folders on the way, the temporary one first. */
export const faults = (p?: PlacesView) => (p ? ([['unfinished', p.unfinished.fault], ['finished', p.finished.fault]] as const).filter((x): x is ['unfinished' | 'finished', Fault] => !!x[1]) : []);
export function usePlacesSub() {
  const p = usePlaces().data;
  return !p ? '' : faults(p)[0]?.[1].title ?? (p.unfinished.path && p.finished.path ? `First ${p.unfinished.path}, then ${p.finished.path}` : p.finished.path ?? 'Connect a download app first');
}
export const usePlacesTone = () => (faults(usePlaces().data).length ? 'need' as const : undefined);
export const useTagsSub = () => { const t = useTags().data; return t ? t.rules.map((r) => `${r.says} go to ${r.path}`).join('. ') || 'Every download gets tags. No rules yet' : ''; };
export const usePlayerSub = () => { const p = usePlayer().data; return !p ? '' : !p.connected ? 'Not connected' : p.answers ? 'Connected' : "Doesn't answer"; };

// ---------- Changes ----------

const again = (...keys: string[]) => Promise.all(keys.map((k) => queries.invalidateQueries({ queryKey: [k] })));
export const answered = () => again('checks', 'downloads', 'library', 'requests', 'titles');

/**
 * Something that counts at once, without a button to save it. What goes wrong is a sentence at the bottom. Two changes of one thing go one after the other, because on a slow network the
 * first could arrive last. The page only loads anew after the last one.
 */
function useNow<T>(what: string, run: (change: T) => Promise<unknown>, ...keys: string[]) {
  const toast = useToast(), mutationKey = ['now', what];
  return useMutation({ mutationKey, scope: { id: what }, mutationFn: run, onError: (e) => toast(e.message), onSettled: () => (queries.isMutating({ mutationKey }) > 1 ? undefined : again(...keys)) });
}
const places = (c: Partial<PlacesChange>) => api('PATCH', '/files/places', { temp: null, skipFull: null, after: null, ...c });
export const usePlacesChange = () => useNow('places', places, 'clients');
export const useTagsChange = () => useNow('tags', (c: Partial<TagsChange>) => api('PATCH', '/tags', { upperWins: null, ask: null, order: null, ...c }), 'library', 'checks');
export const useCheckChange = (id: string) => useNow(`check ${id}`, (c: Partial<CheckChange>) => api('PATCH', `/checks/${at(id)}`, { titleId: null, tags: null, folderId: null, film: null, ...c }), 'checks');
export const useAct = (id: string) => useNow(`act ${id}`, (what: 'pause' | 'resume' | 'retry') => api('POST', `/downloads/${at(id)}/${what}`), 'downloads');

/** Tries a silent app again, and says how many downloads went on. On the hook, because the button goes when the app answers. */
export function useTestApp(kind: AppKind, name: string, waiting: number) {
  const toast = useToast();
  return useMutation({ mutationFn: () => api('POST', `/clients/${kind}/test`), onMutate: () => waiting, onSuccess: (_, __, waited) => toast(`${name} answers${waited ? `. ${many(waited, 'download')} carried on.` : ''}`), onError: (e) => toast(e.message), onSettled: () => again('clients', 'downloads', 'requests', 'health') });
}

/** Turning the temporary folder off can be taken back. */
export function useTempOff() {
  const toast = useToast(), back = useNow('places', places, 'clients');
  return useMutation({ mutationFn: () => places({ temp: false }), onSuccess: () => toast('No temporary folder any more', () => back.mutate({ temp: true })), onError: (e) => toast(e.message), onSettled: () => again('clients') });
}

export const yes = (id: string, always = false) => api<Settled>('POST', `/checks/${at(id)}/yes`, { always });
export const previewFix = (id: string, change: Partial<FixChange>) => api<FixView>('POST', `/downloads/${at(id)}/fix/preview`, { titleId: null, tags: null, folderId: null, ...change });

/** Says what became of a press, with Undo for as long as movo can take it back. coming: it is a large file, and goes on by itself. */
export function useSaid() {
  const toast = useToast();
  return (s: Settled, done: string, coming: string) => toast(s.stayed ?? (s.coming ? coming : done), s.undo.length ? () => void api('POST', '/downloads/undo', { ids: s.undo }).catch((e: Error) => toast(e.message)).then(answered) : undefined);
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
