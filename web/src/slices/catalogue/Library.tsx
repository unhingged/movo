import { useEffect, useState } from 'react';
import { useNavigation, useSearchParams } from 'react-router';
import { runs, usePerson } from '../../api/me';
import type { LibraryTitle } from '../../api/types';
import { Button, Empty, gb, Load, many, Note, Page, Seg, Slot } from '../../kit';
import { useSubs } from '../subtitles/api';
import { Calm, lacks, Missing } from '../subtitles/Missing';
import { useCatalogue, useFolders, useLibrary, useScan, useSettled, type Shown } from './api';
import { cap, Card, Find, Pick, res, seasons } from './pieces';
import './catalogue.css';
import './search.css';

export default function Library() {
  const [params, setParams] = useSearchParams(), admin = runs(usePerson()), [text, setText] = useState(params.get('q') ?? ''), [q, setQ] = useSettled(text), subs = useSubs().data, going = useNavigation().state !== 'idle';
  const by: Shown = { kind: (params.get('show') ?? 'all') as Shown['kind'], genre: params.get('genre') ?? '', sort: params.get('sort') ?? '', q, mute: params.get('subtitles') === 'missing' && subs?.service !== 'off' };
  const all = useLibrary(by), pages = all.data?.pages, first = pages?.[0], plain = by.kind === 'all' && !by.genre && !by.mute && !q && !text, empty = plain && first?.total === 0;
  const set = (k: string, v: string) => setParams((p) => { if (v && v !== 'all') p.set(k, v); else p.delete(k); return p; }, { replace: true });
  // Not while somebody is on the way to a title they pressed within that pause: it would take the press back
  useEffect(() => { if (q !== (params.get('q') ?? '') && !going) set('q', q); }, [q]);

  return (
    <Page title="Library" wide light={first?.newest ? [first.newest, 0.42] : undefined} tools={!empty && first ? <><Find label="Find in the library" value={text} onChange={setText} onEnter={setQ} /><Pick label="Genre" value={by.genre} items={[['', 'All genres'], ...first.genres.map((g): [string, string] => [g, g])]} onChange={(v) => set('genre', v)} /><Pick label="Sort by" value={by.sort} items={[['', q ? 'Best match first' : 'Newest first'], ['name', 'A to Z'], ['year', 'By year'], ...(admin ? [['size', 'Largest first'] as [string, string]] : [])]} onChange={(v) => set('sort', v)} /></> : undefined}>
      {admin && <Reading />}
      <Load of={{ data: pages, error: all.error, refetch: all.refetch }}>
        {(shown) => {
          const titles = shown.flatMap((p) => p.titles), { total, size } = shown[0]!;
          if (empty) return <><Slot name="library-asks" /><Nothing admin={admin} /></>;
          return (
            <>
              <div className="me-lib">
                <Seg label="Show" items={[['all', 'All'], ['movie', 'Movies'], ['series', 'Series'], ['gaps', 'Not complete']]} value={by.kind} onChange={(v) => set('show', v)} />
                {(by.mute || shown[0]!.lacking > 0) && <Missing on={!!by.mute} onChange={(on) => set('subtitles', on ? 'missing' : '')} />}
                <span className="soft" role="status">{many(total, 'title')}{by.sort === 'size' ? `, ${gb(size)}` : ''}{shown[0]!.instead && <>. Showing results for <b>{shown[0]!.instead}</b></>}</span>
              </div>
              <Slot name="library-asks" />
              {titles.length ? <div className="shelf">{titles.map((t) => <Card key={t.title.id} of={t.title} sub={(by.mute && lacks(t)) || says(t, by.sort)} />)}</div>
                : q && by.kind === 'all' && !by.genre ? <Empty look="strip" icon="search" title={`Nothing here matches "${q}"`} action={<Button main icon="search" to={`/search?q=${encodeURIComponent(q)}`}>Search everywhere</Button>}>It isn't in the library. Search everywhere, and you can ask for it.</Empty>
                  : <Empty look="strip" icon="filter" title="Nothing fits these filters" action={<Button onClick={() => { setText(''); setParams({}, { replace: true }); }}>Show everything</Button>}>{by.kind === 'gaps' ? 'Every series in this selection is complete.' : by.mute ? 'Every title in this selection has its subtitles.' : 'Try another genre, or show everything.'}</Empty>}
              {by.mute && titles.length > 0 && !all.hasNextPage && <Calm />}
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
    : <Empty look="grey" icon="library" title="Nothing in the library yet" action={<Button main to="/discover">Go to Discover</Button>}>{admin ? 'movo shows what it finds in your folders, and everything it adds later.' : "What the household asks for shows up here once it's ready."}</Empty>;
}

/** Only while there is something to say: it is reading, or it had to stop. */
function Reading() {
  const s = useScan().data, key = useCatalogue().data?.state;
  if (!s) return null;
  if (s.problem && s.waiting) return <Note tone="need" actions={(key === 'missing' || key === 'refused') && <Button to="/settings/tmdb">{key === 'missing' ? 'Add a key' : 'Put in a new one'}</Button>} title={`${many(s.waiting, 'file')} still ${s.waiting === 1 ? 'has' : 'have'} no title`}>{key === 'missing' ? 'movo gives them their titles as soon as it has a key for the movie database.' : s.problem}</Note>;
  return s.running && s.waiting ? <Note tone="run" title="Reading your folders">{many(s.waiting, 'file')} to go. You can carry on meanwhile.</Note> : null;
}
