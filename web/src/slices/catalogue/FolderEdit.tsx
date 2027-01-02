import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, problem } from '../../api/client';
import type { FolderList, LibraryFolderView, PlacesView, TitleKind } from '../../api/types';
import { Button, Field, gb, Group, many, Note, Row, Seg, Sheet, Tag, useAsk } from '../../kit';
import { useFolders, useQualities, useScan } from './api';
import { FolderPicker, FolderSheet, Line } from './FolderPicker';

/* The same tags and words as the Tags and folders page of the Downloads part */
const RULES: Record<string, [movies: string, series: string]> = {
  kids: ['Kids movies', 'Kids series'], animation: ['Animated movies', 'Animated series'], documentary: ['Documentaries', 'Documentary series'], '4k': ['4K movies', '4K series'], hdr: ['HDR movies', 'HDR series'], hungarian: ['Movies in Hungarian', 'Series in Hungarian'],
};
const LOOKS: [RegExp, string][] = [[/^(kids|children)/i, 'kids'], [/^anim/i, 'animation'], [/^doc/i, 'documentary'], [/^4k/i, '4k']];
const both = (kind: TitleKind) => (kind === 'movie' ? 'Movies' : 'Series');
const holds = (kind: TitleKind, tag: string | null) => (tag ? RULES[tag]?.[kind === 'movie' ? 0 : 1] ?? `${both(kind)} with the tag ${tag}` : both(kind));
const LITTLE = 50e9;

const Kind = ({ of, onChange }: { of: TitleKind; onChange: (kind: TitleKind) => void }) => (
  <div className="ca-gap ca-kind"><b>What goes in here</b><Seg label="What goes in here" items={[['movie', 'Movies'], ['series', 'Series']]} value={of} onChange={onChange} /></div>
);

/** Setup: movo reads the folders in the next step, so not one by one already here. */
function AddFolder({ setup, onClose }: { setup?: boolean; onClose: () => void }) {
  const [folder, setFolder] = useState<FolderList | null>(null), [kind, setKind] = useState<TitleKind>('movie'), [tag, setTag] = useState('');
  // The Downloads part answers, under the name it uses itself
  const done = useQuery({ queryKey: ['clients', 'places'], queryFn: () => api<PlacesView>('GET', '/files/places'), retry: false }).data?.finished.path;
  const add = useMutation({ mutationFn: () => api('POST', `/library/folders${setup ? '?read=false' : ''}`, { path: folder!.path, kind, tag: tag || null, qualityId: null }), onSuccess: onClose });
  const chosen = (f: FolderList | null) => {
    setFolder(f);
    add.reset();
    if (!f) return;
    setKind(/series|shows|tv|sorozat/i.test(f.name) ? 'series' : 'movie');
    setTag(LOOKS.find(([re]) => re.test(f.name))?.[1] ?? '');
  };
  const ready = !!folder && !folder.problem && !folder.usedFor, all = kind === 'series' ? 'series' : 'movies';
  const within = !!done && !!folder && (done === folder.path || done.startsWith(folder.path + (folder.path.includes('\\') ? '\\' : '/')));
  return (
    <Sheet title="Add a folder" onClose={onClose} main={{ label: 'Use this folder', disabled: !ready, busy: add.isPending, onClick: () => add.mutate() }}>
      <FolderPicker onChange={chosen} says={(p) => (p === done ? 'Where complete downloads wait' : undefined)}>
        {folder?.usedFor && <Note tone="run" title="movo already uses this folder">Pick another one.</Note>}
        {ready && (
          <>
            {within && <Note tone="need" title="Your downloads are in here too">{`Complete downloads wait in ${done}, and movo would take them for ${all}. Better choose the folder that only has your ${all} in it.`}</Note>}
            <Kind of={kind} onChange={setKind} />
            <Field label="Which ones" value={tag} onChange={setTag} options={[['', 'All of them'], ...Object.keys(RULES).map((k): [string, string] => [k, `Only ${holds(kind, k)}`])]} help="movo gives every download tags such as Kids or 4K, and files it by them." />
          </>
        )}
        {add.error && <Note tone="fail" title="movo can't use this folder">{problem(add.error, 'path') ?? problem(add.error)}</Note>}
      </FolderPicker>
    </Sheet>
  );
}

function EditFolder({ of: f, setup, onClose }: { of: LibraryFolderView; setup?: boolean; onClose: () => void }) {
  const ask = useAsk(), away = f.state === 'gone' || f.state === 'noRead', [moving, setMoving] = useState(false);
  const change = useMutation({ mutationFn: (kind: TitleKind) => api('PUT', `/library/folders/${f.id}${setup ? '?read=false' : ''}`, { path: f.path, kind, tag: f.tag, qualityId: null }) });
  const drop = useMutation({ mutationFn: () => api('DELETE', `/library/folders/${f.id}`), onSuccess: onClose });
  const gone = useMutation({ mutationFn: () => api('POST', `/library/folders/${f.id}/gone`), onSuccess: onClose });
  const move = useMutation({ mutationFn: (path: string) => api('PUT', `/library/folders/${f.id}`, { path, kind: f.kind, tag: f.tag, qualityId: null }), onSettled: () => setMoving(false) });
  const follow = async (to: string) => { if (await ask({ title: 'Are the same files in there?', text: `movo looks for them in ${to} from now on and keeps what it knows about them. It doesn't move any file.`, ok: 'Yes, use it' })) move.mutate(to); };
  const stop = async () => { if (await ask({ title: 'Stop using this folder?', text: 'movo forgets what is in it. No file is deleted.', ok: 'Stop using it', danger: true })) drop.mutate(); };
  const error = change.error ?? drop.error ?? gone.error ?? move.error;
  if (moving) return <FolderSheet title="Where is it now?" busy={move.isPending} onPick={(to) => void follow(to.path)} onClose={() => setMoving(false)} />;
  return (
    <Sheet title="Folder" onClose={onClose}>
      <Group>
        <Row icon="folder" title={f.path} sub={f.free != null && f.total != null && `${gb(f.free)} free of ${gb(f.total)}`} trail={!setup && <Button label={`Change the path of ${f.path}`} onClick={() => setMoving(true)}>Change</Button>} />
        {f.tag && <Row icon="tag" title={holds(f.kind, f.tag)} sub="Only these go here. The rest goes to your other folders" to={setup ? undefined : '/settings/tags'} />}
      </Group>
      {f.state === 'emptied' ? <Note tone="need" title={`${many(f.vanished, 'file')} vanished`} actions={<Button busy={gone.isPending} onClick={() => gone.mutate()}>They are really gone</Button>}>This often means that the disk isn't connected. movo keeps the titles until you say that they are gone.</Note>
        : away && f.says && <Note tone="fail" title={f.state === 'gone' ? "This folder isn't there" : 'movo may not look in here'} actions={<CheckAgain />}>{f.says}</Note>}
      <Kind of={change.isPending ? change.variables : f.kind} onChange={(kind) => change.mutate(kind)} />
      {!setup && <Level of={f} />}
      <ol className="ca-steps">
        <Line ok={!away}>movo can read it</Line>
        <Line ok={!away && f.state !== 'noWrite'}>movo can add files</Line>
        {f.free != null && <Line ok={f.free >= LITTLE}>{gb(f.free)} free{f.free < LITTLE && ', which is less than two good movies'}</Line>}
      </ol>
      {error && <Note tone="fail" title="That didn't work">{problem(error, 'path') ?? problem(error)}</Note>}
      <div className="acts ca-gap"><Button danger busy={drop.isPending} onClick={() => void stop()}>Stop using this folder</Button></div>
    </Sheet>
  );
}

/** A folder can take another quality than the rest. Not one whose rule depends on the file, such as 4K: there the quality comes first and the folder after it. */
function Level({ of: f }: { of: LibraryFolderView }) {
  const q = useQualities().data, change = useMutation({ mutationFn: (qualityId: string) => api('PUT', `/library/folders/${f.id}?read=false`, { path: f.path, kind: f.kind, tag: f.tag, qualityId }) });
  if (!f.mayHaveQuality) return <p className="soft ca-gap">What goes in here depends on the file, so this folder has no quality of its own.</p>;
  if (!q) return null;
  const k = f.kind === 'series' ? 'series' : 'movies', usual = q.all.find((x) => x.id === q[k]) ?? q.all[0]!, id = change.isPending ? change.variables : f.qualityId ?? '', now = q.all.find((x) => x.id === id);
  return (
    <Field label="Quality" value={now?.id ?? ''} onChange={(v) => change.mutate(v)} options={[['', `As for all ${k}: ${usual.name}`], ...q.all.map((x): [string, string] => [x.id, x.name])]} error={problem(change.error, 'qualityId') ?? problem(change.error)}
      help={`${(now ?? usual).movieText}. ${now ? `Only for new ${k} that go in here.` : 'Choose another one to have it only in this folder.'}`} />
  );
}

function CheckAgain() {
  const check = useMutation({ mutationFn: () => api('POST', '/library/scan') });
  return <Button icon="refresh" busy={check.isPending} onClick={() => check.mutate()}>Check again</Button>;
}

function state(f: LibraryFolderView) {
  if (f.state === 'gone') return <Tag tone="fail" icon="warn">Not there</Tag>;
  if (f.state === 'emptied') return <Tag tone="need" icon="warn">Files vanished</Tag>;
  if (f.state === 'noRead') return <Tag tone="fail" icon="warn">Can't read</Tag>;
  if (f.state === 'noWrite') return <Tag tone="fail" icon="warn">Can't write</Tag>;
  return f.free != null && f.free < LITTLE ? <Tag tone="need" icon="warn">Almost full</Tag> : null;
}

/** The slot library-folder: the sheet of one folder, or the one that adds a folder when there is no id. */
export default function OneFolder({ id, onClose }: { id: string | null; onClose: () => void }) {
  const all = useFolders().data, f = all?.find((x) => x.id === id), lost = !!id && !!all && !f;
  // Somebody took it away meanwhile
  useEffect(() => { if (lost) onClose(); }, [lost]);
  return !id ? <AddFolder onClose={onClose} /> : f ? <EditFolder of={f} onClose={onClose} /> : null;
}

/** The library's folders on one card, with adding, changing and removing them. */
export function FolderGroup({ setup }: { setup?: boolean }) {
  const qualities = useQualities().data?.all, own = (x: LibraryFolderView) => qualities?.find((q) => q.id === x.qualityId), folders = useFolders(), scan = useScan().data, [add, setAdd] = useState(false), [open, setOpen] = useState<string | null>(null), f = folders.data?.find((x) => x.id === open);
  return (
    <>
      {folders.error && <Note tone="fail" title="The folders didn't load">{problem(folders.error)}</Note>}
      <Group foot="Your files stay where they are. movo reads the folders and adds new files to them.">
        {folders.data?.map((x) => (
          <Row key={x.id} k={`f-${x.id}`} icon={x.kind === 'series' ? 'tv' : 'film'} title={x.path} sub={`${holds(x.kind, x.tag)}. ${[x.titles > 0 && many(x.titles, 'title'), x.free != null && `${gb(x.free)} free`].filter(Boolean).join(', ')}`} trail={state(x) ?? (own(x) && <Tag>{own(x)!.name}</Tag>)} onClick={() => setOpen(x.id)} />
        ))}
        <Row icon="plus" title="Add a folder" sub={folders.data?.length ? undefined : 'Where your movies or series are, or should go'} onClick={() => setAdd(true)} />
      </Group>
      {scan?.problem && scan.waiting > 0 && <Note tone="need" title={`${many(scan.waiting, 'file')} still ${scan.waiting === 1 ? 'has' : 'have'} no title`}>{scan.problem}</Note>}
      {add && <AddFolder setup={setup} onClose={() => setAdd(false)} />}
      {f && <EditFolder key={f.id} of={f} setup={setup} onClose={() => setOpen(null)} />}
    </>
  );
}
