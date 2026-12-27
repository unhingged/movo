import { useEffect, useRef, useState } from 'react';
import { api, queries } from '../../api/client';
import type { FolderList, PlacesView, PlaceView, Trial } from '../../api/types';
import { Button, Group, Load, Note, Row, Sheet, Toggle } from '../../kit';
import { FolderPicker } from '../catalogue/FolderPicker';
import { above, spot, useDownloads, usePlace, usePlaces, useTempOff } from './api';
import { Failed, Steps, useTest } from './pieces';

type What = 'unfinished' | 'finished';
const TITLE: Record<What, string> = { unfinished: 'Temporary folder', finished: 'Finished downloads' }, never = (p?: PlaceView) => !!p?.fault && !['small', 'blind'].includes(p.fault.code);

/** One folder on the way: choose it, test it with a small file, and only then it is saved. start: test the one that is set now, at once. turn: the temporary folder is about to be switched on. */
export function PlaceSheet({ what, start, turn, onClose }: { what: What; start?: boolean; turn?: boolean; onClose: () => void }) {
  const q = usePlaces();
  return q.data ? <Chosen what={what} places={q.data} start={start} turn={turn} onClose={onClose} /> : <Sheet title={TITLE[what]} onClose={onClose}><Load of={q}>{() => null}</Load></Sheet>;
}

function Chosen({ what, places: p, start, turn, onClose }: { what: What; places: PlacesView; start?: boolean; turn?: boolean; onClose: () => void }) {
  const temp = what === 'unfinished', best = p.suggested;
  const [use, setUse] = useState(!temp || p.temp || !!turn), [to, setTo] = useState((temp ? (p.temp && p.unfinished.path) || best : p.finished.path) ?? ''), [picking, setPicking] = useState(false), [found, setFound] = useState<FolderList | null>(null), [good, setGood] = useState(false);
  const t = useTest((path: string) => api<Trial>('POST', '/files/places/try', { what, path, theirs: null }), (x) => x, () => { setGood(true); void queries.invalidateQueries({ queryKey: ['clients'] }); });
  const here = usePlace(to, what), there = usePlace(found?.path ?? '', what), off = useTempOff(), run = useDownloads().data?.now.filter((d) => d.app === p.torrentApp && d.state === 'downloading').length ?? 0, now = temp ? (p.temp ? p.unfinished.path : p.finished.path) : p.finished.path, next = temp ? p.finished.path : p.movies.path ?? p.series.path;
  const test = () => void t.run(to, [`Put a small test file in ${to}`, ...(p.torrentApp ? ['See if qBittorrent finds it'] : []), ...(next ? [`${temp ? 'Move' : 'Link'} it to ${next}`] : []), ...(run && now !== to ? [run === 1 ? 'Move the running download too' : `Move the ${run} running downloads too`] : [])]);
  const fresh = (path: string) => { t.clear(); setGood(false); setTo(path); };
  // Pressed "Test" on the page: it starts by itself, once
  const begun = useRef(!start);
  useEffect(() => { if (begun.current || !here) return; begun.current = true; if (!never(here)) test(); }, [here]);

  if (picking) return (
    <Sheet title="Choose a folder" onClose={onClose} main={{ label: 'Use this folder', disabled: !found || there?.path !== found.path || never(there), onClick: () => { fresh(found!.path); setPicking(false); } }}>
      <FolderPicker bare start={here?.there ? above(to) : undefined} onChange={setFound} says={(path) => (temp && path === p.finished.path ? 'Finished downloads go here' : undefined)}>
        {found && there && (there.fault ? <Note tone="need" title={there.fault.title}>{there.fault.text}</Note> : !found.folders.length && <p className="soft fi-gap">{spot(there)}</p>)}
      </FolderPicker>
    </Sheet>
  );
  const fault = !t.busy && !good && !t.fail && here?.path === to && here.fault?.code !== 'blind' ? here.fault : null;
  const main = !use ? (p.temp ? { label: 'Save', busy: off.isPending, onClick: () => off.mutate(undefined, { onSuccess: onClose }) } : undefined)
    : good ? undefined : { label: t.busy ? 'Testing' : t.fail ? 'Test again' : 'Test and save', busy: t.busy, disabled: !to || never(here), onClick: test };
  return (
    <Sheet title={TITLE[what]} onClose={onClose} main={main}>
      {temp ? <Group><Row title="Use a temporary folder" sub="Downloads stay out of sight until they're whole" trail={<Toggle on={use} label="Use a temporary folder" onChange={(on) => { fresh(to); setUse(on); }} />} /></Group>
        : <p className="soft fi-gap">movo takes finished downloads from here. Keep it on the same disk as your library: then a file can be in both and take its space once.</p>}
      {!use ? <p className="soft fi-gap">qBittorrent then uses its own setting. Often that means unfinished files wait next to the finished ones.</p> : (
        <>
          {good && <Note tone="ready" title={temp ? 'New downloads start here' : 'Finished downloads go here'}>{p.torrentApp ? `movo and qBittorrent both reach ${to}.` : `movo reaches ${to}. When you connect a download app, movo checks that the app does too.`}</Note>}
          <Group foot={temp && !t.steps.length ? 'A fast disk is a good place: downloading writes in many small pieces. Only what is running takes room here.' : undefined}>
            <Row icon="folder" title={to || 'No folder yet'} sub={to ? spot(here) : 'Choose one'} trail={!t.busy && <Button onClick={() => { fresh(to); setPicking(true); }}>Change</Button>} />
          </Group>
          {fault && <Note tone="need" title={fault.title} actions={temp && best && to !== best && <Button onClick={() => fresh(best)}>Use {best}</Button>}>{fault.text}</Note>}
          <Steps of={t} />
          <Failed of={t} fix={fresh} />
        </>
      )}
    </Sheet>
  );
}
