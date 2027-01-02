/* What needs whoever runs movo: the lines of "Needs you" in the web app, with the place on the phone that helps. The ids are those of the health page, so both say the same. */
import { useQuery } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import { gb, many, say, type IconName, type Tone } from '../look';
import { ofDownload, ofFiles } from '../phone/asks/model';
import { WRONG } from '../phone/requests/words';
import { useAsks } from './asks';
import { api } from './client';
import { faults, host, isFull, useApps, useDownloads, useNoRoom, usePlaces, usePlayer, useRequests, useRuns, waitsForApp } from './downloads';
import { inTrouble, useIndexers } from './indexers';
import { useCatalogue, useFolders } from './library';
import { useStuck } from './requests';
import type { SubtitleNeed } from './types';

export interface Need { id: string; order: number; tone: Tone; icon: IconName; poster?: { id: string; name: string }; title: string; text: string; go: Href }
const LOW = 100e9, HARDLY = 30e9, SERVICE = 'OpenSubtitles';
const connection = (what: string, id?: string): Href => ({ pathname: '/sheet/connection', params: id ? { what, id } : { what } }), title = (id: string): Href => ({ pathname: '/title/[id]', params: { id } }), request = (id: string): Href => ({ pathname: '/request/[id]', params: { id } });

export function useNeeds(): Need[] {
  const on = useRuns(), apps = useApps().data, places = usePlaces().data, player = usePlayer().data, folders = useFolders().data, key = useCatalogue().data?.state, all = useDownloads(on).data?.now, waiting = waitsForApp(useRequests(on)), short = useNoRoom(on).length;
  const sites = useIndexers().data, stuck = useStuck(on).data, subtitles = useQuery({ queryKey: ['subtitles', 'needs'], queryFn: () => api<SubtitleNeed[]>('GET', '/subtitles/needs'), enabled: on }).data ?? [], { files: f, loads: l = [] } = useAsks();
  if (!on) return [];
  const known = folders?.filter((x) => x.free != null).map((x) => x.free!) ?? [], free = known.length ? Math.min(...known) : Infinity, out: Need[] = [], add = (id: string, order: number, tone: Tone, icon: IconName, title_: string, text: string, go: Href, poster?: Need['poster']) => out.push({ id, order, tone, icon, title: title_, text, go, poster });

  if (key === 'missing' || key === 'refused') add('no-key', 5, 'need', 'film', key === 'missing' ? 'No key for the movie database' : "The movie database doesn't accept the key", "movo can't find titles or posters without it.", '/browser');
  if (folders && !folders.length) add('no-folders', 10, 'need', 'folder', 'movo has no folders yet', 'It needs to know where your movies and series are.', '/browser');
  if (sites && !sites.length) add('no-indexer', 20, 'need', 'indexers', 'No indexer yet', 'movo has nowhere to look, so approved requests wait.', '/indexers');
  if (apps && !apps.length) add('no-client', 30, 'need', 'download', 'No download app yet', 'Connect qBittorrent or SABnzbd, so movo can hand over what it finds.', '/browser');
  for (const a of apps ?? []) if (!a.answers) add(`app-${a.kind.toLowerCase()}`, 40, 'fail', 'download', `${a.name} doesn't answer`, `${waiting ? `${many(waiting, 'download')} ${waiting === 1 ? 'is' : 'are'} waiting for it. ` : ''}Check that it's running on ${host(a.address)}, then test it.`, connection('app', a.kind));
  if (free < LOW) add('space', 50, free < HARDLY ? 'fail' : 'need', 'disk', `${gb(free)} left for movies and series`, short ? `${many(short, 'title')} ${short === 1 ? 'needs' : 'need'} more than that and ${short === 1 ? 'waits' : 'wait'} until there is room.` : 'Enough for a title or two. After that, downloads wait.', '/storage');
  for (const [what, x] of faults(places)) add(`place-${what}`, 60, 'need', 'folder', x.title, x.text, '/browser');
  for (const d of (all ?? []).filter(isFull)) add(`full-${d.id}`, 70, 'need', 'disk', `No room to download ${d.title.name}`, d.stuck!.text, connection('space', d.id), { id: d.title.id, name: d.title.name });

  // Complete downloads wait for an answer. A file nobody asked for can wait, so it comes last
  const first = l[0] ? ofDownload(l[0]) : f?.items[0] && ofFiles(f.items[0]), questions = l.length + (f?.questions ?? 0);
  if (first && questions === 1) add(`check-${first.id}`, l.length ? 80 : 130, l.length ? 'need' : 'off', 'film', first.h, first.why, { pathname: '/checks', params: { id: first.id } }, first.title && !first.title.none ? { id: first.title.id, name: first.title.name } : undefined);
  else if (first) add('asks', l.length ? 80 : 130, l.length ? 'need' : 'off', 'eye', `${l.length && f?.files ? `${questions.toLocaleString('en-US')} things` : l.length ? many(l.length, 'download') : many(f!.files, 'file')} movo isn't sure about`, 'One press answers each. No file is changed.', '/checks');

  for (const x of (sites ?? []).filter(inTrouble)) add(`indexer-${x.id}`, 90, 'need', 'indexers', x.trouble!.title, x.trouble!.text, { pathname: '/indexers/[id]', params: { id: x.id } });
  for (const w of stuck?.wrong ?? []) add(`wrong-${w.id}`, 100, 'need', 'warn', `${w.titleName}: ${WRONG[w.kind][0].toLowerCase()}`, w.kind === 'other' ? `${w.by.name} says so. One press puts it right.` : `${w.by.name} says so. movo can look for another copy.`, w.kind === 'other' ? { pathname: '/checks', params: { title: w.titleId } } : title(w.titleId));
  if (player?.connected && !player.answers) add('player', 110, 'need', 'play', "Jellyfin doesn't answer", "People can't open titles from movo until it does.", '/browser');
  for (const r of stuck?.stuck ?? []) add(r.id, 120, 'need', 'requests', `${r.titleName}: ${say(r).text.toLowerCase()}`, r.stuck!.text, request(r.id), { id: r.titleId, name: r.titleName });
  for (const n of subtitles) {
    const wait = `${many(n.titles, 'title')} ${n.titles === 1 ? 'waits' : 'wait'}`;
    if (n.kind === 'signIn') add('subtitles', 125, 'need', 'captions', `${SERVICE} doesn't let movo in`, `${wait} for subtitles until you sign in again.`, { pathname: '/subtitles', params: { again: '1' } });
    else if (n.kind === 'key') add('subtitles', 125, 'need', 'captions', `${SERVICE} doesn't accept the key`, `${wait} for subtitles until movo has another one.`, { pathname: '/subtitles', params: { again: '1' } });
    else if (n.kind === 'folder') add(n.id, 125, 'need', 'folder', "movo can't save subtitles", `It may look in ${n.path}, but not write. ${many(n.titles, 'title')} ${n.titles === 1 ? 'has' : 'have'} some waiting.`, '/subtitles');
    else if (n.title) add(n.id, 125, 'need', 'captions', `${n.title.name}${n.episode ? `, episode ${n.episode}` : ''}: subtitles are out of step`, `${n.by?.name ?? 'Somebody'} says so, and movo couldn't fix it alone.`, title(n.title.id), { id: n.title.id, name: n.title.name });
  }
  return out.sort((a, b) => a.order - b.order);
}
