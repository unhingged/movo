import { useEffect, useRef, useState } from 'react';
import { api, queries } from '../../api/client';
import type { FolderList, PlacesView, PlaceView, Trial } from '../../api/types';
import { Button, Group, Load, Note, Row, Sheet } from '../../kit';
import { FolderPicker } from '../catalogue/FolderPicker';
import { above, spot, useDownloads, usePlace, usePlaces } from './api';
import { Failed, Steps, useTest } from './pieces';

type What = 'unfinished' | 'finished';
const title = (what: What, p?: PlacesView) => (what === 'unfinished' ? 'While it downloads' : p && !p.temp ? 'Where it downloads' : "When it's complete"), never = (p?: PlaceView) => !!p?.fault && !['small', 'blind'].includes(p.fault.code);

/** One folder on the way: choose it, test it with a small file, and only then it is saved. start: test the one that is set now, at once. Saving the one for while it downloads also switches that on. */
export function PlaceSheet({ what, start, onClose }: { what: What; start?: boolean; onClose: () => void }) {
  const q = usePlaces();
  return q.data ? <Chosen what={what} places={q.data} start={start} onClose={onClose} /> : <Sheet title={title(what)} onClose={onClose}><Load of={q}>{() => null}</Load></Sheet>;
}

function Chosen({ what, places: p, start, onClose }: { what: What; places: PlacesView; start?: boolean; onClose: () => void }) {
  const temp = what === 'unfinished', best = p.suggested;
  const [to, setTo] = useState((temp ? (p.temp && p.unfinished.path) || best : p.finished.path) ?? ''), [picking, setPicking] = useState(false), [found, setFound] = useState<FolderList | null>(null), [good, setGood] = useState(false);
  const t = useTest((path: string) => api<Trial>('POST', '/files/places/try', { what, path, theirs: null }), (x) => x, () => { setGood(true); void queries.invalidateQueries({ queryKey: ['clients'] }); });
  const here = usePlace(to, what), there = usePlace(found?.path ?? '', what), run = useDownloads().data?.now.filter((d) => d.app === p.torrentApp && d.state === 'downloading').length ?? 0, now = temp ? (p.temp ? p.unfinished.path : p.finished.path) : p.finished.path, next = temp ? p.finished.path : p.movies.path ?? p.series.path;
  const test = () => void t.run(to, [`Put a small test file in ${to}`, ...(p.torrentApp ? ['See if qBittorrent finds it'] : []), ...(next ? [temp ? `Move it to ${next}` : `Put it in ${next} too`] : []), ...(run && now !== to ? [run === 1 ? 'Move the running download too' : `Move the ${run} running downloads too`] : [])]);
  const fresh = (path: string) => { t.clear(); setGood(false); setTo(path); };
  // Pressed "Test" on the page: it starts by itself, once
  const begun = useRef(!start);
  useEffect(() => { if (begun.current || !here) return; begun.current = true; if (!never(here)) test(); }, [here]);

  if (picking) return (
    <Sheet title="Choose a folder" onClose={onClose} main={{ label: 'Use this folder', disabled: !found || there?.path !== found.path || never(there), onClick: () => { fresh(found!.path); setPicking(false); } }}>
      <FolderPicker bare start={here?.there ? above(to) : undefined} onChange={setFound} says={(path) => (temp && path === p.finished.path ? 'Complete downloads go here' : undefined)}>
        {found && there && (there.fault ? <Note tone="need" title={there.fault.title}>{there.fault.text}</Note> : !found.folders.length && <p className="soft fi-gap">{spot(there)}</p>)}
      </FolderPicker>
    </Sheet>
  );
  const fault = !t.busy && !good && !t.fail && here?.path === to && here.fault?.code !== 'blind' ? here.fault : null;
  const main = good ? undefined : { label: t.busy ? 'Testing' : t.fail ? 'Test again' : 'Test and save', busy: t.busy, disabled: !to || never(here), onClick: test };
  return (
    <Sheet title={title(what, p)} onClose={onClose} main={main}>
      <p className="soft fi-gap">{temp ? "A film waits here until it's complete. A fast disk (SSD) is best. It only needs room for what is downloading right now." : 'movo takes complete films from here. Keep it on the same disk as your library, then a film is in both places but stored only once.'}</p>
      {good && <Note tone="ready" title={temp ? 'New downloads start here' : 'Complete downloads go here'}>{p.torrentApp ? `movo and qBittorrent both reach ${to}.` : `movo reaches ${to}. When you connect a download app, movo checks that the app does too.`}</Note>}
      <Group>
        <Row icon="folder" title={to || 'No folder yet'} sub={to ? spot(here) : 'Choose one'} trail={!t.busy && <Button onClick={() => { fresh(to); setPicking(true); }}>Change</Button>} />
      </Group>
      {fault && <Note tone="need" title={fault.title} actions={temp && best && to !== best && <Button onClick={() => fresh(best)}>Use {best}</Button>}>{fault.text}</Note>}
      <Steps of={t} />
      <Failed of={t} fix={fresh} />
    </Sheet>
  );
}
