import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { useAsks } from '@/api/asks';
import { answered, at, size, useApps, useDownloads, useRequests, waitsForApp } from '@/api/downloads';
import { inTrouble, useIndexers } from '@/api/indexers';
import { useFolders } from '@/api/library';
import { useMoving } from '@/api/requests';
import type { DownloadsView } from '@/api/types';

/* Downloads without their drawing: what is on the page, what each line says, and how one is removed. The TV draws it its own way (tv/downloads.tsx). */

const LOW = 100e9;
/** What is on its way, what is in the way, and how the programs at home are. */
export function useLoads(d: DownloadsView) {
  const lists = useRequests(), apps = useApps().data ?? [], folders = useFolders().data ?? [], sites = (useIndexers().data ?? []).filter(inTrouble);
  const check = d.now.filter((x) => x.state === 'checking'), /* Its line stays where it is until the film is here */ run = d.now.filter((x) => x.state === 'downloading' || x.state === 'filing'), shown = new Set([...check, ...run].map((x) => x.requestId)), next = useMoving(lists?.moving.lines ?? []).filter((r) => !shown.has(r.id)), asked = new Set(next.map((r) => r.id));
  // Something nobody asked for has no request that could stand for it
  const own = d.now.filter((x) => x.state === 'starting' && lists && !asked.has(x.requestId ?? '')), disk = folders.filter((f) => f.free != null).sort((a, b) => a.free! - b.free!)[0];
  const speed = (name: string) => run.filter((x) => x.app === name && !x.paused).reduce((n, x) => n + x.speed, 0);
  return { apps: apps.map((of) => ({ of, says: !of.answers ? 'No answer' : speed(of.name) ? `${size(speed(of.name))} a second` : 'Ready, nothing to do' })), sites, check, now: [...run, ...own], next, disk, tight: !!disk && disk.free! < LOW, waiting: waitsForApp(lists), lit: (lists?.waiting.lines[0] ?? lists?.moving.lines[0] ?? lists?.ready.lines[0])?.titleId };
}

/** Removes a download. said: what comes next. Empty when nothing does, because the list shows that it is gone. check: it waits for an answer. Then no is the answer, and it has its own address. */
export function useRemove(id: string, check: boolean, done: (said: string) => void) {
  const all = useDownloads().data?.now, asks = useAsks(check).loads, c = check ? asks?.find((x) => x.id === id) : undefined, now = c ? { requestId: c.requestId, title: c.asked.id ? c.asked : c.title, app: c.app } : all?.find((x) => x.id === id || (check && x.checkId === id)), [was] = useState(now), d = was ?? now, [next, setNext] = useState<'other' | 'stop'>('other'), asked = !!d?.requestId, other = asked && next === 'other';
  const go = useMutation({ mutationFn: () => (asked && !other ? api('POST', `/requests/${at(d!.requestId!)}/decline`, { reason: 'The download was removed' }) : check ? api('POST', `/checks/${at(id)}/no`) : api('POST', `/downloads/${at(id)}/remove`, { lookAgain: asked })), onSuccess: async () => { await answered(); done(other ? 'Removed. Looking for another one' : ''); } });
  return { d, asked, next, setNext, go, says: `${d?.app ? 'The unfinished file is deleted.' : 'The file stays where it is.'}${asked ? ' What should happen next?' : ' Nobody asked for it, so nothing follows.'}` };
}
