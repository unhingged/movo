import { lazy } from 'react';
import type { SubtitleNeed } from '../../api/types';
import { Button, many } from '../../kit';
import type { Need } from '../../slice';
import { Opens } from '../downloads/needs';
import { useOpen, useSettings, waiting } from './api';
import { AGAIN, SERVICE } from './words';

const Locked = lazy(() => import('./Locked'));

/** The folder a line is about, as the settings know it. */
function Folder({ path, onClose }: { path: string; onClose: () => void }) {
  const folder = useSettings().data?.locked.find((f) => f.path === path);
  return folder ? <Locked of={folder} onClose={onClose} /> : null;
}

/** Only what movo can't solve alone. A film without subtitles isn't a problem of anybody here. */
export const useSubtitleNeeds = (): Need[] => (useOpen().data ?? []).map((n) => ({ order: 125, tone: 'need', icon: 'captions', ...said(n) }));

function said(n: SubtitleNeed): Pick<Need, 'id' | 'title' | 'text' | 'acts' | 'icon'> {
  // The health page has the same line under this name
  if (n.kind === 'signIn') return { id: 'subtitles', icon: 'captions', title: `${SERVICE} doesn't let movo in`, text: `${waiting(n.titles)} for subtitles until you sign in again.`, acts: <Button label={`Sign in again at ${SERVICE}`} to={`/settings/subtitles?${AGAIN}=1`}>Sign in again</Button> };
  if (n.kind === 'key') return { id: 'subtitles', icon: 'captions', title: `${SERVICE} doesn't accept the key`, text: `${waiting(n.titles)} for subtitles until movo has another one.`, acts: <Button label={`Change the key for ${SERVICE}`} to={`/settings/subtitles?${AGAIN}=1`}>Change the key</Button> };
  if (n.kind === 'folder') return { id: n.id, icon: 'folder', title: "movo can't save subtitles", text: `It may look in ${n.path}, but not write. ${many(n.titles, 'title')} ${n.titles === 1 ? 'has' : 'have'} some waiting.`, acts: <Opens label="See how to fix it" sheet={(close) => <Folder path={n.path!} onClose={close} />} /> };
  const name = n.title!.name;
  return { id: n.id, icon: 'captions', title: `${name}${n.episode ? `, episode ${n.episode}` : ''}: subtitles are out of step`, text: `${n.by?.name ?? 'Somebody'} says so, and movo couldn't fix it alone.`, acts: <Button label={`Look at the subtitles of ${name}`} to={`/title/${encodeURIComponent(n.title!.id)}?subtitles=${[n.language!.code, n.season, n.episode].filter((x) => x != null).join('.')}`}>Look</Button> };
}
