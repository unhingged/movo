import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, problem } from '../../api/client';
import type { FolderList, FolderPlace } from '../../api/types';
import { Button, Code, Empty, Field, gb, Group, Icon, many, Note, Row, Sheet, Waiting } from '../../kit';
import { useFolder } from './api';
import './catalogue.css';

interface FolderPickerProps {
  /** The folder to open first. The list of disks when left out. */
  start?: string;
  /** Every time another folder is open: that folder is the choice. Null for the list of disks, and for a disk: that is only the way to its folders. problem says in words why movo can't use it. */
  onChange: (folder: FolderList | null) => void;
  /** What stands under a folder that already has a purpose, such as "Complete downloads go here". */
  says?: (path: string) => string | undefined;
  /** Leaves out whether movo can read and write there and how much is free, and using a whole disk. What stops movo is still said. */
  bare?: boolean;
  /** What else there is to say or to choose about the open folder. Stands before the folders in it. */
  children?: ReactNode;
}

const FEW = 60;
/** Folders that say that the disk around them holds more than one thing. */
const SHELF = /^(my |old )?(movies|films|filmek|series|sorozatok|shows|tv|tv ?shows|tv ?series|downloads|unfinished|media)$/i;
const isDisk = (f: FolderList) => !f.path || !f.parent;
/** "media, Movies" */
const named = (f: FolderList) => f.path.split(/[\\/]/).filter(Boolean).join(', ') || f.name;
const about = (x: FolderPlace) => (x.isDisk ? [x.says, x.free != null && `${gb(x.free)} free`].filter(Boolean).join(', ') : x.says ? 'In use' : x.things === 0 ? 'Empty' : x.things ? `${x.things > 999 ? '999+ things' : many(x.things, 'thing')} in it` : undefined);

/** Walks through the folders of the server. Shows how much is free and whether movo may read and write there, and can make a new folder. */
export function FolderPicker({ start = '', onChange, says, bare, children }: FolderPickerProps) {
  const [path, setPath] = useState(start), [all, setAll] = useState(false), [name, setName] = useState<string | null>(null), [itself, setItself] = useState(false);
  const folder = useFolder(path), f = folder.data, client = useQueryClient(), head = useRef<HTMLDivElement>(null), naming = useRef<HTMLDivElement>(null);
  const make = useMutation({
    mutationFn: () => api<FolderList>('POST', '/folders', { in: f!.path, name }),
    onSuccess: (made) => { client.setQueryData(['folders', made.path], made); void client.invalidateQueries({ queryKey: ['folders', f!.path] }); go(made.path); },
  });
  const here = folder.isPlaceholderData ? undefined : f;
  useEffect(() => naming.current?.querySelector('input')?.focus(), [name === null]);
  useEffect(() => { if (here) onChange(isDisk(here) && !itself ? null : here); }, [here, itself]);

  function go(to: string) {
    setPath(to);
    setAll(false);
    setName(null);
    setItself(false);
    make.reset();
    // The pressed row is gone, so the keyboard starts at the new folder's name
    head.current?.focus();
  }

  if (!f && folder.error) return <Empty icon="folder" title="This folder can't be opened" action={<Button onClick={() => go('')}>Show all disks</Button>}>{problem(folder.error)}</Empty>;
  if (!f) return <Waiting />;
  const disk = isDisk(f), open = !disk || itself, list = all ? f.folders : f.folders.slice(0, FEW), rows = f.canRead && (list.length > 0 || (disk && f.canWrite));
  // Somebody can give a whole disk to movies, and in a container the folder with the movies can be one of its own
  const alone = disk && !open && !bare && !!f.path && !f.usedFor && !f.problem && !f.folders.some((x) => x.says || SHELF.test(x.name) || says?.(x.path));
  const hint = !f.inContainer || !disk ? undefined
    : !f.path ? (list.length ? 'These are the folders the container can see. A missing one has to be added to the compose file first.' : undefined)
    : f.things === 0 ? 'Empty? Check the path in the compose file. Docker makes a mistyped folder without a word.'
    : f.parent === null ? `This is your own folder from the compose file, the one you wrote in front of :${f.path}.` : undefined;
  return (
    <div className="ca-pick">
      <div className="ca-path" ref={head} tabIndex={-1}>
        {f.path && f.parent !== null && <Button round icon="back" label="Up one folder" onClick={() => go(f.parent!)} />}
        <b>{named(f)}</b>
      </div>
      {folder.error && <Note tone="fail" title="This folder can't be opened">{problem(folder.error)}</Note>}
      {open && <p className="ca-at"><Code>{f.path}</Code></p>}
      {open && !f.usedFor && !bare && (
        <ol className="ca-steps">
          <Line ok={f.canRead}>{f.canRead ? 'movo can read it' : "movo can't read it"}</Line>
          <Line ok={f.canWrite}>{f.canWrite ? 'movo can add files' : "movo can't add files"}</Line>
          {f.free != null && <Line ok>{gb(f.free)} free</Line>}
        </ol>
      )}
      {f.path && f.path !== '/' && !f.usedFor && f.problem && <Note tone="fail" title={!f.canRead ? 'movo may not look in here' : !f.canWrite ? 'movo may look but not write here' : "movo can't use this folder"} actions={<Button icon="refresh" busy={folder.isFetching} onClick={() => void folder.refetch()}>Check again</Button>}>{f.problem}</Note>}
      {children}
      {!f.path && !list.length && <Note tone="need" title="movo sees none of your folders yet">{f.inContainer ? 'Write your folder in the compose file, as /your/folder:/media, and start movo again. Then it is here.' : 'No disk answers right now. Check that it is connected.'}</Note>}
      {rows && <Group head={disk ? undefined : 'Folders in here'} foot={hint}>
        {list.map((x) => <Row key={x.path} icon={x.isDisk ? 'disk' : 'folder'} title={x.name} sub={says?.(x.path) ?? about(x)} onClick={() => go(x.path)} />)}
        {f.folders.length > list.length && <Row icon="more" title={`Show all ${f.folders.length}`} chevron={false} onClick={() => setAll(true)} />}
        {f.path && f.canWrite && name === null && <Row icon="plus" title="New folder" chevron={false} onClick={() => setName('')} />}
        {alone && <Row icon="check" title="Use this folder itself" sub="When only movies are in it, or only series" chevron={false} onClick={() => setItself(true)} />}
      </Group>}
      {!rows && hint && <p className="me-text">{hint}</p>}
      {name !== null && (
        // Enter makes the folder here. Without this it would press the main button of the sheet
        <div ref={naming} onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); if (name.trim() && !make.isPending) make.mutate(); } }}>
          <Field label="Name of the new folder" value={name} onChange={setName} error={problem(make.error, 'name') ?? problem(make.error)} end={<Button busy={make.isPending} disabled={!name.trim()} onClick={() => make.mutate()}>Make it</Button>} />
        </div>
      )}
    </div>
  );
}

export const Line = ({ ok, children }: { ok: boolean; children: ReactNode }) => (
  <li className={ok ? 'ok' : 'bad'}><span><Icon name={ok ? 'check' : 'close'} label={ok ? 'Yes' : 'No'} /></span><div><b>{children}</b></div></li>
);

/** The same in a sheet of its own, for a page that only needs a path. */
export function FolderSheet({ title, start, says, busy, onPick, onClose }: { title: string; start?: string; says?: FolderPickerProps['says']; busy?: boolean; onPick: (folder: FolderList) => void; onClose: () => void }) {
  const [folder, setFolder] = useState<FolderList | null>(null);
  return (
    <Sheet title={title} onClose={onClose} main={{ label: 'Use this folder', busy, disabled: !folder || !!folder.problem, onClick: () => folder && onPick(folder) }}>
      <FolderPicker start={start} says={says} onChange={setFolder} />
    </Sheet>
  );
}

export default FolderPicker;
