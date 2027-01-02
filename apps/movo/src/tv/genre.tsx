import { useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { problem, usePerson } from '@/api/client';
import { EVERYTHING, useLibrary } from '@/api/library';
import { useSeenTitles } from '@/api/play';
import { useFirstOf } from '@/api/themes';
import { useFind } from '@/api/titles';
import type { TitleCard } from '@/api/types';
import { once } from '@/api/once';
import { many } from '@/look';
import { bestFirst, start } from '@/phone/find/narrow';
import { FIRST_COMES, Lead, QuietWords, type Seat } from './lead';
import { InAmong } from './stage/among';
import { B } from './stage/B';
import { Cover } from './stage/Cover';
import { Gather, Lined } from './stage/Gather';
import { lines } from './stage/Grid';
import { Line } from './stage/Line';
import { Broken } from './stage/Hold';
import { UnderName, WallName } from './stage/Named';
import { Strip } from './stage/Nothing';
import { Note } from './stage/Note';
import { pt, UNDER } from './stage/pt';
import { QuietShelf, Slab } from './stage/Quiet';
import { readiness, titleReady } from './stage/ready';
import { Calm, Room } from './stage/Room';
import { Shelf, under, useAbove } from './stage/Shelf';
import { COVER, GENRE_TOP, IN_THE_MIDDLE, TOP, WALL } from './stage/sizes';
import { nameOf, placed, themesOf, topOf, unseenOf } from './themes';

const ACROSS = 6, GAP = 20, /** From the name of the page to the one of the first row, where nothing stands between them */ SPARE = 27, NONE: TitleCard[] = [];
/** So long a page waits for its last rows when it has the first ones. What comes later goes after the others */
const LATE = 1500;

/** A genre, all movies or all series. A page like Home: a few titles over the whole screen, rows by theme, and after them every title there is. */
export function Genre() { const { id = 'all' } = useLocalSearchParams<{ id: string }>(); return <Of key={id} id={id} />; }

const settled = (q: { data: unknown; error: unknown }) => q.data !== undefined || q.error !== null;
interface Named { key: string; name: string; titles: TitleCard[] }
/** What is known about it, and whether that is enough to show it. */
function useThemes(id: string) {
  const by = start(id), me = usePerson(), themes = useMemo(() => themesOf(id), [id]);
  const own = useLibrary({ ...EVERYTHING, kind: (by.kind || 'all') as 'all', genre: by.genre }), seen = useSeenTitles(), asked = useFirstOf(themes), page = own.data?.pages[0], marks = seen.data;
  const here = useMemo(() => (page?.titles ?? []).filter((t) => !t.goneAt).map((t) => t.title), [page]), unseen = useMemo(() => unseenOf(here, marks ?? []), [here, marks]), stamp = asked.map((q) => q.dataUpdatedAt).join(' ');
  const rows = useMemo((): Named[] => [{ key: 'here', name: "Here, and you haven't seen them", titles: unseen }, ...themes.map((t, i) => ({ key: t.key, name: t.name, titles: asked[i]?.data?.titles ?? NONE }))].filter((r) => r.titles.length > 0), [unseen, themes, stamp]);
  // The page comes as a whole. If one answer takes long it comes without it
  const most = settled(own) && settled(seen) && asked.some(settled), [late, setLate] = useState(false), come = useRef(false), order = useRef<string[]>([]);
  useEffect(() => { if (!most) return; const n = setTimeout(() => setLate(true), LATE); return () => clearTimeout(n); }, [most]);
  if (most && (late || asked.every(settled))) come.current = true;
  const ready = come.current;
  if (ready) order.current = placed(order.current, rows.map((r) => r.key));
  const at = order.current, shown = useMemo(() => at.map((k) => rows.find((r) => r.key === k)!), [at, rows]);
  // The titles at the top are those of the first moment: another one in their row would turn the page to somewhere else
  const top = useRef<ReturnType<typeof topOf>>(undefined);
  if (ready) top.current ??= topOf(id, unseen, rows.filter((r) => r.key.startsWith('popular') && (by.kind ? r.name === themes[0]!.name : true)).map((r) => r.titles), { viewer: me.role === 'viewer', begun: new Set((marks ?? []).filter((x) => x.part).map((x) => x.titleId)) });
  // The same ones, with what is known about them by now
  const first = top.current, now = useMemo(() => { const all = new Map(rows.flatMap((r) => r.titles).map((t) => [t.id, t])); return (first ?? []).map((t) => ({ ...t, ...all.get(t.id), hasLettering: true })); }, [first, rows]);
  return { ready, rows: shown, top: now, error: asked.find((q) => q.error)?.error, again: () => { void own.refetch(); asked.forEach((q) => void q.refetch()); } };
}

function Of({ id }: { id: string }) {
  const name = nameOf(id), { ready, rows, top, error, again } = useThemes(id), [shown, show] = useState<{ id: string; over: number }>(), onShow = useCallback((of: string, over: number) => show({ id: of, over }), []), [seat] = useState<Seat>(() => ({ last: '' }));
  const by = start(id), best = bestFirst(by), all = useFind(by, best), pages = all.data?.pages, titles = useMemo(() => once(pages), [pages]), wall = useMemo(() => lines(titles, ACROSS), [titles]), ids = useMemo(() => wall.map((r) => r.map((t) => t.id)), [wall]), more = () => { if (all.hasNextPage && !all.isFetchingNextPage && !all.isFetchNextPageError) void all.fetchNextPage(); };
  // The picture at the top comes first, and the covers after it, as on Home
  const [down, setDown] = useState(false), lit = top.length ? shown?.id ?? top[0]!.id : null, above = useAbove();
  useEffect(() => {
    if (!ready || down) return;
    let here = true, calm: ReturnType<typeof setTimeout> | undefined;
    const go = () => { if (here) setDown(true); }, first = top[0], late = setTimeout(go, 1600);
    if (!first || readiness(first) === 'yes') go(); else void titleReady(first).then(() => { calm = setTimeout(go, FIRST_COMES); }, go);
    return () => { here = false; clearTimeout(late); clearTimeout(calm); };
  }, [ready]);
  const none = ready && !rows.length, lost = error ?? all.error;
  if (none && lost) return <Room deep title={name}><Broken error={lost} again={() => { again(); return all.refetch(); }} /></Room>;
  if (none && pages && !titles.length) return <Room deep title={name}><Strip title="Nothing here yet">The movie database has no titles for this.</Strip></Room>;
  const star = !ready || top.length > 0;
  return (
    <Gather lines={ids} total={pages?.[0]?.total} more={more}><Room star={star} deep title={name} ends={IN_THE_MIDDLE} light={lit ?? rows[0]?.titles[0]?.id} much={star ? 0.3 : undefined} ground={star ? UNDER : undefined} over={shown?.over} quiet={ready ? undefined : <QuietGenre />} list={{
      rows: ready && down ? wall : [], of: (row: TitleCard[]) => row[0]!.id, gap: WALL, end: more,
      after: all.isFetchNextPageError ? <View style={{ marginTop: pt(WALL) }}><Note tone="fail" title="More didn't load" actions={<B onPress={() => void all.fetchNextPage()}>Try again</B>}>{problem(all.error)}</Note></View> : undefined,
      draw: (row: TitleCard[], i) => <UnderName of={i ? undefined : above}><Lined n={i}><Calm at={IN_THE_MIDDLE}><Line block={false} full={row.length === ACROSS} align="flex-start" gap={pt(GAP)}>{row.map((t, k) => <Cover key={t.id} of={t} first={!star && !rows.length && !i && !k} onFocus={i ? undefined : () => under(above, k, COVER.wide + GAP)} />)}</Line></Calm></Lined></UnderName>,
    }}>
      {/* What stands over the wall isn't a part of it */}
      {ready && <InAmong value={null}>
        {top.length > 0 && <Lead of={top} onShow={onShow} as={GENRE_TOP} seat={seat} />}
        {/* Without a picture at the top the first row's name would touch the one of the page */}
        {!star && <View style={{ height: pt(SPARE) }} />}
        {down ? <Rows of={rows} first={!star} /> : <QuietShelf width={COVER.wide} high={COVER.high} under={false} />}
        {down && titles.length > 0 && <WallName of={above}>{`${many(pages![0]!.total, 'title')}, ${best ? 'best rated' : 'most popular'} first`}</WallName>}
      </InAmong>}
    </Room></Gather>
  );
}
/** Every other title at the top lights the page anew, and the rows have nothing to do with that. */
const Rows = memo(function Rows({ of, first }: { of: Named[]; /** The page begins with them: there is no large picture */ first: boolean }) { return of.map((r, i) => <Shelf key={r.key} head={r.name} items={r.titles} of={(t) => t.id} width={COVER.wide}>{(t) => <Cover of={t} plain={r.key === 'here'} first={first && !i && t === r.titles[0]} />}</Shelf>); });

/** Before movo has answered: the places of the words, the buttons and the first covers. */
const QuietGenre = () => (
  <>
    <View style={{ height: pt(GENRE_TOP.high), paddingBottom: pt(TOP.below), justifyContent: 'flex-end' }}><QuietWords /><View style={{ flexDirection: 'row', gap: pt(TOP.buttons.between), marginTop: pt(TOP.buttons.over) }}><Slab wide={96} high={TOP.buttons.high} round={TOP.buttons.high / 2} /><Slab wide={TOP.buttons.high} high={TOP.buttons.high} round={TOP.buttons.high / 2} /><Slab wide={TOP.buttons.high} high={TOP.buttons.high} round={TOP.buttons.high / 2} /></View></View>
    <QuietShelf width={COVER.wide} high={COVER.high} under={false} />
  </>
);
