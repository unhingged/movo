import { keepPreviousData, useInfiniteQuery, useMutation, useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { api, ApiProblem, problem, queries, runs, usePerson } from '@/api/client';
import { answered, at, freshRequests, size, useDownloads, useNoRoom, usePlaces } from '@/api/downloads';
import type { DownloadView, LibraryFolderView, LibraryView, PlacesView, RequestPage, RoomDone, RoomPick, RoomView, StoragePage, StorageView } from '@/api/types';
import { short, toast } from '@/kit';
import { gb, list, many } from '@/look';
import type { AskIt } from '@/phone/requests/model';
import { before, called, freedLine, LARGEST, others, roomLine, since, someOf, stockLine, titleLine, type By, type Stock } from './stock';

/* The space on the disks without a drawing: what there is, what takes the most, and how some of it goes. Its words are in stock.ts, and the TV draws it its own way (tv/storage.tsx). */

const missing = (e: unknown) => e instanceof ApiProblem && e.status === 404, query = (all: Record<string, string | number>) => new URLSearchParams(Object.entries(all).filter(([, v]) => v !== '').map(([k, v]) => [k, String(v)])).toString();
const silent = (s?: Stock) => !!s?.disks.some((d) => d.state === 'silent');

/** Every disk with what is on it. A movo from before this page has no answer for that, so it is put together from what it does say. */
async function readStock(): Promise<Stock> {
  try { return { ...(await api<StorageView>('GET', '/files/storage')), old: false }; } catch (e) {
    if (!missing(e)) throw e;
    const [folders, places, all] = await Promise.all([api<LibraryFolderView[]>('GET', '/library/folders'), api<PlacesView>('GET', '/files/places').catch(() => undefined), api<LibraryView>('GET', '/library?sort=size&take=1')]);
    return before(folders, places, all);
  }
}
/** A disk that is asleep is asked again until it answers. */
export const useStock = (on = true) => useQuery({ queryKey: ['library', 'storage'], queryFn: readStock, enabled: runs(usePerson()) && on, staleTime: (q) => (silent(q.state.data) ? 0 : 30_000), refetchInterval: (q) => (silent(q.state.data) ? 10_000 : false) });
/** What the row in the account says. As long as movo hasn't answered it says what is behind it. */
export function useStockLine() { const s = useStock().data; return s ? stockLine(s) : 'What is free, and what takes the most'; }

const STEP = 60, SORT = { size: 'size', added: '', oldest: '', name: 'name' } as const;
async function readTitles({ kind, sort }: By, skip: number): Promise<StoragePage> {
  const which = { kind: kind === 'all' ? '' : kind, skip, take: STEP };
  try { return await api<StoragePage>('GET', `/files/titles?${query({ ...which, sort })}`); } catch (e) {
    if (!missing(e)) throw e;
    const l = await api<LibraryView>('GET', `/library?${query({ ...which, sort: SORT[sort] })}`);
    return { total: l.total, size: l.size, titles: l.titles.map((t) => ({ title: t.title, size: t.size, resolution: t.resolution, addedAt: t.addedAt, parts: [] })) };
  }
}
/** The whole library by what it takes, one part after the other. "Takes the most" is the beginning of the same list. */
export function useTitleList(by: By) {
  const q = useInfiniteQuery({
    queryKey: ['library', 'storage', 'titles', by], queryFn: ({ pageParam }) => readTitles(by, pageParam), initialPageParam: 0, enabled: runs(usePerson()), placeholderData: keepPreviousData,
    getNextPageParam: (last, all) => { const n = all.reduce((x, p) => x + p.titles.length, 0); return last.titles.length && n < last.total ? n : undefined; },
  }), pages = q.data?.pages;
  // Something that comes or goes meanwhile moves the others, and one could be on two pages
  const titles = useMemo(() => [...new Map(pages?.flatMap((p) => p.titles).map((t) => [t.title.id, titleLine(t)])).values()], [pages]);
  return { q, titles, all: pages?.[0] };
}

/* Which ones "All titles" shows, and in which order. It stays while the app is open. */
let now = LARGEST;
const ears = new Set<() => void>();
export const setBy = (change: Partial<By>) => { now = { ...now, ...change }; ears.forEach((f) => f()); };
export const useBy = () => useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, () => now);

/** The titles of the fullest disk, the largest first. An older movo gives twelve, whatever it is asked for, and doesn't say how many there are. */
const MORE = 24;
const useRoomPages = () => useInfiniteQuery({
  queryKey: ['library', 'room'], queryFn: ({ pageParam }) => api<Omit<RoomView, 'total'> & { total?: number }>('GET', pageParam ? `/files/room?${query({ skip: pageParam, take: MORE })}` : '/files/room'), initialPageParam: 0, staleTime: 0,
  getNextPageParam: (last, all) => { const n = all.reduce((x, p) => x + p.titles.length, 0); return last.titles.length && last.total != null && n < last.total ? n : undefined; },
});
/** A few at a time: a slow disk needs its time for each, and movo answers after every part. What went before something failed is gone, and is said. */
const PART = 6;
async function drop(all: RoomPick[]): Promise<RoomDone & { broke?: string }> {
  const done: RoomDone & { broke?: string } = { freed: 0, gone: [], kept: [] };
  for (let i = 0; i < all.length; i += PART) {
    try { const d = await api<RoomDone>('POST', '/files/room', { titles: all.slice(i, i + PART) }); done.freed += d.freed; done.gone.push(...d.gone); done.kept.push(...d.kept); }
    catch (e) { if (!i) throw e; done.broke = problem(e) ?? "movo couldn't do the rest."; break; }
  }
  return done;
}

/** How many of these don't wait for room any more. movo looks at them right after the room is there, and on a slow server that takes a moment. */
async function going(waited: string[]) {
  for (const end = Date.now() + 3000; ;) {
    const still = (await freshRequests())?.moving.lines.filter((r) => r.stuck?.code === 'space').map((r) => r.id), on = still ? waited.filter((id) => !still.includes(id)).length : 0;
    if (on === waited.length || Date.now() >= end) return on;
    await new Promise((r) => setTimeout(r, 300));
  }
}
/** Deletes titles for good, so that a request that waits for room can go on. The largest first. */
export function useMakeRoom(ask: AskIt, done: () => void) {
  const q = useRoomPages(), pages = q.data?.pages, first = pages?.[0], disks = useStock().data?.disks ?? [], [picked, setPicked] = useState<string[]>([]), wait = useNoRoom(), titles = [...new Map(pages?.flatMap((p) => p.titles).map((t) => [t.title.id, t])).values()], on = titles.filter((t) => picked.includes(t.title.id)), more = on.reduce((n, t) => n + t.frees, 0);
  // How much they need is on the page of each request
  const need = useQueries({ queries: wait.map((r) => ({ queryKey: ['requests', 'one', r.id], queryFn: () => api<RequestPage>('GET', `/requests/${at(r.id)}`) })), combine: (all) => all.reduce((n, x) => n + (x.data?.request.release?.size ?? 0), 0) });
  const go = useMutation({
    mutationFn: () => drop(on.map((t): RoomPick => ({ titleId: t.title.id, seen: t.seen }))),
    onMutate: () => wait.map((r) => r.id),
    onSuccess: async (d, _, waited) => {
      setPicked([]);
      await Promise.all([answered(), queries.invalidateQueries({ queryKey: ['health'] })]);
      if (d.kept.length || d.broke) return;
      const n = await going(waited);
      done();
      toast(`${freedLine(d.freed, d.gone.length)}${n ? `, and ${many(n, 'download')} carried on` : ''}`);
    },
    onError: () => void q.refetch(),
  });
  const kept = go.data?.kept ?? [], gone = go.data?.gone ?? [], broke = go.data?.broke, disk = disks.length > 1 && first?.path ? disks.find((d) => d.path === first.path) : undefined;
  return {
    q, error: go.error, busy: go.isPending, ok: on.length ? `Delete ${many(on.length, 'title')}` : 'Delete', off: !on.length,
    says: `Choose what can go.${need > 0 ? ` ${list(wait.map((r) => r.titleName))} ${wait.length === 1 ? 'needs' : 'need'} ${gb(need)}.` : ''}`,
    /** Which ones these are, and how to get at the others */
    which: first ? roomLine(titles.length, first.total, disk ? called(disk, disks) : null) : '', foot: `${first && others(titles.length, first.total) ? 'A newer movo on your server shows the others too. ' : ''}Adding a second disk is the other way. That is done in a browser.`,
    more: q.hasNextPage ? { busy: q.isFetchingNextPage, press: () => void q.fetchNextPage() } : null, broke: q.isFetchNextPageError ? problem(q.error) ?? "movo doesn't answer" : null,
    free: first?.free != null ? [`${gb(first.free + more)} free`, more > 0 ? `, ${gb(more)} more than now` : ' now'] as const : null,
    kept: kept.length || broke ? { title: gone.length ? `${freedLine(go.data!.freed, gone.length)}, but not everything is gone` : 'Nothing was deleted', text: `${gone.length ? `${list(gone)} ${gone.length === 1 ? 'is' : 'are'} gone. ` : ''}${[...kept.map((k) => `${k.title}: ${k.why}`), broke].filter(Boolean).join(' ')}` } : null,
    titles: titles.map((t) => { const id = t.title.id, is = picked.includes(id); return { id, name: t.title.name, on: is, sub: `${[gb(t.size), t.quality, t.addedAt && `added ${since(t.addedAt)}`].filter(Boolean).join(', ')}${t.why ? `. ${t.why}` : ''}`, flip: t.why ? undefined : () => { if (!go.isPending) setPicked(is ? picked.filter((x) => x !== id) : [...picked, id]); } }; }),
    drop: async () => { if (await ask({ title: `Delete ${many(on.length, 'title')}?`, text: `${list(someOf(on.map((t) => t.title.name)))} will be deleted from the disk. This can't be undone.`, ok: 'Delete', danger: true })) go.mutate(); },
  };
}

/** The folder a film downloads to has no room for the next one, or it isn't there. movo can download it to another one. */
export function useNoSpace(id: string, done: () => void) {
  const p = usePlaces().data, all = useDownloads().data?.now, now = all?.find((d) => d.id === id), [was, setWas] = useState<DownloadView | undefined>(now);
  if (now && !was) setWas(now);
  const d = now ?? was, ends = p?.finished, temp = p?.unfinished.path, gone = p?.unfinished.fault?.code === 'gone';
  const act = useMutation({ mutationFn: () => api('POST', `/downloads/${at(id)}/direct`), onSuccess: async () => { done(); toast(`${short(d?.title.name ?? 'It')} downloads to ${ends?.path}`, undefined, 'download'); await answered(); } });
  if (!d || !(!all || now?.stuck?.code === 'space')) return null;
  return {
    title: gone ? `${d.title.name} can't download yet` : `No room for ${d.title.name}`, ready: !!p, error: act.error, go: p && !(ends?.free != null && ends.free < d.size) ? { busy: act.isPending, press: () => act.mutate() } : null, foot: `Choosing another folder instead of ${temp} is done in a browser.`,
    says: `${gone ? `The disk of ${temp} isn't connected` : `It needs ${size(d.size)}, and ${temp} has ${gb(p?.unfinished.free ?? 0)} left`}. movo can download it straight to ${ends?.path}${ends?.free != null ? `, which has ${gb(ends.free)} free` : ''}.`,
    inside: (all ?? []).filter((x) => x.id !== d.id && x.state === 'downloading' && x.way.length > 2 && x.way[0] === temp).map((x) => ({ id: x.id, title: x.title, sub: `${Math.round(x.percent)}% of ${size(x.size)}` })), temp,
  };
}
