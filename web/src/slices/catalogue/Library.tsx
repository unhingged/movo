import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { runs, usePerson } from '../../api/me';
import type { LibraryTitle, UnsureView } from '../../api/types';
import { Button, Code, Empty, gb, Group, list, Load, many, Note, Page, Row, Seg } from '../../kit';
import { useCatalogue, useFolders, useLibrary, useScan, useUnsure, type Shown } from './api';
import { MatchSheet } from './MatchSheet';
import { cap, Card, Pick, res, seasons } from './pieces';
import './catalogue.css';

export default function Library() {
  const [params, setParams] = useSearchParams(), admin = runs(usePerson());
  const by: Shown = { kind: (params.get('show') ?? 'all') as Shown['kind'], genre: params.get('genre') ?? '', sort: params.get('sort') ?? '' };
  const all = useLibrary(by), pages = all.data?.pages, first = pages?.[0], plain = by.kind === 'all' && !by.genre, empty = plain && first?.total === 0;
  const set = (k: string, v: string) => setParams((p) => { if (v && v !== 'all') p.set(k, v); else p.delete(k); return p; }, { replace: true });

  return (
    <Page title="Library" wide light={first?.newest ? [first.newest, 0.42] : undefined} tools={!empty && first ? <><Pick label="Genre" value={by.genre} items={[['', 'All genres'], ...first.genres.map((g): [string, string] => [g, g])]} onChange={(v) => set('genre', v)} /><Pick label="Sort by" value={by.sort} items={[['', 'Newest first'], ['name', 'A to Z'], ['year', 'By year'], ...(admin ? [['size', 'Largest first'] as [string, string]] : [])]} onChange={(v) => set('sort', v)} /></> : undefined}>
      {admin && <Reading />}
      <Load of={{ data: pages, error: all.error, refetch: all.refetch }}>
        {(shown) => {
          const titles = shown.flatMap((p) => p.titles), { total, size } = shown[0]!;
          if (empty) return <><Unsure /><Nothing admin={admin} /></>;
          return (
            <>
              <div className="me-lib">
                <Seg label="Show" items={[['all', 'All'], ['movie', 'Movies'], ['series', 'Series'], ['gaps', 'Not complete']]} value={by.kind} onChange={(v) => set('show', v)} />
                <span className="soft" role="status">{many(total, 'title')}{by.sort === 'size' ? `, ${gb(size)}` : ''}</span>
              </div>
              <Unsure />
              {titles.length ? <div className="shelf">{titles.map((t) => <Card key={t.title.id} of={t.title} sub={says(t, by.sort)} />)}</div>
                : <Empty icon="filter" title="Nothing fits these filters" action={<Button onClick={() => setParams({}, { replace: true })}>Show everything</Button>}>{by.kind === 'gaps' ? 'Every series in this selection is complete.' : 'Try another genre, or show everything.'}</Empty>}
              {all.hasNextPage && <div className="me-next"><Button busy={all.isFetchingNextPage} onClick={() => void all.fetchNextPage()}>Show more</Button></div>}
            </>
          );
        }}
      </Load>
    </Page>
  );
}

function says({ title: { year, standing: at }, goneAt, episodesMissing: gaps, seasons: here, size, resolution }: LibraryTitle, sort: string) {
  if (goneAt) return 'The file is gone';
  // Seasons only when they are whole. With one of six episodes, "Season 1 here" isn't true
  if (gaps) return at.seasonsMissing && at.seasonsHere === here.length ? `${cap(seasons(here))} here, ${at.seasonsMissing} missing` : `${many(gaps, 'episode')} missing`;
  return [year, sort === 'size' ? gb(size) : res(resolution)].filter(Boolean).join(', ');
}

function Nothing({ admin }: { admin: boolean }) {
  const folders = useFolders().data, scan = useScan().data;
  // The note above says what the files wait for. "Nothing" below it would be wrong
  if (admin && scan?.problem && scan.waiting) return null;
  return admin && folders && !folders.length ? <Empty icon="folder" title="movo has no folders yet" action={<Button main to="/settings/folders">Add a folder</Button>}>It needs to know where your movies and series are.</Empty>
    : <Empty icon="library" title="Nothing in the library yet" action={<Button main to="/discover">Go to Discover</Button>}>{admin ? 'movo shows what it finds in your folders, and everything it adds later.' : "What the household asks for shows up here once it's ready."}</Empty>;
}

/** Only while there is something to say: it is reading, or it had to stop. */
function Reading() {
  const s = useScan().data, key = useCatalogue().data?.state;
  if (!s) return null;
  if (s.problem && s.waiting) return <Note tone="need" actions={(key === 'missing' || key === 'refused') && <Button to="/settings/tmdb">{key === 'missing' ? 'Add a key' : 'Put in a new one'}</Button>} title={`${many(s.waiting, 'file')} still ${s.waiting === 1 ? 'has' : 'have'} no title`}>{key === 'missing' ? 'movo gives them their titles as soon as it has a key for the movie database.' : s.problem}</Note>;
  return s.running && s.waiting ? <Note tone="run" title="Reading your folders">{many(s.waiting, 'file')} to go. You can carry on meanwhile.</Note> : null;
}

function Unsure() {
  const [all, setAll] = useState(false), [open, setOpen] = useState<UnsureView | null>(null), files = useUnsure().data;
  if (!files?.length) return open ? <MatchSheet of={open} onClose={() => setOpen(null)} /> : null;
  return (
    <>
      <Group head={files.length > 1 ? `${files.length} files movo isn't sure about` : "A file movo isn't sure about"}>
        {(all ? files : files.slice(0, 4)).map((u) => (
          <Row key={u.id} k={`u-${u.id}`} icon="warn" tone="need" title={<Code>{u.file.split(/[/\\]/).at(-1)}</Code>} sub={u.guesses.length ? `Maybe ${list(u.guesses.slice(0, 3).map((g) => g.name)).replace(' and ', ' or ')}` : 'No title has this name'} trail="Choose" onClick={() => setOpen(u)} />
        ))}
        {!all && files.length > 4 && <Row icon="more" title={`Show all ${files.length}`} chevron={false} onClick={() => setAll(true)} />}
      </Group>
      {open && <MatchSheet key={open.id} of={open} onClose={() => setOpen(null)} />}
    </>
  );
}
