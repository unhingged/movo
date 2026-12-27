import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, queries } from '../../api/client';
import type { PlacesView, Trial } from '../../api/types';
import { Button, Group, Load, Note, Page, Row, Tag, Toggle, useToast } from '../../kit';
import { parts, spot, usePlaces, usePlacesChange, useTempOff } from './api';
import { PlaceSheet } from './PlaceSheet';
import { After, WayPicture } from './Way';

export default function Places() {
  const q = usePlaces(), [test, setTest] = useState(false);
  return (
    <Page title="Where downloads go" tools={(q.data?.torrentApp || q.data && !q.data.usenet) && <Button icon="refresh" label="Test with a small file" onClick={() => setTest(true)}>Test</Button>}>
      <Load of={q}>{(p) => <Folders of={p} />}</Load>
      {test && <PlaceSheet what={q.data!.temp ? 'unfinished' : 'finished'} start onClose={() => setTest(false)} />}
    </Page>
  );
}

function Folders({ of: p }: { of: PlacesView }) {
  const change = usePlacesChange(), off = useTempOff(), [open, setOpen] = useState<'change' | 'on'>(), skip = (change.isPending ? change.variables.skipFull : null) ?? p.skipFull;
  return (
    <>
      <WayPicture of={p} />
      {(p.torrentApp || !p.usenet) && (
        <Group head="While it downloads" foot={p.tempWorks ? undefined : 'This qBittorrent is too old for a temporary folder of its own. It needs version 4.4 or later.'}>
          <Row className="fi-two" title="Use a temporary folder" sub={p.temp ? `${p.unfinished.path}. ${spot(p.unfinished)}` : 'Off. The download app decides where unfinished files wait'}
            trail={<>{p.temp && <Button label="Change the temporary folder" onClick={() => setOpen('change')}>Change</Button>}<Toggle on={p.temp} disabled={!p.tempWorks} onChange={(on) => (on ? setOpen('on') : off.mutate())} label="Use a temporary folder" /></>} />
          {p.temp && <Row title="Skip it when it's full" sub={`Then a download goes straight to ${p.finished.path}. Off: movo asks`} trail={<Toggle on={skip} onChange={(skipFull) => change.mutate({ skipFull })} label="Skip it when it's full" />} />}
        </Group>
      )}
      {(p.torrentApp || !p.usenet) && <section className="group"><h2>When it's finished</h2><After of={p} /></section>}
      {p.usenet?.path && <Usenet of={p} />}
      {open && <PlaceSheet what="unfinished" turn={open === 'on'} onClose={() => setOpen(undefined)} />}
    </>
  );
}

/** SABnzbd can only change its temporary folder while nothing is downloading, so movo may have to wait for that. */
function Usenet({ of: p }: { of: PlacesView }) {
  const toast = useToast(), now = p.usenet!, want = p.usenetSuggested, soon = p.usenetSoon;
  const put = async (path: string) => {
    const t = await api<Trial>('POST', '/files/places/usenet', { what: 'usenet', path, theirs: null });
    if (t.problem) throw new Error(t.problem.message);
    return (await queries.fetchQuery({ queryKey: ['clients', 'places'], queryFn: () => api<PlacesView>('GET', '/files/places'), staleTime: 0 })).usenetSoon;
  };
  const use = useMutation({ mutationFn: put, onSuccess: (waits, path) => { if (!waits) toast(`SABnzbd uses ${path}`, () => void put(now.path!).catch((e: Error) => toast(e.message))); } });
  const [title, text] = use.error ? parts(use.error.message) : [];
  return (
    <>
      <Group head="SABnzbd's temporary folder" foot="SABnzbd has one for everything it downloads and can only change it while nothing is downloading, so movo asks first. It needs a folder of its own, because it treats all files in there as its own.">
        <Row icon="download" title={now.path} sub={soon ? `Changes to ${soon} when its queue is empty` : spot(now)} trail={soon ? <Tag tone="run" icon="clock">Waiting</Tag> : want && want !== now.path && <Button busy={use.isPending} onClick={() => use.mutate(want)}>Use {want}</Button>} />
      </Group>
      {title && <Note tone="fail" title={title}>{text}</Note>}
    </>
  );
}
