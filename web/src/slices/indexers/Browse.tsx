import { memo, useDeferredValue, useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import type { SiteListView, SiteView } from '../../api/types';
import { Button, Empty, Field, Group, Icon, Load, many, Note, Row, Tag, type IconName } from '../../kit';
import { about, ACCESS, credit, day, host, iconOf, kindOf, problem, useIndexers, useQuality, useRefresh, useSites } from './api';

/** What somebody looks for in the list. */
export const LOOK = { q: '', language: '', only: [] as string[] };

const WAYS: Record<string, [text: string, icon: IconName]> = { nothing: ['Nothing to fill in', 'check'], key: ['Key', 'key'], login: ['Name and password', 'lock'], cookie: ['Cookie', 'cookie'], check: ['Browser check', 'shield'] };
const CHIPS = [[['m', 'Movies'], ['s', 'Series']], [['t', 'Torrents'], ['u', 'Usenet']], [['open', 'Open to everyone'], ['free', 'Free account'], ['members', 'Members only']]] as const;
/** Choosing one of these lets go of the others: no site is both. */
const TWINS: Record<string, string[]> = { u: ['t'], t: ['u'], open: ['free', 'members'], free: ['open', 'members'], members: ['open', 'free'] };
const FITS: Record<string, (s: SiteView) => boolean> = { m: (s) => s.movies, s: (s) => s.series, t: (s) => s.protocol === 'torrent', u: (s) => s.protocol === 'usenet', open: (s) => s.access === 'open', free: (s) => s.access === 'free', members: (s) => s.access === 'members' };

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const { compare } = new Intl.Collator();
/** These come with movo, so they are here before the list is. */
const ours = (s: SiteView) => s.id === 'ncore' || s.id === 'archive';

/** A site, and what somebody can type to find it: its name first, then its address, then the words about it. */
const findable = (s: SiteView) => ({ s, name: norm(s.name), host: host(s.address), words: ` ${norm(`${s.text} ${kindOf(s)} ${s.language ?? ''} ${ACCESS[s.access]} ${WAYS[s.way]![0]} ${s.movies ? 'movies' : ''} ${s.series ? 'series' : ''}`)}` });
type Findable = ReturnType<typeof findable>;
const rank = (f: Findable, q: string) => (f.name.startsWith(q) ? 0 : f.name.includes(` ${q}`) || f.name.includes(`(${q}`) ? 1 : f.name.includes(q) ? 2 : f.host.includes(q) ? 3 : f.words.includes(` ${q}`) ? 4 : 9);

export const Chip = ({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: string }) => (
  <button type="button" className="si-chip" aria-pressed={on} disabled={disabled} onClick={onClick}>{on && <Icon name="check" />}<span>{children}</span></button>
);

interface SiteProps { s: SiteView; has: boolean; language: boolean; at: boolean; pick: (s: SiteView) => void }

/** One of hundreds. It is drawn again only when something about it changes. */
const Site = memo(function Site({ s, has, language, at, pick }: SiteProps) {
  const byAddress = s.nameOnly && s.way === 'login', [text, icon] = byAddress ? ['By its address', 'lock'] as const : WAYS[s.checks ? 'check' : s.way]!, not = !has && s.notReady && !byAddress;
  return (
    <div className={`si-item ${not ? 'si-not' : ''}`} data-k={`s-${s.id}`}>
      <Row className="co-pick" icon={iconOf(s)} title={<>{s.name}</> /* not a plain string, or the row would get a name for moving too */} sub={s.notReady ?? `${at ? `${host(s.address)}. ` : ''}${about(s, language)}`} onClick={has || not ? undefined : () => pick(s)}
        trail={has ? <Tag tone="ready" icon="check">Added</Tag> : not ? <Tag tone="off">Not yet</Tag> : <span className="si-way"><Icon name={icon} /><span>{text}</span></span>} />
    </div>
  );
});

interface BrowseProps { look: typeof LOOK; setLook: (l: typeof LOOK) => void; pick: (s: SiteView) => void; other: () => void }

/** Every site movo knows. pick has to stay the same function, or all of them are drawn again. */
export const Browse = (p: BrowseProps) => <Load of={useSites()}>{({ sites, names, list }) => (list && !list.at ? <NoList {...p} sites={sites} why={list.problem} /> : <Known {...p} sites={sites} names={names} list={list} />)}</Load>;

type Groups = (readonly [head: string, rows: readonly { s: SiteView; at: boolean }[]])[];
const NONE: Groups = [];
/** The first n rows, with the heads above them. */
const first = (groups: Groups, n: number): Groups => groups.map(([head, l], i) => [head, l.slice(0, Math.max(0, n - groups.slice(0, i).reduce((sum, g) => sum + g[1].length, 0)))] as const).filter(([, l]) => l.length > 0);

const useThere = () => { const all = useIndexers().data; return useMemo(() => new Set(all?.map((x) => x.site.id)), [all]); };

function Known({ sites, names, list, look, setLook, pick, other }: BrowseProps & { sites: SiteView[]; names: SiteView[]; list: SiteListView | null }) {
  const there = useThere(), accepted = useQuality().data?.languages;
  // The household's own language comes before English
  const home = useMemo(() => [...accepted ?? ['English']].sort((a, b) => Number(a === 'English') - Number(b === 'English')), [accepted]);
  const all = useMemo(() => sites.map(findable).sort((a, b) => Number(ours(b.s)) - Number(ours(a.s)) || Number(!!a.s.notReady) - Number(!!b.s.notReady) || compare(a.s.name, b.s.name)), [sites]);
  const menu = useMemo(() => {
    const count = new Map<string, number>();
    for (const { language: l } of sites) if (l) count.set(l, (count.get(l) ?? 0) + 1);
    return [...home.filter((l) => count.has(l)), ...[...count.keys()].filter((l) => !home.includes(l)).sort(compare)].map((l): [string, string] => [l, `${l} (${count.get(l)})`]);
  }, [sites, home]);

  const { q: typed, language, only } = look, q = norm(typed);
  const found = useMemo(() => {
    const own = (f: Findable) => { const i = home.indexOf(f.s.language ?? ''); return i < 0 ? 9 : i; };
    const fits = all.filter(({ s }) => (!language || s.language === language) && only.every((k) => FITS[k]!(s)));
    if (!q) return fits.map(({ s }) => ({ s, at: false }));
    // Two letters mean a name or an address. The words about a site count from three on, or when nothing else fits
    const by = fits.map((f) => ({ s: f.s, r: rank(f, q), own: own(f) })).filter((x) => x.r < 9), near = by.filter((x) => x.r < 4);
    return (q.length < 3 && near.length ? near : by).sort((a, b) => a.r - b.r || a.own - b.own).map(({ s, r }) => ({ s, at: r === 3 }));
  }, [all, home, q, language, only]);
  const known = useMemo(() => (q && !language && !only.length ? names.map(findable).filter((f) => rank(f, q) < 2).map(({ s }) => ({ s, at: false })) : []), [names, q, language, only]);
  const groups = useMemo(() => (q || language ? [['', [...found, ...known]] as const] : [
    ['Built into movo', found.filter(({ s }) => ours(s))] as const,
    ...home.map((l) => [`In ${l}`, found.filter(({ s }) => s.language === l && !ours(s))] as const),
    ['In other languages', found.filter(({ s }) => !home.includes(s.language ?? '') && !ours(s))] as const,
  ]).filter(([, l]) => l.length > 0), [found, known, home, q, language]);
  // What fits on a screen comes at once, and the hundreds below it right after, without holding up the next key
  const shown = useDeferredValue(groups, NONE) === groups ? groups : first(groups, 30);

  // A sheet starts in its first field. When the list came later than the sheet, that is here
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (document.activeElement?.getAttribute('role') === 'dialog') box.current?.querySelector('input')?.focus({ preventScroll: true }); }, []);

  const flip = (k: string) => setLook({ ...look, only: look.only.includes(k) ? look.only.filter((x) => x !== k) : [...look.only.filter((x) => !TWINS[k]?.includes(x)), k] });
  /** The arrow keys walk through the list, and Enter in the field takes the first one that was found. */
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const from = e.target as HTMLElement, field = from.matches('.si-find input'), rows = () => [...e.currentTarget.querySelectorAll<HTMLElement>('.si-item > button')];
    if (e.key === 'Enter' && field) { e.preventDefault(); if (look.q.trim()) rows()[0]?.click(); }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || !(field ? step > 0 : from.matches('.si-item > button'))) return;
    e.preventDefault();
    const all = rows(), i = all.indexOf(from) + step;
    (i < 0 ? e.currentTarget.querySelector<HTMLElement>('.si-find input') : all[i])?.focus();
  };

  return (
    <div ref={box} onKeyDown={walk}>
      <div className="si-find">
        <Field label="Find a site" value={look.q} onChange={(v) => setLook({ ...look, q: v })} hint="Name, address, or what you look for" />
        <Field label="Language" value={look.language} onChange={(v) => setLook({ ...look, language: v })} options={[['', 'Any language'], ...menu]} />
      </div>
      <div className="si-chips" role="group" aria-label="Show only">{CHIPS.map((g) => <span key={g[0][0]}>{g.map(([k, text]) => <Chip key={k} on={look.only.includes(k)} onClick={() => flip(k)}>{text}</Chip>)}</span>)}</div>
      <div className="si-count"><span role="status">{found.length === all.length ? `${all.length} sites` : `${found.length} of ${all.length} sites`}</span><Button onClick={other}>It isn't in the list</Button></div>
      {list?.at && <p className="si-from">List of {day(list.at)}. {credit(list)}</p>}
      {shown.map(([head, l]) => (
        <Group key={head} head={groups.length > 1 && head} k={head || 'found'}>
          {l.map(({ s, at: here }) => <Site key={s.id} s={s} has={there.has(s.id)} language={!language && (!!q || ours(s) || !home.includes(s.language ?? ''))} at={here} pick={pick} />)}
        </Group>
      ))}
      {groups.length === 0 && <Empty look="strip" icon="search" title="No site fits" action={<Button onClick={() => setLook(LOOK)}>Clear the filters</Button>}>Take a filter away, or add the site by its address, a feed or a site file.</Empty>}
    </div>
  );
}

/** The list was never read: movo is getting it right now, or couldn't. */
function NoList({ sites, why, pick, other }: BrowseProps & { sites: SiteView[]; why: string | null }) {
  const there = useThere(), get = useRefresh(), wait = get.isPending || !(why || get.error);
  return (
    <>
      {wait ? <Note title="movo is getting the list of sites" tone="run">This takes a moment. What comes with movo is here already.</Note>
        : <Note tone="need" title="The list of sites isn't here yet" actions={<Button icon="refresh" onClick={() => get.mutate()}>Get it now</Button>}>{problem(get.error) ?? why}</Note>}
      <div className="si-count"><span role="status">{many(sites.length, 'site')} so far</span><Button onClick={other}>It isn't in the list</Button></div>
      <Group>{[...sites].sort((a, b) => compare(a.name, b.name)).map((s) => <Site key={s.id} s={s} has={there.has(s.id)} language at={false} pick={pick} />)}</Group>
    </>
  );
}
