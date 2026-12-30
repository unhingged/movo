import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { DownloadView } from '../../api/types';
import { gb, Group, Note, Row, Sheet, Toggle, useToast } from '../../kit';
import { answered, at, parts, said, size, useDownloads, usePlaces, usePlacesChange } from './api';
import { PlaceSheet } from './PlaceSheet';
import { Small } from './pieces';

/** The folder a film downloads to has no room for the next one, or it isn't there. of: that download as it was when somebody pressed. */
export function SpaceSheet({ of: was, onClose }: { of: DownloadView; onClose: () => void }) {
  const p = usePlaces().data, all = useDownloads().data?.now, change = usePlacesChange(), toast = useToast(), [other, setOther] = useState(false);
  const now = all?.find((d) => d.id === was.id), d = now ?? was, stuck = !all || now?.stuck?.code === 'space', gone = p?.unfinished.fault?.code === 'gone', done = p?.finished, temp = p?.unfinished.path;
  const act = useMutation({ mutationFn: () => api('POST', `/downloads/${at(d.id)}/direct`), onSuccess: async () => { onClose(); toast(`${d.title.name} downloads to ${done?.path}`); await answered(); } });
  const inside = all?.filter((x) => x.id !== d.id && x.state === 'downloading' && x.way.length > 2 && x.way[0] === temp) ?? [], skip = (change.isPending ? change.variables.skipFull : null) ?? !!p?.skipFull;
  if (other) return <PlaceSheet what="unfinished" onClose={onClose} />;
  return (
    <Sheet title={gone ? `${d.title.name} can't download yet` : `No room to download ${d.title.name}`} onClose={onClose} main={stuck ? { label: 'Download it there', busy: act.isPending, disabled: !p || (done?.free != null && done.free < d.size), onClick: () => act.mutate() } : undefined}>
      {!stuck ? <Note tone="ready" title="It has room again">The download carries on.</Note> : p && (
        <>
          <p className="fi-gap">{gone ? `The disk of ${temp} isn't connected` : `It needs ${size(d.size)}, and ${temp} has ${gb(p.unfinished.free ?? 0)} left`}. movo can download it straight to {done?.path}{done?.free != null && `, which has ${gb(done.free)} free`}.</p>
          {act.error && <Note tone="fail" title={parts(said(act.error)!)[0]}>{parts(said(act.error)!)[1]}</Note>}
          <Group>
            <Row title="Always do this when it's full" sub="Then downloads never wait for room" trail={<Toggle on={skip} label="Always do this when it's full" onChange={(skipFull) => change.mutate({ skipFull })} />} />
            <Row icon="folder" title="Choose another folder" sub={`Instead of ${temp}`} onClick={() => setOther(true)} />
          </Group>
          {inside.length > 0 && <Group head={`In ${temp} now`} foot="Each one leaves as soon as it's complete.">{inside.map((x) => <Row key={x.id} img={<Small of={x.title} />} title={x.title.name} sub={`${Math.round(x.percent)}% of ${size(x.size)}`} />)}</Group>}
        </>
      )}
    </Sheet>
  );
}
