import { useQuery } from '@tanstack/react-query';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { usePerson } from '@/api/client';
import { playTitle, useCarryOn, useSeenTitles } from '@/api/play';
import { useMoving } from '@/api/requests';
import { titleQuery, useDiscover, useMine } from '@/api/titles';
import type { CarryOn, DiscoverRow, DiscoverView } from '@/api/types';
import { called, TASTE } from '@/phone/find/narrow';
import { Best } from './best';
import { Came, carried, Carry, WayCard } from './cards';
import { openGenre, openRow } from './go';
import { featured } from './featured';
import { FIRST_COMES, Lead, QuietWords } from './lead';
import { Cover, FIRST_TEN } from './stage/Cover';
import { GenreArt, useGenreTitles } from './stage/GenreArt';
import { Broken } from './stage/Hold';
import { pt, ROUND, UNDER } from './stage/pt';
import { QuietShelf, Slab } from './stage/Quiet';
import { readiness, titleReady } from './stage/ready';
import { useHushed } from './stage/hush';
import { Room } from './stage/Room';
import { Shelf } from './stage/Shelf';
import { COVER, GENRE, GO, LAST, TOP } from './stage/sizes';
import { Spot } from './stage/Spot';
import { useLeaving } from './stage/Undone';
import { openRequest } from './ways';

/** What somebody half watched is at home, so it is there when the movie database isn't. */
const NOTHING: DiscoverView = { lead: [], rows: [], oldSince: null, popular: [] }, NONE: CarryOn[] = [];

/** The phone's Home for a TV: what the world watches at the top, what somebody has begun as the first row under it. */
export function Home() {
  const hushed = useHushed(), going = useCarryOn(), discover = useDiscover(), begun = !!going.data?.length, d = discover.data ?? (discover.error && begun ? NOTHING : undefined), [shown, show] = useState<{ id: string; over: number }>();
  // The page waits until movo has said what somebody half watched, asked for and got: otherwise those rows would push everything down a moment later
  const mine = useMine(), came = useCameKnown(mine.data?.ready.lines[0]?.titleId), seen = useSeenTitles(), me = usePerson(), said = settled(going) && settled(mine) && settled(seen) && came, ready = useOnce(!!d && said, !!d), onShow = useCallback((id: string, over: number) => show({ id, over }), []);
  const lead = useMemo(() => (d ? featured(d, { viewer: me.role === 'viewer', going: going.data ?? [], seen: seen.data ?? [] }) : []), [d, going.data, seen.data, me.role]), lit = lead.length ? shown?.id ?? lead[0]!.id : null;
  // The rows ask for some forty covers at once, and what is asked for after them waits for all of them. So they come after the title at the top has what it needs, or after a moment without it
  const [rows, setRows] = useState(() => ready && (!lead[0] || readiness(lead[0]) === 'yes'));
  useEffect(() => {
    if (!ready || rows) return;
    let here = true;
    const go = () => { if (here) setRows(true); }, top = lead[0], late = setTimeout(go, 1600);
    let calm: ReturnType<typeof setTimeout> | undefined;
    // Drawing them takes a while too, and the picture at the top is fading in then
    if (!top || readiness(top) === 'yes') go(); else void titleReady(top).then(() => { calm = setTimeout(go, FIRST_COMES); }, go);
    return () => { here = false; clearTimeout(late); clearTimeout(calm); };
  }, [ready]);
  if (!d && discover.error) return <Room title="Home"><Broken error={discover.error} again={() => Promise.all([discover.refetch(), going.refetch()])} /></Room>;
  return (
    <Room star={!d || lead.length > 0} ends={LAST} title={!d || lead.length ? undefined : 'Home'} light={lit} much={0.3} ground={UNDER} over={shown?.over} quiet={d && ready ? undefined : <QuietHome />}>
      {d && <>
        {lead.length > 0 && <Lead of={lead} onShow={onShow} />}
        <Animated.View style={hushed}>{rows ? <Rows of={d} going={going.data ?? NONE} /> : <QuietShelf width={GO.wide} high={GO.high} under={false} />}</Animated.View>
      </>}
    </Room>
  );
}
const settled = (q: { data: unknown; error: unknown }) => q.data !== undefined || q.error !== null;
/** Whether it is known if the newest one that came is still to be said (Came in cards.tsx). */
function useCameKnown(id: string | undefined) {
  const t = useQuery({ ...titleQuery(id ?? ''), enabled: !!id }), p = useQuery({ ...playTitle(id ?? ''), enabled: !!id });
  return !id || (settled(t) && settled(p));
}
/** True from the first moment on that everything is there, and at the latest a while after what matters most is. */
function useOnce(all: boolean, most: boolean) {
  const was = useRef(false), [late, setLate] = useState(false);
  useEffect(() => { if (!most) return; const n = setTimeout(() => setLate(true), 1500); return () => clearTimeout(n); }, [most]);
  if (all || (most && late)) was.current = true;
  return was.current;
}
/** Home before movo has answered. */
const QuietHome = () => (
  <>
    <View style={{ height: pt(TOP.high), paddingBottom: pt(TOP.below), justifyContent: 'flex-end' }}><QuietWords /><View style={{ flexDirection: 'row', gap: pt(TOP.buttons.between), marginTop: pt(TOP.buttons.over) }}><Slab wide={96} high={TOP.buttons.high} round={TOP.buttons.high / 2} /><Slab wide={TOP.buttons.high} high={TOP.buttons.high} round={TOP.buttons.high / 2} /><Slab wide={TOP.buttons.high} high={TOP.buttons.high} round={TOP.buttons.high / 2} /></View></View>
    <QuietShelf width={GO.wide} high={GO.high} under={false} />
  </>
);

/** Every other title at the top lights the page anew. The rows have nothing to do with that: drawing their forty covers again each time held the next picture up for a sixth of a second. */
const Rows = memo(function Rows({ of: d, going }: { of: DiscoverView; going: CarryOn[] }) {
  const gone = useLeaving(), carry = useMemo(() => (gone.size ? going.filter((x) => !gone.has(carried(x.titleId))) : going), [going, gone]), mine = useMine().data, row = (k: string) => d.rows.find((r) => r.key === k), news = row('new'), trending = row('trending'), soon = row('soon'), rest = d.rows.filter((r) => r.key !== 'new' && r.key !== 'soon' && r.key !== 'trending');
  const lines = useMoving([...mine?.moving.lines ?? [], ...mine?.waiting.lines ?? []].sort((a, b) => Number(b.state === 'downloading') - Number(a.state === 'downloading') || b.askedAt.localeCompare(a.askedAt))), came = mine?.ready.lines[0];
  // The whole list from its first place, also with what leads the page: the numbers on the covers are those of the list. An older movo may not have it, and then there are no numbers
  const whole = d.popular.length > 0, week = whole ? d.popular : trending?.titles ?? [], all = (r: DiscoverRow | undefined, name = r?.name) => (r?.more ? () => openRow({ key: r.key, name: name! }) : undefined);
  const stands = useMemo(() => [...d.lead, ...news?.titles ?? [], ...going.map((x) => ({ id: x.titleId }))], [d, going]);
  return (
    <>
      <Shelf moves head="Carry on watching" items={carry} of={(x) => x.titleId} width={GO.wide} high={GO.high}>{(x) => <Carry of={x} />}</Shelf>
      <Came of={came} />
      {news && <Shelf head={news.name} onAll={all(news)} items={news.titles} of={(t) => t.id} width={130}>{(t) => <Cover of={t} plain />}</Shelf>}
      <Best not={stands} />
      <Shelf moves head="On its way" items={lines} of={(r) => r.id} width={340} high={120}>{(r) => <WayCard of={r} onPress={() => openRequest(r.id)} />}</Shelf>
      {d.rows.length > 0 && (
        <>
          {week.length > 0 && <Shelf head={POPULAR} onAll={all(trending, POPULAR)} items={week} of={(t) => t.id} width={130} up={whole ? GENRE.up : undefined}>{(t, i) => <Cover of={t} listed={whole} place={whole && i < FIRST_TEN ? i + 1 : undefined} />}</Shelf>}
          <Genres />
          {soon && <Shelf head={soon.name} onAll={all(soon)} items={soon.titles} of={(t) => t.id} width={130}>{(t) => <Cover of={t} soon />}</Shelf>}
          {rest.map((r) => <Shelf key={r.key} head={r.name} onAll={all(r)} items={r.titles} of={(t) => t.id} width={130}>{(t) => <Cover of={t} />}</Shelf>)}
        </>
      )}
    </>
  );
});
/** As on the phone */
const POPULAR = 'Popular now';
/** The kinds and genres, one press from their list. Pictures as large as covers, as on an Apple TV. */
function Genres() {
  const from = useGenreTitles();
  return <Shelf head="Browse by genre" items={TASTE} of={(g) => g} width={COVER.wide} high={COVER.high} up={GENRE.up}>{(g) => <Spot look="genre" round={pt(ROUND.cover)} label={called(g)} onPress={() => openGenre(g)} style={{ width: pt(COVER.wide) }}><GenreArt of={g} from={from.get(g)} /></Spot>}</Shelf>;
}
