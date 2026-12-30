import { lazy, Suspense } from 'react';
import { runs, usePerson } from '../../api/me';
import type { TitleSubtitles } from '../../api/types';
import { Icon } from '../../kit';
import { useSubs, useTitleSubs } from './api';
import { useFollow } from './follow';
import { useOpened, useOpenWindow } from './window';
import { line, type Seen } from './words';
import './pieces';

// Every window in one piece: from one to the next nothing is loaded, so the first is still there when the second comes
const Windows = lazy(() => import('./Windows'));

/** What this person sees and may do. Null while there is nothing to say: the title isn't here. */
function useSeen(id: string): { t: TitleSubtitles; seen: Seen } | null {
  const me = usePerson(), view = useSubs().data, t = useTitleSubs(id).data;
  return view && t?.here && t.languages.length ? { t, seen: { view, kind: t.kind, admin: runs(me), viewer: me.role === 'viewer' } } : null;
}

/** The slot "title-line", right under "Ready to watch": whether this person can read along, in one line. Everything else about subtitles is behind it. */
export function TitleLine({ titleId }: { titleId: string }) {
  const x = useSeen(titleId), open = useOpenWindow();
  if (!x) return null;
  const l = line(x.t, x.seen);
  return <button type="button" className={`sb-line ${l.tone}`} data-k="sb-line" onClick={() => open(l.to)}><Icon name={l.icon} /><span className="body"><strong>{l.head}</strong>{l.sub && <small>{l.sub}</small>}</span><Icon name="next" /></button>;
}

/** The slot "title-windows": what the line, or an address such as ?subtitles=hu, has opened. */
export function TitleWindows({ titleId }: { titleId: string }) {
  const x = useSeen(titleId), { open: at, said } = useOpened(x?.t.kind === 'series'), go = useOpenWindow();
  useFollow(x?.t);
  return x && at ? <Suspense><Windows {...x} at={at} said={said} onClose={() => go(null)} /></Suspense> : null;
}
