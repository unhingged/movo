import { useMutation, useQueries } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, problem, queries } from '../../api/client';
import type { RequestPage, RoomPick } from '../../api/types';
import { Button, gb, Group, Icon, list, Load, many, Note, Sheet, useAsk, useToast } from '../../kit';
import { answered, at, parts, said, freshRequests, useNoRoom } from './api';
import { Small } from './pieces';
import { drop, freedLine, others, roomLine, since, someOf, useDiskName, useRoomPages } from './room';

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
  const q = useRoomPages(), [picked, setPicked] = useState<string[]>([]), wait = useNoRoom(), ask = useAsk(), toast = useToast(), rows = useRef<HTMLDivElement>(null);
  // Something that comes or goes meanwhile moves the others, and one could be on two pages
  const pages = q.data?.pages, first = pages?.[0], disk = useDiskName(first?.path), titles = [...new Map(pages?.flatMap((p) => p.titles).map((t) => [t.title.id, t])).values()], on = titles.filter((t) => picked.includes(t.title.id)), more = on.reduce((n, t) => n + t.frees, 0);
  // How much they need is on the page of each request
  const need = useQueries({ queries: wait.map((r) => ({ queryKey: ['requests', 'one', r.id], queryFn: () => api<RequestPage>('GET', `/requests/${at(r.id)}`) })), combine: (all) => all.reduce((n, x) => n + (x.data?.request.release?.size ?? 0), 0) });
  const go = useMutation({
    mutationFn: () => drop(on.map((t): RoomPick => ({ titleId: t.title.id, seen: t.seen }))),
    // Who waited when it was pressed. The list can be a new one before the answer is here
    onMutate: () => wait.map((r) => r.id),
    onSuccess: async (d, _, waited) => {
      setPicked([]);
      await Promise.all([answered(), queries.invalidateQueries({ queryKey: ['health'] })]);
      if (d.kept.length || d.broke) return;
      const on = await going(waited);
      onClose();
      toast(`${freedLine(d.freed, d.gone.length)}${on ? `. ${many(on, 'download')} carried on.` : ''}`);
    },
    onError: () => void q.refetch(),
  });
  const sure = async () => { if (await ask({ title: `Delete ${many(on.length, 'title')}?`, text: `${list(someOf(on.map((t) => t.title.name)))} will be deleted from the disk. This can't be undone.`, ok: 'Delete', danger: true })) go.mutate(); };
  // The button lets go of the keyboard while it waits. It goes on at the first new one, or where it can be tried again
  const from = useRef(-1), next = () => { from.current = titles.length; void q.fetchNextPage(); };
  useEffect(() => {
    if (q.isFetchingNextPage || from.current < 0) return;
    const to = rows.current?.querySelectorAll<HTMLElement>('.row')[from.current] ?? rows.current?.querySelector<HTMLElement>('.note button');
    from.current = -1;
    if (document.activeElement?.matches('body, .sheet')) to?.focus({ preventScroll: true });
  }, [q.isFetchingNextPage]);
  const kept = go.data?.kept ?? [], gone = go.data?.gone ?? [], broke = go.data?.broke, foot = `${first && others(titles.length, first.total) ? 'A newer movo on your server shows the others too. ' : ''}Adding a second disk is the other way: Settings, Folders.`, [title, text] = go.error ? parts(said(go.error)!) : [];
  return (
    <Sheet title="Make room" onClose={onClose} main={{ label: on.length ? `Delete ${many(on.length, 'title')}` : 'Delete', danger: true, busy: go.isPending, disabled: !on.length, onClick: () => void sure() }}>
      <p className="soft ad-lead">Choose what can go.{need > 0 && ` ${list(wait.map((r) => r.titleName))} ${wait.length === 1 ? 'needs' : 'need'} ${gb(need)}.`}</p>
      {title && <Note tone="fail" title={title}>{text}</Note>}
      {(kept.length > 0 || broke) && <Note tone="need" title={gone.length ? `${freedLine(go.data!.freed, gone.length)}, but not everything is gone` : 'Nothing was deleted'}>{gone.length > 0 && `${list(gone)} ${gone.length === 1 ? 'is' : 'are'} gone. `}{[...kept.map((k) => `${k.title}: ${k.why}`), broke].filter(Boolean).join(' ')}</Note>}
      <Load of={q}>{() => (
        <div ref={rows}>
          {first?.free != null && <p className="ad-sum num" aria-live="polite"><b>{gb(first.free + more)} free</b>{more > 0 ? `, ${gb(more)} more than now` : ' now'}</p>}
          <p className="soft ps-of num" aria-live="polite">{roomLine(titles.length, first?.total, disk)}</p>
          {titles.length ? <Group foot={foot}>
            {titles.map((t) => (
              <button key={t.title.id} type="button" className="row ad-radio" role="checkbox" aria-checked={picked.includes(t.title.id)} disabled={!!t.why || go.isPending} data-k={t.title.id} onClick={() => setPicked(picked.includes(t.title.id) ? picked.filter((x) => x !== t.title.id) : [...picked, t.title.id])}>
                <Small of={t.title} /><span className="body"><b>{t.title.name}</b><small>{[gb(t.size), t.quality, t.addedAt && `added ${since(t.addedAt)}`].filter(Boolean).join(', ')}{t.why && `. ${t.why}`}</small></span><Icon name="check" />
              </button>
            ))}
          </Group> : <p className="soft">{foot}</p>}
          {q.isFetchNextPageError ? <Note tone="need" title="The next ones didn't load" actions={<Button busy={q.isFetchingNextPage} onClick={next}>Try again</Button>}>{problem(q.error)}</Note>
            : q.hasNextPage && <div className="ps-next"><Button busy={q.isFetchingNextPage} onClick={next}>Show more</Button></div>}
        </div>
      )}</Load>
    </Sheet>
  );
}
