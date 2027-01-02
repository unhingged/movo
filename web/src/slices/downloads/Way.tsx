import { Fragment, useState, type CSSProperties, type ReactNode } from 'react';
import type { AfterDownload, AppView, PlacesView, PlaceView } from '../../api/types';
import { Button, Code, gb, Go, Group, Icon, many, Note, Row, Sheet, Tag, type IconName } from '../../kit';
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

/** One disk, and still every film is copied. movo can't change its own compose file, so it says how. Whoever keeps it that way isn't told again. */
export function Apart({ of: p }: { of: PlacesView }) {
  const change = usePlacesChange(), [how, setHow] = useState(false);
  return p.apart && !p.apart.kept && (
    <>
      <Note tone="need" title="movo copies every new film" actions={<><Button onClick={() => setHow(true)}>See how to change it</Button><Button busy={change.isPending} onClick={() => change.mutate({ apart: true })}>Keep it like this</Button></>}>
        Your folders are on one disk, but each has its own line in the Compose file, so Docker keeps them apart. With one line for all of them a new film is there at once, and takes no extra space while it's shared.
      </Note>
      {how && <OneLine of={p} onClose={() => setHow(false)} />}
    </>
  );
}

const Yaml = ({ children }: { children: string }) => <pre className="mono" tabIndex={0}>{children}</pre>;
const again = <li><b>Start movo again</b><Yaml>docker compose up -d</Yaml></li>, pick = <>Open it in <Go to="/settings/folders">Folders</Go>, press Change and choose it again. Don't remove it, or movo forgets what it knows about it.</>;
/** Mostly the folder above all of them can get the line, and then every path stays as it is. */
const OneLine = ({ of: p, onClose }: { of: PlacesView; onClose: () => void }) => (
  <Sheet title="One line for all folders" onClose={onClose}>
    {p.apart?.above ? (
      <ol className="fi-how">
        <li><b>Open the Compose file</b><p>In the part of movo, under volumes, find the lines for these folders:</p><Yaml>{[...p.apart.folders, p.finished.path].join('\n')}</Yaml></li>
        <li><b>Write one line in their place</b><Yaml>{`- D:/Films:${p.apart.above}`}</Yaml><p>In place of D:/Films goes the folder on your computer that has all of them in it, such as /mnt/storage on Linux. What is after the last colon stays.</p></li>
        {again}
        <li><b>That's all</b><p>Every folder keeps its path when it has the same name on your computer. Does movo say that one isn't there? {pick}</p></li>
      </ol>
    ) : <ol className="fi-how">
      <li><b>Add one line to the Compose file</b><p>In the part of movo, under volumes. In front of the colon stands the folder that has all the others in it.</p><Yaml>- D:/Films:/media</Yaml><p>On Linux that is a folder such as /mnt/storage. Leave the old lines for now.</p></li>
      {again}
      <li><b>Say where each folder is now</b><p>Each one is inside /media too. {pick} Then change {p.finished.path} here, under More settings.</p></li>
      <li><b>Delete the old lines</b><p>Then start movo once more. The other programs keep theirs.</p></li>
    </ol>}
    <p className="fi-foot">Your films, what everybody watched and what is downloading stay. Where a path changes, movo makes its short clips and the small pictures of those films again, while nobody watches.</p>
  </Sheet>
);

/** How a complete film gets into the library, by what one gets from it. */
export function After({ of: p, usenet }: { of: PlacesView; usenet: boolean }) {
  const change = usePlacesChange(), [how, setHow] = useState(false), one = p.linked, choices: [AfterDownload, ReactNode, ReactNode][] = [
    ['auto', <>movo decides <Tag>Recommended</Tag></>, `Keeps sharing, and takes no extra space if it can. ${one ? 'Your folders are on one disk, so it can.' : p.apart ? 'Docker keeps your folders apart, so it makes a second copy.' : 'Your folders are on two disks, so it makes a second copy.'}`],
    ['link', 'Keep sharing, no extra space', `It's in both folders but stored once, like a photo in two albums. ${one ? 'Also called a hard link.' : `${p.apart ? "Your folders are kept apart, so that isn't possible and" : "Between two disks that isn't possible, so"} movo makes a second copy.`}`],
    ['copy', 'Keep sharing, with a second copy', 'Takes the space twice until sharing ends.'],
    ['move', 'Stop sharing and move it', 'Takes no extra space. If a site asks you to share for a while, movo keeps sharing that one.'],
  ];
  return (
    <section className="group">
      <h2>How it gets into your library</h2>
      <Choices label="How it gets into your library" value={(change.isPending && change.variables.after) || p.after} onChange={(after) => change.mutate({ after })} items={choices} />
      <p className="fi-foot">With torrents, people get films from each other. Sharing means others can get this one from you.{usenet ? ' SABnzbd has nothing to share, so movo moves those.' : ''}</p>
      {p.apart && <Group><Row icon="link" title="Put your folders together" sub="One line in the Compose file, and nothing has to be copied" onClick={() => setHow(true)} /></Group>}
      {how && <OneLine of={p} onClose={() => setHow(false)} />}
    </section>
  );
}

/** In the setup guide, under the folders. */
export default function SetupPlaces() {
  const p = usePlaces().data, apps = useApps().data;
  return p && apps ? (
    <>
      {apps.length > 0 && <><Faults of={p} /><Apart of={p} /></>}
      <section className="group">
        <h2>What happens to a new film</h2>
        <WayPicture of={p} apps={apps} />
        <p className="foot">{apps.length ? 'You can change this later, in Settings.' : 'A separate program downloads it. You connect one in a later step.'}</p>
      </section>
    </>
  ) : null;
}
