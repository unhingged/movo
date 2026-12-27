import type { CSSProperties, ReactNode } from 'react';
import { useState } from 'react';
import type { AfterDownload, PlacesView, PlaceView } from '../../api/types';
import { Button, Code, gb, Go, Icon, many, Note, Sheet, type IconName } from '../../kit';
import { faults, usePlaces, usePlacesChange } from './api';
import { Choices } from './pieces';
import { PlaceSheet } from './PlaceSheet';

/** The three places a download goes through, and what happens between them. Each can be pressed. usenet: only SABnzbd's way. setup: the page about tags isn't there yet. */
export function WayPicture({ of: p, usenet: only, setup }: { of: PlacesView; usenet?: boolean; setup?: boolean }) {
  const [open, setOpen] = useState<'unfinished' | 'finished' | 'after'>(), close = () => setOpen(undefined);
  const usenet = only || (!p.torrentApp && !!p.usenet), temp = usenet ? p.usenet : p.unfinished, done = p.finished, who = usenet ? 'SABnzbd' : p.torrentApp ?? 'The download app', lib = p.movies.path ? p.movies : p.series;
  const how = usenet || p.after === 'move' ? 'Moved' : p.linked && p.after !== 'copy' ? 'Linked' : 'Copied', may = !usenet;
  return (
    <>
      <div className="fi-box">
        <ol className="fi-way" aria-label="The way of a download">
          <Stop k="temp" icon="clock" title="Unfinished" of={temp} odd={!usenet} say={temp?.path ? 'Only while it downloads' : `No folder of its own. ${who} decides where they wait`} onClick={may ? () => setOpen('unfinished') : undefined} />
          <Hop k="h1" title={temp?.path && !usenet && !p.oneDisk ? 'Copied over' : 'Moved'} say={`${who} does it when it's complete`} />
          <Stop k="done" icon="folder" title="Finished" of={done} odd={!usenet} say={usenet ? 'For a moment, until movo files it' : how === 'Moved' ? 'Until movo files it' : `${who} keeps sharing it from here`} onClick={may ? () => setOpen('finished') : undefined} />
          <Hop k="h2" title={how} say={how === 'Linked' ? 'No extra space' : how === 'Copied' ? 'Takes the space twice' : usenet ? 'Nothing to share' : 'Sharing stops'} onClick={may ? () => setOpen('after') : undefined} />
          <Stop k="lib" icon="library" title="Library" of={lib} say={`${p.movies.path && p.series.path ? `Series in ${p.series.path}` : 'Your movies and series'}${p.byTag ? `, and ${many(p.byTag, 'folder')} by tag` : ''}`} to={setup ? undefined : '/settings/tags'} />
        </ol>
      </div>
      {!usenet && faults(p).map(([what, f]) => <Note key={what} tone="need" title={f.title} actions={<Button onClick={() => setOpen(what)}>Choose another folder</Button>}>{f.text}</Note>)}
      {open === 'after' ? <AfterSheet onClose={close} /> : open && <PlaceSheet what={open} onClose={close} />}
    </>
  );
}

function Stop({ k, icon, title, of: p, odd, say, onClick, to }: { k: string; icon: IconName; title: string; of: PlaceView | null; odd?: boolean; say: string; onClick?: () => void; to?: string }) {
  const bad = odd && !!p?.fault, gone = p?.fault?.code === 'gone', cls = `fi-stop ${bad ? 'need' : ''}`;
  const inner = (
    <>
      <span className="fi-top"><Icon name={icon} /><b>{title}</b>{bad ? <Icon name="warn" label="Needs a look" /> : (onClick || to) && <Icon name="next" />}</span>
      {p?.path && <Code>{p.path}</Code>}
      <small>{say}</small>
      {p?.path && (gone || p.free !== null) && <span className="fi-disk"><i className="fi-meter" style={{ '--p': `${gone || !p.total ? 0 : Math.round(100 * (1 - p.free! / p.total))}%` } as CSSProperties} /><small>{gone ? `${p.disk ?? 'The disk'} isn't connected` : `${gb(p.free!)} free${p.disk ? ` on ${p.disk}` : ''}${p.diskKind ? `, ${p.diskKind}` : ''}`}</small></span>}
    </>
  );
  return <li data-k={k}>{to ? <Go to={to} className={cls}>{inner}</Go> : onClick ? <button type="button" className={cls} onClick={onClick}>{inner}</button> : <div className={cls}>{inner}</div>}</li>;
}

const Hop = ({ k, title, say, onClick }: { k: string; title: string; say: string; onClick?: () => void }) => (
  <li className="fi-hop" data-k={k}><i aria-hidden="true" />{onClick ? <button type="button" aria-label={`${title}. ${say}. Change`} onClick={onClick}>{title}<Icon name="updown" /></button> : <b>{title}</b>}<small>{say}</small></li>
);

/** Link, copy or move, and what each means here. */
export function After({ of: p }: { of: PlacesView }) {
  const change = usePlacesChange(), one = p.linked, choices: [AfterDownload, ReactNode, ReactNode][] = [
    ['auto', 'movo chooses', `Links on one disk, copies across disks. ${one ? 'Yours are on one disk, so it links' : 'Yours are on two disks, so it copies'}`],
    ['link', 'Link', `A second name for the same file. It takes no extra space and sharing goes on.${one ? '' : " Yours are on two disks, where that isn't possible, so movo copies"}`],
    ['copy', 'Copy', 'A second file. It takes the space twice until sharing ends.'],
    ['move', 'Move', 'The file itself. It takes no extra space, but sharing stops, and some sites ask you to share for a while.'],
  ];
  return (
    <>
      <Choices label="When a download is finished" value={(change.isPending && change.variables.after) || p.after} onChange={(after) => change.mutate({ after })} items={choices} />
      <p className="fi-foot">Sharing means others can download it from you, as torrents work. Usenet has nothing to share, so the file is moved.</p>
    </>
  );
}

function AfterSheet({ onClose }: { onClose: () => void }) {
  const p = usePlaces().data;
  return <Sheet title="When a download is finished" onClose={onClose}>{p && <After of={p} />}</Sheet>;
}

/** In the setup guide, under the folders. */
export default function SetupPlaces() {
  const p = usePlaces().data;
  return p ? <WayPicture of={p} setup /> : null;
}
