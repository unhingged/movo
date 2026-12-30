import { Fragment, useState, type CSSProperties, type ReactNode } from 'react';
import type { AfterDownload, AppView, PlacesView, PlaceView } from '../../api/types';
import { Button, Code, gb, Icon, many, Note, Tag, type IconName } from '../../kit';
import { faults, useApps, useDownloads, usePlaces, usePlacesChange } from './api';
import { Choices, Small } from './pieces';
import { PlaceSheet } from './PlaceSheet';

type Step = { k: string; mark: ReactNode; title: string; say: string; of: (PlaceView | null)[]; odd?: boolean; hop?: string; more?: ReactNode };

/** What happens to a film, in two or three steps. The same film stands in the last two when it is one file in both. usenet: only SABnzbd's way. Without an app it is an example without folders. */
export function WayPicture({ of: p, apps, usenet: only }: { of: PlacesView; apps: AppView[]; usenet?: boolean }) {
  const none = !apps.length, usenet = only || (!none && apps.every((a) => a.kind === 'sabnzbd')), who = usenet ? 'SABnzbd' : 'qBittorrent', lately = useDownloads(!none), film = none ? undefined : lately.data?.filed[0]?.title;
  const temp = usenet ? p.usenet : p.unfinished, first = !!temp?.path && !none, how = usenet || p.after === 'move' ? 'move' : p.linked && p.after !== 'copy' ? 'link' : 'copy', stays = how !== 'move', odd = !usenet && !none;
  const stands = (go: number, wait: number) => <span className={`fi-film ${go ? 'go' : ''}`} style={go ? { '--go': go, '--wait': `${wait}s` } as CSSProperties : undefined} aria-hidden="true">{film ? <Small of={film} /> : !none && lately.isPending ? null : <i><Icon name="film" /></i>}</span>;
  const left = (icon: IconName) => <span className="fi-film left" aria-hidden="true"><i><Icon name={icon} /></i></span>;
  const steps: Step[] = [
    ...(first ? [{ k: 'temp', mark: left('clock'), title: 'While it downloads', say: 'Only half there, so it waits out of sight.', of: [temp], odd: odd && !!temp?.fault, hop: '' }] : []),
    { k: 'done', mark: stays ? stands(first ? 1 : 0, 0.5) : left('folder'), title: first ? "When it's complete" : 'Where it downloads', of: [p.finished], odd: odd && !!p.finished.fault,
      say: stays ? `${none ? 'It stays here and is shared' : `${who} keeps it here and shares it`}, so others can get it too.` : first ? 'Only for a moment, until movo moves it.' : "When it's complete, movo moves it.",
      hop: how === 'link' ? 'Same film, stored once' : how === 'copy' ? 'A second copy, twice the space' : usenet ? 'Moved over' : 'Moved, so sharing stops' },
    { k: 'lib', mark: stands(stays || !first ? 1 : 2, stays && first ? 1.25 : 0.5), title: 'In your library', say: 'With a proper name, ready to watch.', of: [p.movies, p.series], more: !none && p.byTag > 0 && <small>{`And ${many(p.byTag, 'folder')} by tag`}</small> },
  ];
  return (
    <div className="fi-box">
      <ol className={`fi-way ${none ? 'eg' : ''}`} style={{ '--n': steps.length } as CSSProperties} aria-label="What happens to a film">
        {steps.map((s) => (
          <li key={s.k} data-k={s.k}>
            {s.mark}
            <div className={`fi-step ${s.odd ? 'need' : ''}`}><b>{s.title}{s.odd && <Icon name="warn" label="Needs a look" />}</b><p>{s.say}</p>{!none && <Folders of={s.of} />}{s.more}</div>
            {s.hop !== undefined && <span className={`fi-hop ${s.hop && how === 'link' ? 'one' : ''}`}><i aria-hidden="true" />{s.hop && <em>{s.hop}</em>}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Each folder, and what is free where the disk changes. */
function Folders({ of }: { of: (PlaceView | null)[] }) {
  const all = of.filter((p) => !!p?.path) as PlaceView[], free = (p: PlaceView) => (p.fault?.code === 'gone' ? `${p.disk ?? 'The disk'} isn't connected` : p.free === null ? '' : `${gb(p.free)} free${p.disk ? ` on ${p.disk}` : ''}`);
  return all.map((p, i) => <Fragment key={p.path}><Code>{p.path}</Code>{free(p) && (!all[i + 1] || free(all[i + 1]!) !== free(p)) && <small>{free(p)}</small>}</Fragment>);
}

/** What is wrong with the folders on the way, each with the button that puts it right. */
export function Faults({ of: p }: { of: PlacesView }) {
  const [open, setOpen] = useState<'unfinished' | 'finished'>();
  return (
    <>
      {faults(p).map(([what, f]) => <Note key={what} tone="need" title={f.title} actions={<Button onClick={() => setOpen(what)}>Choose another folder</Button>}>{f.text}</Note>)}
      {open && <PlaceSheet what={open} onClose={() => setOpen(undefined)} />}
    </>
  );
}

/** How a complete film gets into the library, by what one gets from it. */
export function After({ of: p, usenet }: { of: PlacesView; usenet: boolean }) {
  const change = usePlacesChange(), one = p.linked, choices: [AfterDownload, ReactNode, ReactNode][] = [
    ['auto', <>movo decides <Tag>Recommended</Tag></>, `Keeps sharing, and takes no extra space if it can. ${one ? 'Your folders are on one disk, so it can.' : 'Your folders are on two disks, so it makes a second copy.'}`],
    ['link', 'Keep sharing, no extra space', `It's in both folders but stored once, like a photo in two albums. ${one ? 'Also called a hard link.' : "Between two disks that isn't possible, so movo makes a second copy."}`],
    ['copy', 'Keep sharing, with a second copy', 'Takes the space twice until sharing ends.'],
    ['move', 'Stop sharing and move it', 'Takes no extra space. If a site asks you to share for a while, movo keeps sharing that one.'],
  ];
  return (
    <section className="group">
      <h2>How it gets into your library</h2>
      <Choices label="How it gets into your library" value={(change.isPending && change.variables.after) || p.after} onChange={(after) => change.mutate({ after })} items={choices} />
      <p className="fi-foot">With torrents, people get films from each other. Sharing means others can get this one from you.{usenet ? ' SABnzbd has nothing to share, so movo moves those.' : ''}</p>
    </section>
  );
}

/** In the setup guide, under the folders. */
export default function SetupPlaces() {
  const p = usePlaces().data, apps = useApps().data;
  return p && apps ? (
    <>
      {apps.length > 0 && <Faults of={p} />}
      <section className="group">
        <h2>What happens to a new film</h2>
        <WayPicture of={p} apps={apps} />
        <p className="foot">{apps.length ? 'You can change this later, in Settings.' : 'A separate program downloads it. You connect one in a later step.'}</p>
      </section>
    </>
  ) : null;
}
