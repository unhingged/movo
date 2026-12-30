import { useSearchParams } from 'react-router';
import { usePerson } from '../../api/me';
import type { DiscoverView, RequestLine } from '../../api/types';
import { Button, Empty, Frames, Go, Icon, Page, Poster, say } from '../../kit';
import { CarryRow } from '../play/Parts';
import { useDiscover, useFilters, useMine } from './api';
import { Featured, useFeatured } from './Featured';
import { bestFirst, Chips, MoreFilters, NONE, read } from './Filters';
import { Narrowed } from './Narrowed';
import { cap, FromDatabase, here, Old, Pick, seasons, Shelf } from './pieces';
import { Act, Watch } from './Watch';
import './catalogue.css';
import './search.css';

export default function Discover() {
  // In the address, so Back from a title comes back to the same list
  const [params, setParams] = useSearchParams();
  const by = read(params), narrow = Object.values(by).some(Boolean);
  const discover = useDiscover(!narrow), genres = useFilters().data?.genres ?? (by.genre ? [by.genre] : []), featured = useFeatured(discover.data?.lead), lead = featured.title;
  const set = (change: Partial<typeof by>) => setParams((p) => { for (const [k, v] of Object.entries(change)) if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });

  return (
    <Page
      title="Discover"
      wide
      light={!narrow && lead?.hasPoster ? [lead.id, 0.95] : null}
      tools={<><Pick label="Genre" items={[['', 'All genres'], ...genres.map((g): [string, string] => [g, g])]} value={by.genre} onChange={(genre) => set({ genre })} /><MoreFilters by={by} set={set} /><Go className="me-find" to="/search" state={{ typing: true }} aria-label="Search movies, series and people"><Icon name="search" /><span>Movies, series, people</span><kbd className="keycap" aria-hidden="true">/</kbd></Go></>}
    >
      {narrow ? <Narrowed by={by} head={by.genre} best={bestFirst(by)} chips={Object.entries(by).some(([k, v]) => v && k !== 'genre') && <Chips by={by} set={set} />} onClear={() => set({ ...NONE })} /> : <FromDatabase of={discover}>{(d) => <Rows d={d} of={featured} />}</FromDatabase>}
    </Page>
  );
}

function Rows({ d, of }: { d: DiscoverView; of: ReturnType<typeof useFeatured> }) {
  const me = usePerson(), t = of.title;
  if (!t && !d.rows.length) return <Empty look="room" icon="discover" title="Nothing to show yet">The movie database gave an empty list. Try again in a while, or search for a title.</Empty>;
  return (
    <>
      {t && (
        <Featured of={of} over={me.role === 'viewer' && here(t) ? 'New in the library' : 'Popular this week'}>
          <Watch of={t} here={here(t)}><Act of={t} /></Watch>
        </Featured>
      )}
      <CarryRow />
      <Old since={d.oldSince} />
      <Coming />
      {d.rows.map((r) => <Shelf key={r.key} k={r.key} head={r.name} titles={r.titles} all={r.key === 'new' ? '/library' : undefined} />)}
    </>
  );
}

/** What this person asked for and doesn't have yet. */
function Coming() {
  const me = usePerson(), mine = useMine().data;
  const lines: RequestLine[] = [...mine?.waiting.lines ?? [], ...mine?.moving.lines ?? []].sort((a, b) => b.askedAt.localeCompare(a.askedAt));
  if (!lines.length) return null;
  return (
    <section className="me-sec" data-k="way">
      <header><h2>On its way</h2>{me.role === 'member' && <Button plain to="/mine">My requests</Button>}</header>
      <div className="me-ways">
        {lines.map((r) => {
          const s = say(r);
          return (
            <Go key={r.id} className="me-way" data-k={r.id} to={`/title/${r.titleId}`} state={{ name: r.titleName }}>
              <Poster id={r.titleId} title={r.titleName} size="m" quiet />
              <span><b>{r.titleName}</b><small>{r.seasons.length ? cap(seasons(r.seasons)) : r.year}</small><Frames of={r} /><small className={`me-st ${s.tone}`}><Icon name={s.icon} /><span>{s.text}</span></small></span>
            </Go>
          );
        })}
      </div>
    </section>
  );
}
