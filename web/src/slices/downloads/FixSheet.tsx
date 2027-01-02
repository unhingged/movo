import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiProblem } from '../../api/client';
import type { FixChange, Settled, TitleRef } from '../../api/types';
import { Button, Code, gb, Load, Note, Poster, Row, Sheet } from '../../kit';
import { answered, at, kindOf, parts, previewFix, said, useSaid } from './api';
import { Goes, TagsAndFolder } from './pieces';
import { TitleSheet } from './TitleSheet';

const useFix = (id: string, change: Partial<FixChange>, on = true) => useQuery({ enabled: on, queryKey: ['library', 'fix', id, change], queryFn: () => previewFix(id, change), placeholderData: keepPreviousData, staleTime: 0, gcTime: 0, retry: false });

/** Puts something right that is in the library already: another title, other tags, another folder. id: what movo filed, or a title of the library. */
export function FixSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [change, setChange] = useState<Partial<FixChange>>({}), [first, setFirst] = useState<TitleRef>(), [picking, setPicking] = useState(false), [going, setGoing] = useState(false), q = useFix(id, change, !going), x = q.data, say = useSaid();
  if (x && !first) setFirst(x.title);
  const save = useMutation({
    mutationFn: () => api<Settled>('POST', `/downloads/${at(id)}/fix`, { titleId: null, tags: null, folderId: null, ...change }),
    // While it moves, there is nothing to ask about it
    onMutate: () => setGoing(true),
    onError: () => setGoing(false),
    onSuccess: async (s) => {
      const name = x!.title.name, folder = s.folder ?? x!.goes;
      onClose();
      say(s, x!.moves ? `${name} is in ${folder} now` : `Tags of ${name} saved`, `movo moves ${name} to ${folder}`);
      await answered();
    },
  });
  if (picking && first) return <TitleSheet held first={first} now={x!.title.id} onPick={(titleId) => { setChange(titleId === first.id ? {} : { titleId }); setPicking(false); }} onClose={onClose} />;
  if (q.error instanceof ApiProblem && q.error.status === 404) return <Sheet title={first?.name ?? 'Folder and tags'} onClose={onClose}><Note tone="run" title="This title is gone">It isn't in the library any more.</Note></Sheet>;
  const error = save.error ?? (x && q.error), [title, text] = error ? parts(said(error)!) : [];
  return (
    <Sheet title={x?.title.name ?? 'Folder and tags'} onClose={onClose} main={x?.changed ? { label: x.moves ? 'Move it' : 'Save', busy: save.isPending, disabled: q.isPlaceholderData || !!q.error, onClick: () => save.mutate() } : undefined}>
      {title && <Note tone="fail" title={title}>{text}</Note>}
      <Load of={q}>{(v) => (
        <>
          <div className="fi-what small"><Poster key={v.title.id} id={v.title.id} title={v.title.name} size="m" quiet /><div><p className="soft">{kindOf(v.title)}. {gb(v.size)}</p><p><Code>{v.path}</Code></p><Button icon="search" onClick={() => setPicking(true)}>Another title</Button></div></div>
          {v.busy ? <Note tone="run" title="movo is still working on this one">You can change it as soon as its files are in place.</Note> : <TagsAndFolder tags={v.tags} folders={v.folders} folderId={v.folderId} byTags={v.byTags} onTags={(tags) => setChange({ ...change, tags, folderId: null })} onFolder={(folderId) => setChange({ ...change, folderId })} />}
          {v.moves && <Goes to={v.goes}>{v.oneDisk ? 'Same disk, so it takes no time.' : 'It has to be copied, so it takes a few minutes.'}</Goes>}
          {v.changed && <p className="soft fi-gap">movo remembers this for {v.title.name}{v.title.kind === 'series' && ', so the next season goes there too'}.</p>}
        </>
      )}</Load>
    </Sheet>
  );
}

/** A row on the page of a title: where its files are, and its tags. */
export default function TitleFiles({ titleId, path }: { titleId: string; path: string }) {
  const [open, setOpen] = useState(false), x = useFix(titleId, {}).data;
  return (
    <>
      <Row icon="folder" title="Folder and tags" sub={<><span className="ti-path">{path}</span>{x?.says}</>} onClick={() => setOpen(true)} />
      {open && <FixSheet id={titleId} onClose={() => setOpen(false)} />}
    </>
  );
}
