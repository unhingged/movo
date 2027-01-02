import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { ApiProblem, problem, runs, usePerson } from '@/api/client';
import { useNoRoom, useNoRoomFault } from '@/api/downloads';
import { Poster } from '@/kit';
import { mix } from '@/look';
import { setBy, useBy, useMakeRoom, useStock, useTitleList } from '@/phone/downloads/room';
import { countLine, diskCards, footLine, INK, LARGEST, ORDERS, qualityLines, type By, type DiskCard, type PartKey, type TitleLine } from '@/phone/downloads/stock';
import { openPage } from './go';
import { B } from './stage/B';
import { useCard } from './stage/Glow';
import { focusOn, last } from './stage/focus';
import { Bare, Broken } from './stage/Hold';
import { frame } from './stage/keep';
import { Group, Row } from './stage/lists';
import { Note, Two } from './stage/Note';
import { Strip } from './stage/Nothing';
import { C, pt } from './stage/pt';
import { Comes, Late, QuietGroup, Said, Slab } from './stage/Quiet';
import { Block, Calm, Room } from './stage/Room';
import { Seg } from './stage/Seg';
import { openSheet, question, Sheet } from './stage/Sheet';
import { Sign } from './stage/Sign';
import { Spot } from './stage/Spot';
import { useInk, W } from './stage/W';
import { openRequest, Says, Soon, Tick } from './ways';

const Small = ({ id, name }: { id: string; name: string }) => <Poster id={id} title={name} size="s" quiet round={pt(6)} style={{ width: pt(40), height: pt(60) }} />;
const Line = ({ of: t, first }: { of: TitleLine; first?: boolean }) => <Row high={82} first={first} img={<Small id={t.id} name={t.name} />} title={t.name} sub={t.sub} trail={t.size} onPress={() => openPage(t.id)} />;
const QuietDisk = <Slab wide={428} high={352} round={24} />, QuietTitles = <QuietGroup head lines={5} high={75} img={[40, 60, 6]} wide={428} />;

/** How much room there is and what takes it at the left, and at the right what can be done and what takes the most. Every part comes by itself, and says so when it can't. */
export function Storage() {
  const mine = runs(usePerson()), stock = useStock(), { q: list, titles, all } = useTitleList(LARGEST), wait = useNoRoom(mine), fault = useNoRoomFault(mine), s = stock.data;
  if (!mine || (s && !s.disks.some((d) => d.folders.some((f) => f.use === 'movies' || f.use === 'series')))) return <Room deep title="Storage"><Bare icon="folder" title={mine ? 'No folders yet' : 'Only for whoever runs movo'}>{mine ? 'movo needs to know where your movies and series are. Folders are chosen in a browser.' : 'They see here how much room there is.'}</Bare></Room>;
  // Nothing is known, and movo is silent: that is one thing and not two
  if (!s && !all && silent(stock.error) && silent(list.error)) return <Room deep title="Storage"><Broken error={list.error} again={() => Promise.all([stock.refetch(), list.refetch()])} /></Room>;
  // The page begins at Make room, so it waits for the titles. The disks may take longer
  if (!all && !list.error) return <Room deep title="Storage" aside={<Slow top={270} />} quiet={<Two><View>{QuietDisk}</View><View><Slab wide={200} high={33} round={16.5} style={{ marginBottom: pt(26) }} />{QuietTitles}</View></Two>} />;
  const cards = s ? diskCards(s) : [], quality = s ? qualityLines(s) : [], top = titles.slice(0, 5), several = cards.length > 1, some = !!all?.total || !!s?.titles;
  const lines = <Group after={0}>{quality.map((x) => <Row key={x.key} title={x.name} sub={x.sub} trail={x.size} label={`${x.name}, ${x.size}. ${x.sub}`} />)}</Group>;
  const kinds = quality.length > 0 && <View><W size={15.5} high={19} weight="600" accessibilityRole="header" style={{ marginHorizontal: pt(4), marginBottom: pt(several ? 18 : 10) }}>By quality</W>{several ? <Reads label={quality.map((x) => `${x.name}, ${x.size}. ${x.sub}`).join('. ')} round={20}>{lines}</Reads> : lines}</View>;
  return (
    <Room deep title="Storage">
      <Two>
        <View style={{ gap: pt(12) }}>
          {!s && stock.error ? <Fault title="The disks didn't load" what="this" of={stock} /> : <Late ready={!!s} high={352} quiet={QuietDisk}><View style={{ gap: pt(12) }}>
            {cards.map((d) => (several ? <Reads key={d.key} label={d.label}><Disk of={d} /></Reads> : <Disk key={d.key} of={d} />))}
            {/* Under one disk there is room for it. Several are longer than what is beside them */}
            {!several && kinds && <View style={{ marginTop: pt(14) }}>{kinds}</View>}
          </View></Late>}
          {!s && !stock.error && <Slow top={152} />}
        </View>
        <View>
          {some && <Block top style={{ marginBottom: pt(26), flexDirection: 'row' }}><B main min={98} first onPress={openMakeRoom}>Make room</B></Block>}
          {wait.length > 0 && <Group head="Waiting for room" after={26}>{wait.map((r) => <Row key={r.id} high={75} img={<Small id={r.titleId} name={r.titleName} />} title={r.titleName} sub={r.stuck!.text} onPress={() => openRequest(r.id)} />)}</Group>}
          {fault && <Fault title="movo can't say what waits for room" what="your requests" of={fault} />}
          {!all ? <Fault title="The titles didn't load" what="this list" of={list} first={!some} />
            : !all.total ? <Group head="Takes the most"><Row icon="library" title="Nothing here yet" sub="What movo adds shows up here, the largest first." /></Group>
            : <Group head="Takes the most" foot={footLine(all)}>
                {top.map((t) => <Line key={t.id} of={t} />)}
                {all.total > top.length && <Row key="all" title="Show all" trail={`${all.total.toLocaleString('en-US')} titles`} onPress={() => router.push('/storage-all' as never)} />}
              </Group>}
          {several && kinds}
        </View>
      </Two>
    </Room>
  );
}
/** Something to read that can have the focus, so the page can go there. */
const Reads = ({ label, round = 24, children }: { label: string; round?: number; children: ReactNode }) => <Calm><Spot look="shot" round={pt(round)} role="text" label={label} onPress={() => {}}>{children}</Spot></Calm>;
const silent = (e: unknown) => e instanceof ApiProblem && e.code === 'offline';
/** What is still coming says so when it takes long, as on a phone. It lies over the places and not in them: they breathe, and words shouldn't. */
function Slow({ top }: { top: number }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const n = setTimeout(() => setSlow(true), 6000); return () => clearTimeout(n); }, []);
  return slow && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: pt(top), alignItems: 'center' }}><Comes><View accessibilityLiveRegion="polite" style={{ paddingVertical: pt(12), paddingHorizontal: pt(22), borderRadius: pt(24), backgroundColor: C.raise }}><W size={14.5} high={19} weight="600">This takes longer than usual</W></View></Comes></View>;
}
function Fault({ title, what, of: q, first }: { title: string; what: string; of: { error: unknown; refetch: () => unknown }; first?: boolean }) {
  return <Note tone="need" title={title} actions={<B first={first} icon="refresh" onPress={() => void q.refetch()}>Try again</B>}>{silent(q.error) ? "movo didn't answer in time." : `movo answered, but not with ${what}.`}</Note>;
}

/** The same card as on a phone (phone/downloads/Disk.tsx). */
function Disk({ of: d }: { of: DiskCard }) {
  const card = useCard(), c = useInk(), of = (key: PartKey) => mix(C.label, C.card, INK[key]), ink = d.need ? 'need' : 'label';
  return (
    <View accessible accessibilityLabel={[d.label, ...d.parts.map((p) => `${p.name}, ${p.size}`), ...d.folders.map((f) => `${f.path}, ${f.says}`)].join('. ')} style={{ borderRadius: pt(10), backgroundColor: card, padding: pt(18) }}>
      {d.head && <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(8), marginBottom: pt(8) }}><Sign name="disk" size={18} tone="label2" /><W size={11.5} high={15} weight="600" numberOfLines={1} style={{ flex: 1 }}>{d.head}</W>{d.kind && <W size={11.5} high={15} weight="500" tone="label2">{d.kind}</W>}</View>}
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: pt(8) }}>
        {d.icon && <View style={{ alignSelf: 'center' }}><Sign name={d.icon} size={22} color={d.need ? c.need : c.label} bold={2.2} /></View>}
        <W size={d.off ? 20 : 26} high={d.off ? 26 : 32} weight="700" num tone={ink} style={{ letterSpacing: pt(d.off ? -0.4 : -0.52) }}>{d.free}</W>{d.of && <W size={11.5} high={15} weight="500" num tone="label2">{d.of}</W>}
      </View>
      {d.warns && <W size={11.5} high={15} weight="500" tone="need" style={{ marginTop: pt(4) }}>{d.warns}</W>}
      {d.says && <W size={11.5} high={15} weight="500" num tone="label2" style={{ marginTop: pt(4) }}>{d.says}</W>}
      {d.bar.length > 0 && <View style={{ flexDirection: 'row', gap: pt(2), height: pt(14), borderRadius: pt(7), overflow: 'hidden', marginTop: pt(14) }}>{d.bar.map((p) => <View key={p.key} style={{ flexGrow: Math.max(p.at, 0.006), flexBasis: 0, minWidth: pt(3), borderRadius: pt(2), backgroundColor: of(p.key) }} />)}</View>}
      {d.parts.length > 0 && <View style={{ marginTop: pt(14), gap: pt(8) }}>{d.parts.map((p) => (
        <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: pt(10) }}>
          {d.bar.length > 0 && <View style={{ width: pt(12), height: pt(12), borderRadius: pt(4), backgroundColor: of(p.key), ...(p.key === 'free' ? { boxShadow: `inset 0 0 0 ${pt(1)}px rgba(244,245,247,.22)` } : {}) }} />}
          <W size={11.5} high={15} weight="500" style={{ flex: 1 }}>{p.name}</W><W size={11.5} high={15} weight="600" num>{p.size}</W>
        </View>
      ))}</View>}
      <View style={{ marginTop: pt(14), paddingTop: pt(14), gap: pt(8), borderTopWidth: pt(0.5), borderTopColor: C.sep }}>{d.folders.map((f) => (
        <View key={f.path} style={{ flexDirection: 'row', alignItems: 'center', gap: pt(10) }}><Sign name="folder" size={16} tone="label2" /><W size={11.5} high={15} weight="500" style={{ flex: 1 }}>{f.path}</W><W size={11.5} high={15} weight="500" num tone="label2">{f.says}</W></View>
      ))}</View>
    </View>
  );
}

const KINDS: [By['kind'], string][] = [['all', 'All'], ['movie', 'Movies'], ['series', 'Series']];
const useOrders = () => { const old = !!useStock().data?.old; return ORDERS.filter(([k]) => !old || k !== 'oldest'); };
/** Everything in the library by what it takes, one part after the other. */
export function AllTitles() {
  const mine = runs(usePerson()), by = useBy(), { q, titles, all } = useTitleList(by), orders = useOrders(), card = useCard(), said = useRef(by), n = titles.length;
  if (!q.isPlaceholderData) said.current = by;
  if (!mine) return <Room deep title="All titles"><Bare icon="folder" title="Only for whoever runs movo">They see here what takes the most room.</Bare></Room>;
  if (!all && q.error) return <Room deep title="All titles">{silent(q.error) ? <Broken error={q.error} again={() => q.refetch()} /> : <Fault first title="The titles didn't load" what="this list" of={q} />}</Room>;
  return (
    <Room deep title="All titles" aside={!all && <Slow top={270} />} quiet={all ? undefined : <><View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(20), marginBottom: pt(20) }}><Slab wide={314} high={33} round={16.5} /><Said wide={150} /></View><QuietGroup lines={5} high={75} img={[40, 60, 6]} /></>} list={{
      rows: titles, turn: `${by.kind} ${by.sort}`, busy: q.isPlaceholderData, of: (t: TitleLine) => t.id, gap: 0, end: () => { if (q.hasNextPage && !q.isFetchingNextPage && !q.isFetchNextPageError) void q.fetchNextPage(); },
      draw: (t: TitleLine, i: number) => (
        <View>
          {/* A piece of one long card: the ground reaches under its neighbours and is cut off there, because Apple's curve needs all four corners. The row itself isn't cut, it grows when it is chosen */}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}><View style={{ position: 'absolute', left: 0, right: 0, top: pt(i ? -32 : 0), bottom: pt(i < n - 1 ? -32 : 0), borderRadius: pt(10), backgroundColor: card }} /></View>
          {i > 0 && <View pointerEvents="none" style={{ position: 'absolute', left: pt(72), right: 0, top: 0, height: pt(0.5), backgroundColor: C.sep }} />}<Line of={t} />
        </View>
      ),
      after: q.isFetchNextPageError ? <View style={{ marginTop: pt(16) }}><Fault title="The rest didn't load" what="the next titles" of={{ error: q.error, refetch: q.fetchNextPage }} /></View> : null,
    }}>
      {all && <>
        <Block top><View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(20), marginBottom: pt(20) }}>
          <Seg first label="Kind" items={KINDS} value={by.kind} onChange={(kind) => setBy({ kind })} />
          <W size={14.5} high={19} weight="500" tone="label2" num accessibilityLiveRegion="polite" numberOfLines={1} style={{ flex: 1 }}>{countLine(said.current, all)}</W>
          <B icon="filter" onPress={() => openSheet(() => <Orders />)}>{orders.find(([k]) => k === by.sort)?.[1] ?? 'Largest first'}</B>
        </View></Block>
        {!n && <Strip title={said.current.kind === 'series' ? 'No series here' : said.current.kind === 'movie' ? 'No movies here' : 'Nothing here yet'}>What movo adds shows up here, the largest first.</Strip>}
      </>}
    </Room>
  );
}
function Orders() {
  const by = useBy();
  return <Sheet title="Order" close="Done"><Group>{useOrders().map(([k, text]) => <Row key={k} first={by.sort === k} title={text} chosen={by.sort === k} onPress={() => { setBy({ sort: k }); frame.shut(); }} />)}</Group></Sheet>;
}

/** Deletes titles for good, so that a request that waits for room can go on. */
export const openMakeRoom = () => void openSheet(() => <MakeRoom />);
function MakeRoom() {
  const r = useMakeRoom(question, () => frame.shut()), more = useRef<ComponentRef<typeof View>>(null), next = useRef<ComponentRef<typeof View>>(null), [from, ask] = useState(0), n = r.titles.length;
  // The new ones push Show more far down, and the focus with it. Whoever still waits there goes on at the first new one
  useEffect(() => {
    if (!from || n <= from) return;
    const all = [30, 220].map((ms) => setTimeout(() => { if (last.view === more.current) focusOn(next.current); }, ms));
    return () => all.forEach(clearTimeout);
  }, [from, n]);
  return (
    <Sheet title="Make room" close="Cancel" main={{ label: r.ok, busy: r.busy, off: r.off, onPress: () => void r.drop() }}>
      <Says inset={0}>{r.says}</Says>
      {problem(r.error) && <Note tone="fail" title={problem(r.error)!} after={14} />}
      {r.kept && <Note tone="need" title={r.kept.title} after={14}>{r.kept.text}</Note>}
      {!r.q.data ? r.q.error ? <Note tone="fail" title={problem(r.q.error) ?? "movo doesn't answer"} /> : <Soon /> : <>
        {r.free && <W size={14.5} high={19} weight="500" num tone="label2" accessibilityLiveRegion="polite" style={{ marginLeft: pt(1), marginBottom: pt(10), marginTop: pt(-3) }}><W size={14.5} high={19} weight="700" num>{r.free[0]}</W>{r.free[1]}</W>}
        {!!r.which && <W size={11.5} high={15} weight="500" num tone="label2" style={{ marginLeft: pt(1), marginBottom: pt(10) }}>{r.which}</W>}
        <Group foot={r.foot}>
          {r.titles.map((t, i) => <Row key={t.id} ref={from && i === from ? next : undefined} first={!i} high={82} role="checkbox" state={{ checked: t.on }} chevron={false} img={<Small id={t.id} name={t.name} />} title={t.name} sub={t.sub} trail={t.flip ? <Tick round on={t.on} /> : undefined} onPress={t.flip} />)}
          {(r.more || r.broke) && <Row key="more" ref={more} title={r.more?.busy ? 'One moment' : 'Show more'} sub={r.broke ?? undefined} chevron={false} onPress={() => { if (r.more && !r.more.busy) { ask(n); r.more.press(); } }} />}
        </Group>
      </>}
    </Sheet>
  );
}
