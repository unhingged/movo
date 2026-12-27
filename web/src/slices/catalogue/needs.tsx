import { useMutation } from '@tanstack/react-query';
import { useState, useSyncExternalStore } from 'react';
import { api, problem } from '../../api/client';
import { runs, useMe } from '../../api/me';
import type { TitleCard, UnsureView } from '../../api/types';
import { Button, Code, Empty, many, Note, Poster, Row, Sheet, useToast } from '../../kit';
import type { Need } from '../../slice';
import { useCatalogue, useFolders, useUnsure } from './api';
import { MatchSheet } from './MatchSheet';
import { kindOf } from './pieces';

/* The last file that is matched takes this line away. While its sheet is open the line stays, or the sheet would go with it */
let open = false;
const heard = new Set<() => void>(), listen = (f: () => void) => { heard.add(f); return () => void heard.delete(f); };
const show = (on: boolean) => { open = on; heard.forEach((f) => f()); };

/** Without folders movo has nowhere to look, and some files need a person to say what they are. */
export function useLibraryNeeds(): Need[] {
  const on = runs(useMe().data?.person), folders = useFolders().data, key = useCatalogue().data?.state, files = useUnsure().data?.reduce((n, u) => n + u.files, 0) ?? 0, matching = useSyncExternalStore(listen, () => open);
  if (!on) return [];
  return [
    ...(key === 'missing' || key === 'refused' ? [{ id: 'no-key', order: 5, tone: 'need', icon: 'film', title: key === 'missing' ? 'No key for the movie database' : "The movie database doesn't accept the key", text: "movo can't find titles or posters without it.", acts: <Button to="/settings/tmdb">{key === 'missing' ? 'Add a key' : 'Put in a new one'}</Button> } satisfies Need] : []),
    ...(folders && !folders.length ? [{ id: 'no-folders', order: 10, tone: 'need', icon: 'folder', title: 'movo has no folders yet', text: 'It needs to know where your movies and series are.', acts: <Button to="/settings/folders">Add a folder</Button> } satisfies Need] : []),
    ...(files || matching ? [{ id: 'files', order: 130, icon: 'film', title: `${many(files, 'file')} movo isn't sure about`, text: 'Tell it which titles they are. No file is changed.', acts: <Match />, quiet: true } satisfies Need] : []),
  ];
}

function Match() {
  return <><Button onClick={() => show(true)}>Match</Button>{useSyncExternalStore(listen, () => open) && <MatchAll onClose={() => show(false)} />}</>;
}

function MatchAll({ onClose }: { onClose: () => void }) {
  const [other, setOther] = useState<UnsureView | null>(null), files = useUnsure().data ?? [];
  if (other) return <MatchSheet of={other} onClose={() => setOther(null)} />;
  return (
    <Sheet title="Which titles are these?" onClose={onClose}>
      {files.length ? files.map((u) => <OneOf key={u.id} of={u} onOther={() => setOther(u)} />) : <Empty icon="checkcircle" title="All matched">Every file in your folders belongs to a title.</Empty>}
    </Sheet>
  );
}

function OneOf({ of: u, onOther }: { of: UnsureView; onOther: () => void }) {
  const toast = useToast(), path = `/library/unsure/${u.id}` as const;
  const say = useMutation({ mutationFn: (t: TitleCard | null) => api('PUT', path, { titleId: t?.id ?? null }), onSuccess: (_, t) => toast(t ? `${t.name} is in the library` : 'Left alone') });
  return (
    <section className="group" data-k={`u-${u.id}`}>
      <h2 className="ca-file"><Code>{u.file}</Code>{u.files > 1 && ` and ${many(u.files - 1, 'more file')}`}</h2>
      {problem(say.error) && <Note tone="fail" title="That didn't work">{problem(say.error)}</Note>}
      <div className="rows">
        {u.guesses.map((g) => <Row key={g.id} img={<Poster id={g.id} title={g.name} size="s" quiet none={!g.hasPoster} />} title={g.name} sub={[kindOf(g.kind), g.year].filter(Boolean).join(', ')} trail="It's this one" chevron={false} label={`${u.file} is ${g.name}`} onClick={() => say.mutate(g)} />)}
        {!u.guesses.length && <Row icon="search" title="Search for the title" sub="movo found nothing with this name" onClick={onOther} />}
        <Row icon="close" title="None of these" sub={`movo leaves the ${u.files === 1 ? 'file' : 'files'} alone and stops asking`} chevron={false} onClick={() => say.mutate(null)} />
      </div>
    </section>
  );
}
