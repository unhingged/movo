import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { problem } from '../../api/client';
import { runs, usePerson } from '../../api/me';
import type { DiscoverView, RequestLine, TitleCard } from '../../api/types';
import { Button, Empty, Frames, Go, Icon, many, Note, Page, Poster, say, Slot } from '../../kit';
import { useAsked, useDiscover, useFilters, useFind, useMine, useSettled, type Narrow } from './api';
import { NONE } from './Filters';
import { Found, remember } from './Found';
import { cap, Card, Find, FromDatabase, here, length, Old, Pick, Rating, seasons, Shelf, Stand } from './pieces';
import { Watch } from './Watch';
import './catalogue.css';

/* The rows of the approved prototype. The server also has popular movies and what comes to the cinema: add 'movies' or 'soon' here to show them. */
const ROWS = ['trending', 'new', 'series'];

export default function Discover() {
  // In the address, so Back from a title comes back to the same list
  const [params, setParams] = useSearchParams(), person = usePerson(), go = useNavigate();
  const by = Object.fromEntries(Object.keys(NONE).map((k) => [k, params.get(k) ?? ''])) as unknown as Narrow, narrow = Object.values(by).some(Boolean);
  const [text, setText] = useState(params.get('q') ?? ''), q = useSettled(text);
  const discover = useDiscover(!q && !narrow), genres = useFilters().data?.genres ?? (by.genre ? [by.genre] : []), [star, setStar] = useState('');
  const lead = discover.data?.lead.find((t) => t.id === star) ?? discover.data?.lead[0];

  const set = (change: Partial<Record<string, string>>) => setParams((p) => { for (const [k, v] of Object.entries(change)) if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });
  const type = (v: string, who?: number) => { setText(v); set({ q: v.trim(), person: who?.toString() }); };
  const search = (words: string) => { remember(person.id, words); void go(`/search${words.trim() ? `?q=${encodeURIComponent(words.trim())}` : ''}`, { state: { typing: true } }); };

  return (
    <Page
      title="Discover"
      wide
      light={!q && !narrow && lead?.hasPoster ? [lead.id, 0.95] : null}
      tools={<><Pick label="Genre" items={[['', 'All genres'], ...genres.map((g): [string, string] => [g, g])]} value={by.genre} onChange={(genre) => set({ genre })} /><Find value={text} onChange={type} onPress={() => { if (!text) search(''); }} onEnter={() => search(text)} /></>}
    >
      {q ? <Found q={q} person={params.get('person')} onText={type} /> : narrow ? <Narrowed by={by} onClear={() => set({ ...NONE })} /> : <FromDatabase of={discover}>{(d) => <Rows of={d} lead={lead} onStar={setStar} />}</FromDatabase>}
    </Page>
  );
}

function Rows({ of: d, lead, onStar }: { of: DiscoverView; lead?: TitleCard; onStar: (id: string) => void }) {
  const me = usePerson();
  if (!lead && !d.rows.length) return <Empty icon="discover" title="Nothing to show yet">The movie database gave an empty list. Try again in a while, or search for a title.</Empty>;
  return (
    <>
      <Old since={d.oldSince} />
      {lead && (
        <div className="me-lead">
          <section className="me-hero feat" key={lead.id} data-k={`h-${lead.id}`}>
            <div className="me-say">
              <p className="me-over">{me.role === 'viewer' && here(lead) ? 'New in the library' : 'Popular this week'}</p>
              <h2>{lead.name}</h2>
              <p className="me-facts">
                {lead.year && <span>{lead.year}</span>}
                {(lead.seasons || lead.minutes) && <span>{lead.seasons ? many(lead.seasons, 'season') : length(lead.minutes!)}</span>}
                {lead.genres.length > 0 && <span>{lead.genres.join(', ')}</span>}
                {lead.rating != null && <Rating of={lead.rating} />}
              </p>
              <p className="me-sum">{lead.overview}</p>
              <Watch id={lead.id} here={here(lead)}><Slot name="title-action" titleId={lead.id} /><More of={lead} /></Watch>
            </div>
            <Stand id={lead.id} title={lead.name} none={!lead.hasPoster} />
          </section>
          <div className="me-reel" role="group" aria-label="What to show here">
            {d.lead.map((t) => <button key={t.id} type="button" className="me-thumb" aria-pressed={t.id === lead.id} aria-label={`Show ${t.name}`} onClick={() => onStar(t.id)}><Poster id={t.id} title={t.name} quiet none={!t.hasPoster} /></button>)}
          </div>
        </div>
      )}
      <Coming />
      {d.rows.filter((r) => ROWS.includes(r.key)).map((r) => <Shelf key={r.key} k={r.key} head={r.name} titles={r.key === 'trending' ? r.titles.filter((t) => t.id !== lead?.id) : r.titles} all={r.key === 'new' ? '/library' : undefined} />)}
    </>
  );
}

/** The main button when nothing else can be done with it: for a viewer, and for whoever waits for their own request already. */
function More({ of: t }: { of: TitleCard }) {
  const me = usePerson(), a = useAsked(t.id, false).data, r = a?.request;
  return <Button main={!here(t) && !!a && (!a.mayAsk || (!!r && a.mine && !runs(me) && !['asked', 'approved', 'searching'].includes(r.state)))} to={`/title/${t.id}`}>Read more</Button>;
}

/** What this person asked for and doesn't have yet. */
function Coming() {
  const me = usePerson(), mine = useMine().data, newest = (l: RequestLine[] = []) => [...l].sort((a, b) => b.askedAt.localeCompare(a.askedAt));
  const lines = [...newest(mine?.waiting.lines), ...newest(mine?.moving.lines)];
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

function Narrowed({ by, onClear }: { by: Narrow; onClear: () => void }) {
  const best = Object.entries(by).every(([k, v]) => !v || k === 'genre'), found = useFind(by, best), pages = found.data?.pages;
  return (
    <FromDatabase of={{ data: pages, error: found.error, refetch: found.refetch }}>
      {(all) => {
        const titles = [...new Map(all.flatMap((p) => p.titles).map((t) => [t.id, t])).values()];
        return titles.length ? (
          <section className="me-sec">
            <Old since={all[0]!.oldSince} />
            <header><h2>{by.genre || 'Everything that fits'}</h2><span className="soft" role="status">{many(all[0]!.total, 'title')}, {best ? 'best rated' : 'most popular'} first</span></header>
            <div className="shelf">{titles.map((t) => <Card key={t.id} of={t} />)}</div>
            {found.hasNextPage && <div className="me-next"><Button busy={found.isFetchingNextPage} onClick={() => void found.fetchNextPage()}>Show more</Button></div>}
            {found.error && <Note tone="fail" title="More didn't load">{problem(found.error)}</Note>}
          </section>
        ) : <Empty icon="filter" title="Nothing fits these filters" action={<Button onClick={onClear}>Show everything</Button>}>Try another genre, or show everything.</Empty>;
      }}
    </FromDatabase>
  );
}
