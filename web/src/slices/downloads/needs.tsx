import { lazy, Suspense, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import type { AppView } from '../../api/types';
import { Button, gb, many, Note } from '../../kit';
import type { Need } from '../../slice';
import { useFolders } from '../catalogue/api';
import { faults, host, isFull, useApps, useDownloads, useNoRoom, usePlaces, usePlayer, useRequests, useRuns, useTestApp, waitsForApp } from './api';

const PlaceSheet = lazy(() => import('./PlaceSheet').then((m) => ({ default: m.PlaceSheet }))), SpaceSheet = lazy(() => import('./SpaceSheet').then((m) => ({ default: m.SpaceSheet }))), RoomSheet = lazy(() => import('./RoomSheet'));
const LOW = 100e9, HARDLY = 30e9;

/* What a window puts right takes its line away at once. So the window doesn't hang on the line: it has a place of its own on the page */
type Window = (close: () => void) => ReactNode;
let open: Window | undefined;
const heard = new Set<() => void>(), listen = (f: () => void) => { heard.add(f); return () => void heard.delete(f); };
const show = (what?: Window) => { open = what; heard.forEach((f) => f()); }, close = () => show();

export const Opens = ({ label, says, sheet }: { label: string; says?: string; sheet: Window }) => <Button label={says} onClick={() => show(sheet)}>{label}</Button>;

/** The window that a line under "Needs you" opened. Every page that shows those lines has it once. */
export function NeedWindow() {
  const now = useSyncExternalStore(listen, () => open);
  useEffect(() => close, []);
  return now ? <Suspense>{now(close)}</Suspense> : null;
}

/** Download apps, room, folders on the way, and Jellyfin. */
export function useDownloadNeeds(): Need[] {
  const on = useRuns(), apps = useApps().data, places = usePlaces().data, player = usePlayer().data, folders = useFolders().data, all = useDownloads(on).data?.now, waiting = waitsForApp(useRequests(on)), short = useNoRoom(on).length;
  if (!on) return [];
  const known = folders?.filter((f) => f.free != null).map((f) => f.free!) ?? [], free = known.length ? Math.min(...known) : Infinity;
  return [
    ...(apps && !apps.length ? [{ id: 'no-client', order: 30, tone: 'need', icon: 'download', title: 'No download app yet', text: 'Connect qBittorrent or SABnzbd, so movo can hand over what it finds.', acts: <Button to="/settings/downloads">Connect one</Button> } satisfies Need] : []),
    ...(apps ?? []).filter((a) => !a.answers).map((a): Need => ({ id: `app-${a.kind.toLowerCase()}`, order: 40, tone: 'fail', icon: 'download', title: `${a.name} doesn't answer`, text: `${waiting ? `${many(waiting, 'download')} ${waiting === 1 ? 'is' : 'are'} waiting for it. ` : ''}Check that it's running on ${host(a.address)}, then test it.`, acts: <TestApp of={a} waiting={waiting} /> })),
    ...(free < LOW ? [{ id: 'space', order: 50, tone: free < HARDLY ? 'fail' : 'need', icon: 'disk', title: `${gb(free)} left for movies and series`, text: short ? `${many(short, 'title')} ${short === 1 ? 'needs' : 'need'} more than that and ${short === 1 ? 'waits' : 'wait'} until there is room.` : 'Enough for a title or two. After that, downloads wait.', acts: <Opens label="Make room" sheet={(close) => <RoomSheet onClose={close} />} /> } satisfies Need] : []),
    ...faults(places).map(([what, f]): Need => ({ id: `place-${what}`, order: 60, tone: 'need', icon: 'folder', title: f.title, text: f.text, acts: <Opens label="Choose another folder" sheet={(close) => <PlaceSheet what={what} onClose={close} />} /> })),
    ...(all ?? []).filter(isFull).map((d): Need => ({ id: `full-${d.id}`, order: 70, poster: { id: d.title.id, name: d.title.name }, title: `No room to download ${d.title.name}`, text: d.stuck!.text, acts: <Opens label="See options" says={`See options for ${d.title.name}`} sheet={(close) => <SpaceSheet of={d} onClose={close} />} />, requestIds: d.requestId ? [d.requestId] : [] })),
    ...(player?.connected && !player.answers ? [{ id: 'player', order: 110, tone: 'need', icon: 'play', title: "Jellyfin doesn't answer", text: "movo tells it about new files when it's back. You can still watch everything in movo.", acts: <Button to="/settings/jellyfin">Open Jellyfin settings</Button> } satisfies Need] : []),
  ];
}

export const Silent = ({ of: a, waiting }: { of: AppView; waiting: number }) => <Note tone="need" title={`${a.name} doesn't answer`} actions={<TestApp of={a} waiting={waiting} />}>Downloads wait until it's back. Check that it's running on {host(a.address)}.</Note>;

function TestApp({ of: a, waiting }: { of: AppView; waiting: number }) {
  const test = useTestApp(a.kind, a.name, waiting);
  return <Button icon="refresh" busy={test.isPending} label={`Test ${a.name} again`} onClick={() => test.mutate()}>{test.isPending ? 'Testing' : 'Test again'}</Button>;
}
