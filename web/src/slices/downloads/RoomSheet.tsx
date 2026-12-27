import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, queries } from '../../api/client';
import type { RequestPage, RoomDone, RoomPick, RoomView } from '../../api/types';
import { ago, gb, Group, Icon, list, Load, many, Note, Sheet, useAsk, useToast } from '../../kit';
import { answered, at, parts, said, freshRequests, useNoRoom } from './api';
import { Small } from './pieces';

/** How many of these don't wait for room any more. movo looks at them right after the room is there, and on a slow server that takes a moment. */
async function going(waited: string[]) {
  for (const end = Date.now() + 3000; ;) {
    const still = (await freshRequests())?.moving.lines.filter((r) => r.stuck?.code === 'space').map((r) => r.id), on = still ? waited.filter((id) => !still.includes(id)).length : 0;
    if (on === waited.length || Date.now() >= end) return on;
    await new Promise((r) => setTimeout(r, 300));
  }
}

/** Deletes titles for good, so that a request that waits for room can go on. The largest first. */
export default function RoomSheet({ onClose }: { onClose: () => void }) {
  const q = useQuery({ queryKey: ['library', 'room'], queryFn: () => api<RoomView>('GET', '/files/room'), staleTime: 0, gcTime: 0 }), [picked, setPicked] = useState<string[]>([]), wait = useNoRoom(), ask = useAsk(), toast = useToast();
  const titles = q.data?.titles ?? [], on = titles.filter((t) => picked.includes(t.title.id)), more = on.reduce((n, t) => n + t.frees, 0);
  // How much they need is on the page of each request
  const need = useQueries({ queries: wait.map((r) => ({ queryKey: ['requests', 'one', r.id], queryFn: () => api<RequestPage>('GET', `/requests/${at(r.id)}`) })), combine: (all) => all.reduce((n, x) => n + (x.data?.request.release?.size ?? 0), 0) });
  const go = useMutation({
    mutationFn: () => api<RoomDone>('POST', '/files/room', { titles: on.map((t): RoomPick => ({ titleId: t.title.id, seen: t.seen })) }),
    // Who waited when it was pressed. The list can be a new one before the answer is here
    onMutate: () => wait.map((r) => r.id),
    onSuccess: async (d, _, waited) => {
      setPicked([]);
      await Promise.all([answered(), queries.invalidateQueries({ queryKey: ['health'] })]);
      if (d.kept.length) return;
      const on = await going(waited);
      onClose();
      toast(`${gb(d.freed)} freed${on ? `. ${many(on, 'download')} carried on.` : ''}`);
    },
    onError: () => void q.refetch(),
  });
  const drop = async () => { if (await ask({ title: `Delete ${many(on.length, 'title')}?`, text: `${list(on.map((t) => t.title.name))} will be deleted from the disk. This can't be undone.`, ok: 'Delete', danger: true })) go.mutate(); };
  const kept = go.data?.kept ?? [], [title, text] = go.error ? parts(said(go.error)!) : [];
  return (
    <Sheet title="Make room" onClose={onClose} main={{ label: on.length ? `Delete ${many(on.length, 'title')}` : 'Delete', danger: true, busy: go.isPending, disabled: !on.length, onClick: () => void drop() }}>
      <p className="soft ad-lead">Choose what can go. The largest titles come first.{need > 0 && ` ${list(wait.map((r) => r.titleName))} ${wait.length === 1 ? 'needs' : 'need'} ${gb(need)}.`}</p>
      {title && <Note tone="fail" title={title}>{text}</Note>}
      {kept.length > 0 && <Note tone="need" title={go.data!.gone.length ? `${gb(go.data!.freed)} freed, but not everything is gone` : 'Nothing was deleted'}>{go.data!.gone.length > 0 && `${list(go.data!.gone)} ${go.data!.gone.length === 1 ? 'is' : 'are'} gone. `}{kept.map((k) => `${k.title}: ${k.why}`).join(' ')}</Note>}
      <Load of={q}>{(r) => (
        <>
          {r.free != null && <p className="ad-sum num" aria-live="polite"><b>{gb(r.free + more)} free</b>{more > 0 ? `, ${gb(more)} more than now` : ' now'}</p>}
          <Group foot="Adding a second disk is the other way: Settings, Folders.">
            {r.titles.map((t) => (
              <button key={t.title.id} type="button" className="row ad-radio" role="checkbox" aria-checked={picked.includes(t.title.id)} disabled={!!t.why || go.isPending} data-k={t.title.id} onClick={() => setPicked(picked.includes(t.title.id) ? picked.filter((x) => x !== t.title.id) : [...picked, t.title.id])}>
                <Small of={t.title} /><span className="body"><b>{t.title.name}</b><small>{[gb(t.size), t.quality, t.addedAt && `added ${ago(t.addedAt).toLowerCase()}`].filter(Boolean).join(', ')}{t.why && `. ${t.why}`}</small></span><Icon name="check" />
              </button>
            ))}
          </Group>
        </>
      )}</Load>
    </Sheet>
  );
}
