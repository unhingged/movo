import { memo, useDeferredValue, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { about, ACCESS, credit, host, iconOf, kindOf, problem, useIndexers, useLanguages, useRefresh, useSites } from '@/api/indexers';
import type { SiteListView, SiteView } from '@/api/types';
import { Button, Empty, Field, Group, Load, Note, Pick, Row, Tag } from '@/kit';
import { Icon, many, T, useEdge, type IconName } from '@/look';
import { Chip } from '@/phone/parts/Chip';

/** What somebody looks for in the list. */
export const LOOK = { q: '', language: '', only: [] as string[] };
type Look = typeof LOOK;
const WAYS: Record<string, [text: string, icon: IconName]> = { nothing: ['Nothing to fill in', 'check'], key: ['Key', 'key'], login: ['Name and password', 'lock'], cookie: ['Cookie, on a computer', 'cookie'], check: ['Browser check', 'shield'] };
const CHIPS = [['m', 'Movies'], ['s', 'Series'], ['t', 'Torrents'], ['u', 'Usenet'], ['open', 'Open to everyone'], ['free', 'Free account'], ['members', 'Members only']] as const;
/** Choosing one of these lets go of the others: no site is both. */
const TWINS: Record<string, string[]> = { u: ['t'], t: ['u'], open: ['free', 'members'], free: ['open', 'members'], members: ['open', 'free'] };
const FITS: Record<string, (s: SiteView) => boolean> = { m: (s) => s.movies, s: (s) => s.series, t: (s) => s.protocol === 'torrent', u: (s) => s.protocol === 'usenet', open: (s) => s.access === 'open', free: (s) => s.access === 'free', members: (s) => s.access === 'members' };
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
/** These come with movo, so they are here before the list is. */
const ours = (s: SiteView) => s.id === 'ncore' || s.id === 'archive';

/** A site, and what somebody can type to find it: its name first, then its address, then the words about it. */
const findable = (s: SiteView) => ({ s, name: norm(s.name), at: host(s.address), words: ` ${norm(`${s.text} ${kindOf(s)} ${s.language ?? ''} ${ACCESS[s.access]} ${WAYS[s.way]![0]} ${s.movies ? 'movies' : ''} ${s.series ? 'series' : ''}`)}` });
type Findable = ReturnType<typeof findable>;
const rank = (f: Findable, q: string) => (f.name.startsWith(q) ? 0 : f.name.includes(` ${q}`) || f.name.includes(`(${q}`) ? 1 : f.name.includes(q) ? 2 : f.at.includes(q) ? 3 : f.words.includes(` ${q}`) ? 4 : 9);
/** Hundreds of rows would make every key slow on an old phone. */
const PART = 30;
type Groups = (readonly [head: string, rows: readonly { s: SiteView; at: boolean }[]])[];
/** The first n rows, with the heads above them. */
const first = (groups: Groups, n: number): Groups => groups.map(([head, l], i) => [head, l.slice(0, Math.max(0, n - groups.slice(0, i).reduce((sum, g) => sum + g[1].length, 0)))] as const).filter(([, l]) => l.length > 0);

/** One of hundreds. It is drawn again only when something about it changes. How movo gets in stands under the words: next to them there is no room for it on a phone. */
const Site = memo(function Site({ s, has, language, at, pick }: { s: SiteView; has: boolean; language: boolean; at: boolean; pick: (s: SiteView) => void }) {
  const [text, icon] = s.nameOnly ? ['By its address', 'lock'] as const : WAYS[s.checks ? 'check' : s.way]!, not = !has && !!s.notReady && !s.nameOnly, words = s.notReady ?? `${at ? `${host(s.address)}. ` : ''}${about(s, language)}`;
  return <Row icon={iconOf(s)} title={s.name} label={[s.name, words, has ? 'Added' : not ? 'Not yet' : text].join(', ')} onPress={has || not ? undefined : () => pick(s)}
    sub={<View style={{ gap: 5 }}><T kind="small" tone="label2">{words}</T>{has || not ? <View style={{ flexDirection: 'row' }}><Tag tone={has ? 'ready' : undefined} icon={has ? 'check' : undefined}>{has ? 'Added' : 'Not yet'}</Tag></View> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Icon name={icon} size={14} tone="label2" /><T kind="small" tone="label2" style={{ flexShrink: 1 }}>{text}</T></View>}</View>} />;
});

interface BrowseProps { look: Look; setLook: (l: Look) => void; pick: (s: SiteView) => void; other: () => void }
/** Every site movo knows. */
export const Browse = (p: BrowseProps) => <Load of={useSites()}>{({ sites, names, list }) => (list && !list.at ? <NoList {...p} sites={sites} why={list.problem} /> : <Known {...p} sites={sites} names={names} list={list} />)}</Load>;

const useThere = () => { const all = useIndexers().data; return useMemo(() => new Set(all?.map((x) => x.site.id)), [all]); };
const Count = ({ children, other }: { children: string; other: () => void }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginLeft: 4, marginBottom: 12 }}><T num tone="label2" accessibilityLiveRegion="polite">{children}</T><Button onPress={other}>It isn't in the list</Button></View>;

function Known({ sites, names, list, look, setLook, pick, other }: BrowseProps & { sites: SiteView[]; names: SiteView[]; list: SiteListView | null }) {
  const there = useThere(), accepted = useLanguages().data, edge = useEdge(), [show, setShow] = useState(PART), { language, only } = look, q = norm(useDeferredValue(look.q)), set = (more: Partial<Look>) => { setLook({ ...look, ...more }); setShow(PART); };
  // The household's own language comes before English
  const home = useMemo(() => [...accepted ?? ['English']].sort((a, b) => Number(a === 'English') - Number(b === 'English')), [accepted]);
  const all = useMemo(() => sites.map(findable).sort((a, b) => Number(ours(b.s)) - Number(ours(a.s)) || Number(!!a.s.notReady) - Number(!!b.s.notReady) || a.name.localeCompare(b.name)), [sites]);
  const menu = useMemo(() => {
    const count = new Map<string, number>();
    for (const { language: l } of sites) if (l) count.set(l, (count.get(l) ?? 0) + 1);
    return [...home.filter((l) => count.has(l)), ...[...count.keys()].filter((l) => !home.includes(l)).sort()].map((l): [string, string] => [l, `${l} (${count.get(l)})`]);
  }, [sites, home]);
  const found = useMemo(() => {
    const own = (f: Findable) => { const i = home.indexOf(f.s.language ?? ''); return i < 0 ? 9 : i; }, fits = all.filter(({ s }) => (!language || s.language === language) && only.every((k) => FITS[k]!(s)));
    if (!q) return fits.map(({ s }) => ({ s, at: false }));
    // Two letters mean a name or an address. The words about a site count from three on, or when nothing else fits
    const by = fits.map((f) => ({ s: f.s, r: rank(f, q), own: own(f) })).filter((x) => x.r < 9), near = by.filter((x) => x.r < 4);
    return (q.length < 3 && near.length ? near : by).sort((a, b) => a.r - b.r || a.own - b.own).map(({ s, r }) => ({ s, at: r === 3 }));
  }, [all, home, q, language, only]);
  const known = useMemo(() => (q && !language && !only.length ? names.map(findable).filter((f) => rank(f, q) < 2).map(({ s }) => ({ s, at: false })) : []), [names, q, language, only]);
  const groups = useMemo((): Groups => (q || language ? [['', [...found, ...known]] as const] : [
    ['Built into movo', found.filter(({ s }) => ours(s))] as const,
    ...home.map((l) => [`In ${l}`, found.filter(({ s }) => s.language === l && !ours(s))] as const),
    ['In other languages', found.filter(({ s }) => !home.includes(s.language ?? '') && !ours(s))] as const,
  ]).filter(([, l]) => l.length > 0), [found, known, home, q, language]);
  const total = groups.reduce((n, [, l]) => n + l.length, 0), flip = (k: string) => set({ only: only.includes(k) ? only.filter((x) => x !== k) : [...only.filter((x) => !TWINS[k]?.includes(x)), k] });
  /** The key at the bottom of the keyboard takes the first one that was found. */
  const top = () => { const s = q && groups[0]?.[1][0]?.s; if (s && !there.has(s.id) && (!s.notReady || s.nameOnly)) pick(s); };
  return (
    <>
      <Field label="Find a site" value={look.q} onChange={(v) => set({ q: v })} hint="Name, address, or what you look for" go="search" onGo={top} />
      <View style={{ marginBottom: 12 }}><T kind="strong" style={{ marginBottom: 7 }}>Language</T><Pick wide label="Language" value={language} items={[['', 'Any language'], ...menu]} onChange={(l) => set({ language: l })} /></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel="Show only" style={{ marginHorizontal: -edge, marginBottom: 12 }} contentContainerStyle={{ gap: 6, paddingHorizontal: edge }}>{CHIPS.map(([k, text]) => <Chip key={k} small on={only.includes(k)} onPress={() => flip(k)}>{text}</Chip>)}</ScrollView>
      <Count other={other}>{found.length === all.length ? many(all.length, 'site') : `${found.length} of ${all.length} sites`}</Count>
      {!!list?.at && <T kind="tiny" tone="label2" style={{ marginHorizontal: 4, marginBottom: 18 }}>{`List of ${new Date(list.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}. ${credit(list)}`}</T>}
      {first(groups, show).map(([head, l]) => <Group key={head} head={groups.length > 1 ? head : undefined}>{l.map(({ s, at }) => <Site key={s.id} s={s} has={there.has(s.id)} language={!language && (!!q || ours(s) || !home.includes(s.language ?? ''))} at={at} pick={pick} />)}</Group>)}
      {!total && <Empty look="strip" icon="search" title="No site fits" action={<Button onPress={() => set(LOOK)}>Clear the filters</Button>}>Take a filter away, or add the site by its address or a feed.</Empty>}
      {total > show && <Button wide onPress={() => setShow(show + 100)} style={{ marginBottom: 18 }}>Show more</Button>}
    </>
  );
}

/** The list was never read: movo is getting it right now, or couldn't. */
function NoList({ sites, why, pick, other }: BrowseProps & { sites: SiteView[]; why: string | null }) {
  const there = useThere(), get = useRefresh(), wait = get.isPending || !(why || get.error);
  return (
    <>
      {wait ? <Note tone="run" title="movo is getting the list of sites">This takes a moment. What comes with movo is here already.</Note>
        : <Note tone="need" title="The list of sites isn't here yet" actions={<Button icon="refresh" onPress={() => get.mutate()}>Get it now</Button>}>{problem(get.error) ?? why ?? undefined}</Note>}
      <Count other={other}>{`${many(sites.length, 'site')} so far`}</Count>
      <Group>{[...sites].sort((a, b) => a.name.localeCompare(b.name)).map((s) => <Site key={s.id} s={s} has={there.has(s.id)} language at={false} pick={pick} />)}</Group>
    </>
  );
}
