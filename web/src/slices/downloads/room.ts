import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, problem } from '../../api/client';
import type { RoomDone, RoomPick, RoomView, StorageDisk, StorageView } from '../../api/types';
import { ago, gb, many } from '../../kit';

/* Making room without its drawing: which titles there are, how they go, and the words. The app says the same (apps/movo/src/phone/downloads). */

const FIRST = 12, MORE = 24;
/** The titles of the fullest disk, the largest first. An older movo gives twelve, whatever it is asked for, and doesn't say how many there are. */
export const useRoomPages = () => useInfiniteQuery({
  queryKey: ['library', 'room'], queryFn: ({ pageParam }) => api<Omit<RoomView, 'total'> & { total?: number }>('GET', pageParam ? `/files/room?skip=${pageParam}&take=${MORE}` : '/files/room'), initialPageParam: 0, staleTime: 0, gcTime: 0,
  getNextPageParam: (last, all) => { const n = all.reduce((x, p) => x + p.titles.length, 0); return last.titles.length && last.total != null && n < last.total ? n : undefined; },
});
/** What the disk at this path is called, when there are others it could be. */
export function useDiskName(path?: string | null) {
  const all = useQuery({ queryKey: ['library', 'storage'], queryFn: () => api<StorageView>('GET', '/files/storage'), enabled: !!path }).data?.disks ?? [], d = all.length > 1 ? all.find((x) => x.path === path) : undefined;
  return d ? called(d, all) : null;
}

/** A few at a time: a slow disk needs its time for each, and movo takes only so many at once. What went before something failed is gone, and is said. */
const PART = 6;
export async function drop(all: RoomPick[]): Promise<RoomDone & { broke?: string }> {
  const done: RoomDone & { broke?: string } = { freed: 0, gone: [], kept: [] };
  for (let i = 0; i < all.length; i += PART) {
    try { const d = await api<RoomDone>('POST', '/files/room', { titles: all.slice(i, i + PART) }); done.freed += d.freed; done.gone.push(...d.gone); done.kept.push(...d.kept); }
    catch (e) { if (!i) throw e; done.broke = problem(e) ?? "movo couldn't do the rest."; break; }
  }
  return done;
}

/* Two disks of the same name, or one without, go by their folder */
const called = (d: StorageDisk, all: StorageDisk[]) => (d.name && all.filter((x) => x.name === d.name).length === 1 ? d.name : d.path.split(/[\\/]/).filter(Boolean).at(-1) ?? d.path);
/** What a deletion brought. Files that something else still holds free nothing, and neither does a disk that tells it late. */
export const freedLine = (freed: number, gone: number) => (freed > 0 ? `${gb(freed)} freed` : `${many(gone, 'title')} deleted`);
/** An older movo gave only the first twelve and didn't say that there are more. */
export const others = (shown: number, all?: number) => all == null && shown >= FIRST;
/** Which ones the list shows: "The 12 largest of 1,455 titles on /movies, the fullest disk." */
export function roomLine(shown: number, all: number | undefined, disk: string | null) {
  const on = disk ? ` on ${disk}, the fullest disk` : '';
  if (!shown) return 'There is nothing here yet that could go.';
  if (others(shown, all)) return `The ${shown} largest titles${on}.`;
  return all != null && shown < all ? `The ${shown} largest of ${many(all, 'title')}${on}.` : `${many(shown, 'title')}${on}${shown > 1 ? ', the largest first' : ''}.`;
}
/** Names for a question: four at most, then how many more. */
export const someOf = (names: string[]) => (names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names);
/** How long it is here, in words that help to decide: nobody counts 1,040 days. */
export function since(at: string) {
  const days = Math.floor((Date.now() - Date.parse(at)) / 86_400_000);
  return days < 60 ? ago(at).toLowerCase() : days < 700 ? `${Math.round(days / 30.44)} months ago` : `${Math.max(2, Math.floor(days / 365.25))} years ago`;
}
