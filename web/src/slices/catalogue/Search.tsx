import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useNavigation, useNavigationType, useSearchParams } from 'react-router';
import { problem } from '../../api/client';
import { usePerson } from '../../api/me';
import type { MakerView, TitleCard } from '../../api/types';
import { Button, Empty, Face, Go, Icon, list, many, Note, Page, Poster, Row, useToast } from '../../kit';
import { useDiscover, useKnown, useMaker, type Narrow, useUnseen } from './api';
import { Filters, NONE } from './Filters';
import { useFinding, type Shown, type Where } from './finding';
import { step } from './keys';
import { Narrowed } from './Narrowed';
import { Card, comes, FromDatabase, here, kindOf, Old, Rating, Shelf, Stand, where as stands } from './pieces';
import { recent, remember, save } from './recent';
import { Act, Watch } from './Watch';
import './catalogue.css';
import './search.css';

const IN: [Where, string][] = [['', 'All'], ['movie', 'Movies'], ['series', 'Series'], ['people', 'People'], ['library', 'In the library']];
/** The same as on the phone. */
const TASTE = ['movie', 'series', 'Comedy', 'Drama', 'Sci-fi', 'Mystery', 'Family', 'Animation', 'Romance', 'Action'];
const CALLED: Record<string, string> = { movie: 'Movies', series: 'Series' };

/** Which result somebody opened from each page in the history, to stand on it again after Back. */
const opened = new Map<string, string>();
const TYPES = 'input, textarea, select, [contenteditable]';

export default function Search() {
  const [params] = useSearchParams(), at = useLocation(), how = useNavigationType(), go = useNavigate(), going = useNavigation().state !== 'idle', me = usePerson();
  const input = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null), jump = useRef(false), on = useRef<string>(undefined);
  const inAddress = params.get('q') ?? '', [text, setText] = useState(inAddress), [q, setQ] = useState(inAddress), [seen, setSeen] = useState(at.key);
  // Back, and a name on this page, bring other words. What is typed here goes into the address after a pause, and that changes nothing
  if (seen !== at.key) {
    setSeen(at.key);
    if (how !== 'REPLACE') { setText(inAddress); setQ(inAddress); }
  }

  const words = text.trim(), same = words === inAddress, person = same ? params.get('person') : null, exact = same && params.has('exact'), where = (words && params.get('in') || '') as Where;
  const by = Object.fromEntries(Object.keys(NONE).map((k) => [k, (!words && params.get(k)) || ''])) as unknown as Narrow, narrow = Object.values(by).some(Boolean);
  const { shown, look } = useFinding(person ? '' : text, person ? '' : q, where, exact), ready = !shown.asking;

  // No question with every letter, only when somebody pauses or presses Enter
  useEffect(() => { const t = setTimeout(() => setQ(words), words ? 260 : 0); return () => clearTimeout(t); }, [words]);
  const address = (change: Record<string, string>, push = false) => {
    const p = new URLSearchParams(Object.entries(change).filter(([, v]) => v));
    return go(`/search${p.size ? `?${p}` : ''}`, { replace: !push, state: push ? null : at.state });
  };
  // Somebody may have pressed a result or the menu within that pause, and be on the way while the other page loads. Writing the address now would take the press back
  useEffect(() => { if (q === words && q !== inAddress && !going) void address({ q, in: where }); }, [q]);

  const type = (v: string) => { jump.current = false; setText(v); };
  const clear = () => { type(''); setQ(''); void address({}); input.current?.focus(); };
  const leave = () => (at.key === 'default' ? void go('/discover') : void go(-1));
  const enter = () => { if (!words) return; setQ(words); remember(me.id, words); jump.current = true; };
  /** Before a result opens: the address says where to come back to. */
  const press = (hit: string) => { if (words) remember(me.id, words); if (!same) window.history.replaceState(window.history.state, '', `?${new URLSearchParams({ q: words, ...(where ? { in: where } : {}) })}`); opened.set(at.key, hit); };
  const name = (p: MakerView) => { press(`p-${p.id}`); void address({ q: p.name, person: String(p.id) }, true); };

  useLayoutEffect(() => {
    const was = how === 'POP' ? opened.get(at.key) : undefined, back = was && find(box.current, was);
    if (back) back.focus({ preventScroll: true });
    // Where there is a keyboard, somebody can type at once. Elsewhere it would cover half of the page
    else if (how !== 'POP' && how !== 'REPLACE' && !inAddress && !narrow && ((at.state as { typing?: boolean } | null)?.typing || matchMedia('(hover: hover) and (pointer: fine)').matches)) input.current?.focus({ preventScroll: true });
  }, [at.key]);
  useLayoutEffect(() => {
    if (jump.current && ready) { jump.current = false; hits(box.current)[0]?.focus(); }
    // The result under the cursor was replaced: stay on it, or go back to the field
    else if (on.current && document.activeElement === document.body) (find(box.current, on.current) ?? input.current)?.focus({ preventScroll: true });
  });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const to = e.target as HTMLElement, field = input.current!, all = hits(box.current), hit = to.closest<HTMLElement>('.se-hit');
      if (e.defaultPrevented || document.querySelector('[aria-modal]')) return;
      if ((e.key === '/' && !to.matches(TYPES) && !e.metaKey && !e.ctrlKey) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey)) { e.preventDefault(); field.focus(); field.select(); return; }
      if (e.key === 'Escape' && !to.matches('select')) { e.preventDefault(); if (text) clear(); else leave(); return; }
      if (e.key.startsWith('Arrow') && (hit || (e.key === 'ArrowDown' && (to === field || to.tagName === 'MAIN' || to === document.body)))) {
        if (!hit) { if (all[0]) { e.preventDefault(); all[0].focus(); } return; }
        e.preventDefault();
        const next = step(all.map(whole), whole(hit), e.key);
        if (next) all.find((x) => whole(x) === next)!.focus(); else if (e.key === 'ArrowUp') field.focus();
        return;
      }
      // Whoever goes on typing on a result means the field
      if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey && !to.matches(TYPES)) field.focus();
    };
    // Before the shell hears it
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const lit = ready && words && !person ? shown.titles[0] : undefined, light = useRef<TitleCard>(undefined);
  if (lit || !words) light.current = lit;
  // Nothing before and nothing yet: what was said stays until the next answer, or it would blink with every letter
  const bare = !shown.titles.length && !shown.people.length, none = useRef('');
  if (ready) none.current = bare ? words : '';

  return (
    <Page title="Search" wide light={light.current?.hasPoster ? [light.current.id, 0.95] : null} back={narrow || !!person} tools={(
      <span className="se-field">
        {look.isFetching && !ready && words && !person ? <i className="spin" /> : <Icon name="search" />}
        <input ref={input} value={text} onChange={(e) => type(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) enter(); }} placeholder="Movies, series, people" aria-label="Search movies, series and people" autoComplete="off" spellCheck={false} enterKeyHint="search" />
        {text ? <button type="button" aria-label="Clear the search" onClick={clear}><Icon name="close" /></button> : <kbd className="keycap" aria-hidden="true">/</kbd>}
      </span>
    )}>
      <div className="se" ref={box} onFocus={(e) => { on.current = id(e.target.closest<HTMLElement>('.se-hit')); }} onBlur={(e) => { if (e.relatedTarget) on.current = undefined; }}>
        {person ? <Made id={person} name={words} press={press} />
          : words ? (
            <>
              <Bar shown={shown} where={where} q={words} onWhere={(w) => void address({ q: words, in: w, exact: exact ? '1' : '' })} onExact={() => { void address({ q: words, in: where, exact: '1' }); input.current?.focus(); }} onWords={(w) => { type(w); setQ(w); void address({ q: w, in: where }); input.current?.focus(); }} />
              <Old since={shown.old} />
              {look.error && !shown.titles.length ? <FromDatabase of={{ ...look, data: undefined }}>{() => null}</FromDatabase>
                : bare && none.current ? <Nothing q={none.current} shown={shown} where={where} exact={exact} onClear={clear} onAll={() => void address({ q: words })} press={press} />
                  : <Results shown={shown} where={where} press={press} onName={name} onPeople={() => void address({ q: words, in: 'people' })} />}
              {look.hasNextPage && ready && <More busy={look.isFetchingNextPage} onMore={() => void look.fetchNextPage()} />}
              {look.error && shown.titles.length > 0 && <Note tone="fail" title="More didn't load" actions={<Button onClick={() => void look.refetch()}>Try again</Button>}>{problem(look.error)}</Note>}
            </>
          )
            : narrow ? <Genre by={by} set={(c) => void address({ ...by, ...c })} press={press} />
              : <Start onWords={(w) => { type(w); setQ(w); void address({ q: w }); input.current?.focus(); }} press={press} field={() => input.current?.focus()} />}
      </div>
    </Page>
  );
}

const hits = (box: HTMLElement | null) => [...(box?.querySelectorAll<HTMLElement>('.se-hit') ?? [])];
const id = (hit: HTMLElement | null) => hit?.dataset.hit ?? hit?.dataset.k;
const find = (box: HTMLElement | null, hit: string) => hits(box).find((x) => id(x) === hit);
/** The best match is one place for the arrows, as large as it looks. */
const whole = (hit: Element) => hit.closest('.se-best') ?? hit;

type Press = (hit: string) => void;

// ---------- Results ----------

const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);

function Bar({ shown: s, where, q, onWhere, onExact, onWords }: { shown: Shown; where: Where; q: string; onWhere: (w: Where) => void; onExact: () => void; onWords: (w: string) => void }) {
  const all = s.titles.length + s.more.length, some = [all > 0 && many(all, 'title'), s.people.length > 0 && !s.exactly && people(s.people.length), s.further && 'more'].filter((x): x is string => !!x);
  return (
    <div className="me-lib se-bar">
      <div className="seg" role="group" aria-label="Where to look">
        {IN.map(([k, name]) => { const n = k && s.count[k]; return <button key={k} type="button" aria-pressed={k === where} className={n === 0 ? 'none' : undefined} onClick={() => onWhere(k)}>{name}{n ? <> <i>{n}</i></> : null}</button>; })}
      </div>
      {/* Busy: a screen reader waits for the whole answer and doesn't say something with every letter */}
      <p className="soft" role="status" aria-busy={s.asking}>
        {s.instead ? <>Showing results for <b>{s.instead}</b>. <button type="button" className="se-link" onClick={onExact}>{`Search for "${q}" instead`}</button></>
          : s.asking ? <span aria-hidden="true">Looking in the movie database</span>
            : s.meant ? <>{list(some)}. Did you mean <button type="button" className="se-link" onClick={() => onWords(s.meant!)}>{s.meant}</button>?</>
              : some.length ? list(some) : <span className="me-sr">Nothing matches</span>}
      </p>
    </div>
  );
}

const Hit = ({ of: t, sub, press }: { of: TitleCard; sub?: string; press: Press }) => <Card of={t} sub={sub ?? [kindOf(t.kind), t.year].filter(Boolean).join(', ')} both hit={t.id} onClick={() => press(t.id)} />;

const Grid = ({ head, k, titles, sub, press }: { head?: string; k: string; titles: TitleCard[]; sub?: (t: TitleCard) => string; press: Press }) => titles.length > 0 && (
  <section className="me-sec" data-k={`se-${k}`}>
    {head && <header><h2>{head}</h2></header>}
    <div className="shelf">{titles.map((t) => <Hit key={t.id} of={t} sub={sub?.(t)} press={press} />)}</div>
  </section>
);

const PersonRow = ({ of: p, onName }: { of: MakerView; onName: (p: MakerView) => void }) => <Row className="se-hit" k={`p-${p.id}`} img={<Face of={{ id: p.name, name: p.name }} />} title={p.name} sub={p.knownFor && `Known for ${p.knownFor.replace(/, (?=[^,]*$)/, ' and ')}`} onClick={() => onName(p)} />;

function Results({ shown: s, where, press, onName, onPeople }: { shown: Shown; where: Where; press: Press; onName: (p: MakerView) => void; onPeople: () => void }) {
  if (where === 'people') return <div className="rows se-all">{s.people.map((p) => <PersonRow key={p.id} of={p} onName={onName} />)}</div>;
  const [t, ...rest] = s.titles, first = t ? undefined : s.people[0], who = s.exactly && !t ? [] : t ? s.people : s.people.slice(1), by = new Map(s.with.map((w) => [w.title.id, w.names]));
  return (
    <>
      <div className={`se-top ${who.length ? 'has' : ''}`}>
        {t ? <Best of={t} called={s.called} season={s.season} press={press} /> : first && <Person of={first} whole={!!s.exactly} onName={onName} />}
        {who.length > 0 && (
          <section className="me-sec se-people" data-k="se-people">
            <header><h2>{t ? 'People' : 'Others'}</h2>{who.length > 4 && <Button plain onClick={onPeople}>Show all</Button>}</header>
            <div className="rows">{who.slice(0, 4).map((p) => <PersonRow key={p.id} of={p} onName={onName} />)}</div>
          </section>
        )}
      </div>
      <Grid k="more" head={s.instead ? undefined : 'More titles'} titles={rest} press={press} />
      <Grid k="via" head={s.exactly ? `With ${s.exactly}` : 'With them in it'} titles={s.with.map((w) => w.title)} sub={s.exactly ? undefined : (x) => `With ${list(by.get(x.id)!)}`} press={press} />
      <Grid k="further" head="Further titles" titles={s.more} press={press} />
    </>
  );
}

function Best({ of: t, called, season, press }: { of: TitleCard; called?: string | null; season?: number | null; press: Press }) {
  const w = stands(t.standing);
  return (
    <article className="se-best" data-k={`b-${t.id}`} key={t.id}>
      <Stand id={t.id} title={t.name} none={!t.hasPoster} />
      <div>
        <h2><Go className="se-hit" data-hit={t.id} to={`/title/${t.id}${season ? `?season=${season}` : ''}`} state={{ name: t.name, none: !t.hasPoster }} onClick={() => press(t.id)}>{t.name}</Go></h2>
        <p className="me-facts"><span>{kindOf(t.kind)}</span>{t.year && <span>{t.year}</span>}{t.genres.length > 0 && <span>{t.genres.slice(0, 3).join(', ')}</span>}{!!t.rating && <Rating of={t.rating} />}{t.standing.kind !== 'none' ? <span className={`me-st ${w.tone}`}><Icon name={w.icon} /><span>{w.text}</span></span> : t.comes && <span>{comes(t.comes)}</span>}</p>
        {called && <p className="se-also">Also called {called}</p>}
        <p className="me-sum">{t.overview}</p>
        <Watch of={t} here={here(t)}><Act of={t} /></Watch>
      </div>
    </article>
  );
}

const Person = ({ of: p, whole: all, onName }: { of: MakerView; whole: boolean; onName: (p: MakerView) => void }) => (
  <article className="se-best se-who" data-k={`b-${p.name}`}>
    <Face of={{ id: p.name, name: p.name }} />
    <div>
      <h2>{all ? p.name : <button type="button" className="se-hit" data-hit={`p-${p.id}`} onClick={() => onName(p)}>{p.name}</button>}</h2>
      {all ? p.titles != null && <p className="se-also">{many(p.titles, 'title')}</p> : p.knownFor && <p className="se-also">Known for {p.knownFor.replace(/, (?=[^,]*$)/, ' and ')}</p>}
    </div>
  </article>
);

/** Everything with somebody. Two people can have the same name, so this one goes by the number. */
function Made({ id, name, press }: { id: string; name: string; press: Press }) {
  const made = useMaker(id), m = made.data;
  return (
    <>
      <div className="se-top"><Person of={{ id: Number(id), name: m?.name ?? name, knownFor: '', titles: m?.titles.length ?? null }} whole onName={() => {}} /></div>
      <FromDatabase of={made}>{(x) => (x.titles.length ? <Grid k="via" head={`With ${x.name}`} titles={x.titles} press={press} /> : <Empty look="strip" icon="film" title="No titles yet">The movie database has nothing with {x.name}.</Empty>)}</FromDatabase>
    </>
  );
}

function Nothing({ q, shown: s, where, exact, onClear, onAll, press }: { q: string; shown: Shown; where: Where; exact: boolean; onClear: () => void; onAll: () => void; press: Press }) {
  const says = s.link ? 'The movie database has no title with this link or number.' : where === 'library' ? "It isn't in the library. Look everywhere, and you can ask for it."
    : `movo asked the movie database for titles and people${exact ? '' : ', also with other spellings'}. A link or a number from TMDB or IMDb finds a title for certain.`;
  return (
    <>
      <div className="se-none">
        <Empty look="strip" icon="search" title={`Nothing matches "${q}"`} action={<div className="acts">{where && <Button main onClick={onAll}>Look everywhere</Button>}{!where && exact && <Button main onClick={onAll}>Try other spellings</Button>}<Button onClick={onClear}>Clear the search</Button></div>}>{says}</Empty>
      </div>
      <Grid k="near" head="The nearest titles" titles={s.near} press={press} />
    </>
  );
}

/** Comes into sight a little before the end of the page, and then asks for more. */
function More({ busy, onMore }: { busy: boolean; onMore: () => void }) {
  const end = useRef<HTMLDivElement>(null), ask = useRef(onMore);
  ask.current = onMore;
  useEffect(() => {
    const see = new IntersectionObserver(([e]) => { if (e!.isIntersecting) ask.current(); }, { root: end.current!.closest('main'), rootMargin: '300px' });
    if (!busy) see.observe(end.current!);
    return () => see.disconnect();
  }, [busy]);
  return <div className="me-next" ref={end}>{busy && <i className="spin" role="status" aria-label="Loading more" />}</div>;
}

// ---------- Before typing ----------

function Start({ onWords, press, field }: { onWords: (words: string) => void; press: Press; field: () => void }) {
  const me = usePerson(), toast = useToast(), [past, setPast] = useState(() => recent(me.id)), popular = useDiscover(true).data?.popular ?? [], unseen = useUnseen().data ?? [], tags = useRef<HTMLUListElement>(null);
  const keep = (l: string[]) => { save(me.id, l); setPast(l); };
  const drop = (q: string, i: number) => {
    keep(past.filter((x) => x !== q));
    toast(`"${q}" was removed`, () => keep(past));
    requestAnimationFrame(() => { const left = tags.current?.querySelectorAll<HTMLElement>('li button:last-child'); if (left?.length) left[Math.min(i, left.length - 1)]!.focus(); else field(); });
  };
  return (
    <>
      <Shelf k="unseen" head="Here, and you haven't seen them" titles={unseen} hit={press} />
      {past.length > 0 && (
        <section className="me-sec" data-k="se-recent">
          <header><h2>Recent searches</h2><Button plain label="Clear recent searches" onClick={() => { keep([]); field(); toast('Recent searches cleared', () => keep(past)); }}>Clear</Button></header>
          <ul className="se-recent" ref={tags}>
            {past.map((q, i) => <li key={q} data-k={`r-${q}`}><button type="button" className="se-hit" data-hit={`r-${q}`} onClick={() => onWords(q)}>{q}</button><button type="button" aria-label={`Remove ${q}`} onClick={() => drop(q, i)}><Icon name="close" /></button></li>)}
          </ul>
        </section>
      )}
      <section className="me-sec" data-k="se-browse"><header><h2>Browse</h2></header><Tiles press={press} /></section>
      <Shelf k="sepop" head="Popular now" titles={popular} hit={press} />
    </>
  );
}

/** The most voted title of each genre, and no picture twice. A wide one has no lettering in the way. */
function Tiles({ press }: { press: Press }) {
  const known = useKnown().data, shown = new Set<string>();
  const tile = (g: string): ReactNode => {
    const all = (known ?? []).map((k) => k.title).filter((t) => (t.hasPoster || t.hasBackdrop) && (t.kind === g || t.genres.includes(g))), t = all.find((x) => x.hasBackdrop && !shown.has(x.id)) ?? all.find((x) => !shown.has(x.id)) ?? all[0];
    if (t) shown.add(t.id);
    return (
      <Go key={g} className="se-hit" data-k={g} data-hit={`g-${g}`} to={`/search?${g === 'movie' || g === 'series' ? 'kind' : 'genre'}=${encodeURIComponent(g)}`} onClick={() => press(`g-${g}`)}>
        {t && (t.hasBackdrop ? <img src={`/api/art/${encodeURIComponent(t.id)}/backdrop`} alt="" loading="lazy" onError={(e) => { e.currentTarget.hidden = true; }} /> : <Poster id={t.id} title={t.name} quiet />)}
        <b>{CALLED[g] ?? g}</b>
      </Go>
    );
  };
  return <div className="se-genres">{TASTE.map(tile)}</div>;
}

function Genre({ by, set, press }: { by: Narrow; set: (change: Partial<Narrow>) => void; press: Press }) {
  return <Narrowed by={by} best head={by.genre || CALLED[by.kind] || 'Everything that fits'} tools={<Filters by={by} kinds={!!by.genre} set={set} />} card={(t) => <Hit key={t.id} of={t} press={press} />} onClear={() => set({ year: '', rating: '', ...(by.genre ? { kind: '' } : {}) })} />;
}
