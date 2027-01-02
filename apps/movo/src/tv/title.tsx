/* The page of a film or a series, after prototype/title/tv.js. The picture stays behind all of it, and the page goes by over it: the top with the buttons, the episodes, trailers and extras, more like it, the people, the copy, the story and information.
   What stands where: top.tsx, seasons.tsx, clips.tsx, folk.tsx, below.tsx. What opens over it: menus.tsx, ways.tsx. */
import { router } from 'expo-router';
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { ApiProblem } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { cardOf, peopleOf, useLike, useTitleView } from '@/api/titles';
import type { TitleView } from '@/api/types';
import { held } from '@/phone/find/answer';
import { useSpecs } from '@/phone/find/facts';
import { End, Sources, Yours } from './below';
import { Clips } from './clips';
import { clipRows } from './facts';
import { Folk } from './folk';
import { Seasons, QuietSeasons } from './seasons';
import { B } from './stage/B';
import { Cover } from './stage/Cover';
import { Bare, Broken } from './stage/Hold';
import { focusOn } from './stage/focus';
import { InRoom, RoomState } from './stage/keep';
import { Plates } from './stage/Plate';
import { HIGH, pt, SIDE } from './stage/pt';
import { seasonOf } from './stage/ready';
import { OnDark, Quiet, Slab, Whole } from './stage/Quiet';
import { Block, Leads, Room } from './stage/Room';
import { Names, Shelf } from './stage/Shelf';
import { Moving, Silent, SilentFilm, SilentOver } from './stage/silent';
import { CLIP, ROW, TITLE } from './stage/sizes';
import { Behind, usePageLight } from './stage/Star';
import { useWithin } from './stage/Step';
import { Upward } from './stage/Spot';
import { Way } from './stage/Way';
import { Top, type Known, type Place } from './top';

/** card: it lies in the window of a large card, which has the picture already (large.tsx). part: how much of it is there. 1 its words and buttons, 2 the first row too, which looks in under them, and one more row with each number up to ALL. */
export function TitlePage({ id, season, card: lies, onHome = () => router.dismissTo('/') }: { id: string; season?: number; card?: { state: RoomState; far: SharedValue<number>; part?: number; /** Somebody is on their way to a row that isn't there yet */ more?: () => void }; onHome?: () => void }) {
  const q = useTitleView(id), t = q.data, card = useMemo(() => cardOf(id), [id]), known: Known = t ?? card ?? { id, name: '', hasPoster: true, hasBackdrop: true, hasLettering: true }, [late] = useState(!t), [main, setMain] = useState<Place>(null), /** Only for an Android TV: somebody is down in the rows, and not at the buttons. A menu that lies over it changes nothing about that */ [low, setLow] = useState(false), top = <Top of={t} known={known} steps={TITLE.looks - TITLE.stop[known.kind === 'series' ? 'series' : 'movie']} onMain={setMain} />;
  // In a large card the card has the film. Here the page has its own, and nothing of it while movo has none
  const [room] = useState(() => lies?.state ?? new RoomState(true)), [silent] = useState(() => (lies ? null : new Silent())), has = !!t?.glimpse, runs = useMemo(() => (silent && has ? { film: silent.film, silent } : null), [silent, has]);
  if (q.error && !t) return <Room deep card={lies} title={card?.name ?? 'Title'}>{q.error instanceof ApiProblem && q.error.code === 'missing' ? <Bare icon="film" title="This title is gone" action={<B first onPress={onHome}>Go to Home</B>}>It may have been removed from the movie database.</Bare> : <Broken error={q.error} again={() => q.refetch()} />}</Room>;
  const stop = TITLE.stop[known.kind === 'series' ? 'series' : 'movie'], steps = TITLE.looks - stop;
  const all = <>
      {DROID ? <View collapsable={false} onFocus={() => setLow(false)}>{top}</View> : top}
      <Named id={id}>{t ? <Whole late={late}><Below of={t} typed={season} main={main} stop={stop} part={lies?.part} more={lies?.more} low={low} onLow={DROID ? setLow : undefined} /></Whole> : <Quiet page><QuietBelow series={known.kind === 'series'} /></Quiet>}</Named>
  </>;
  return (
    <Room star deep card={lies} state={room} words={silent?.words} light={id} much={1} ends={40} steps={steps} behind={silent ? (far) => <Behind of={known} far={far} words={silent.words} runs={silent.film} film={<SilentFilm of={id} has={has} room={room} silent={silent} far={far} />} /> : undefined} aside={silent && has ? <SilentOver silent={silent} room={room} /> : undefined}>
      {silent ? <Moving value={runs}>{all}</Moving> : all}
    </Room>
  );
}

/** The names of the rows lie on the soft picture, and a bright one needs them whiter. */
function Named({ id, children }: { id: string; children: ReactNode }) { const { names, plates } = usePageLight(id); return <Names value={Math.max(NAMES, names)}><Plates value={plates}>{children}</Plates></Names>; }
const NAMES = 0.6;

/** Its place before movo has said what stands there: only what looks in below the buttons. */
const QuietBelow = ({ series }: { series: boolean }) => (series ? <QuietSeasons /> : <Places wide={CLIP.wide} high={CLIP.high} />);
const Places = ({ wide, high }: { wide: number; high: number }) => <OnDark value="rgba(255,255,255,.12)"><View style={{ flexDirection: 'row', gap: pt(20), marginRight: -SIDE, overflow: 'hidden' }}>{[0, 1, 2, 3, 4, 5, 6].map((i) => <Slab key={i} wide={wide} high={high} round={10} />)}</View></OnDark>;

const DROID = Platform.OS === 'android';
/** The rows in the order of the Apple TV app, where a movie says how to watch it before who is in it, and a series after that. What comes first is where somebody gets to from the buttons. */
const ROWS = { series: ['eps', 'trailers', 'extras', 'like', 'folk', 'copy', 'end'], movie: ['trailers', 'extras', 'like', 'copy', 'folk', 'end'] } as const, ORDER = ROWS.series;
/** A page with all of its rows: the top, and each of these. */
export const ALL = 1 + ORDER.length;
type Part = (typeof ORDER)[number];
/** Each row on its own: when one more comes, or the page asks for more, the others aren't drawn again. */
const Eps = memo(Seasons), Pieces = memo(Clips), People = memo(Folk), Alike = memo(Like), Mine = memo(Yours), Rest = memo(End), From = memo(Sources);
/** main: the large button. From the first row it is always the way back up. stop: where the pictures of the first row stand after the first step down. part: a large card draws it piece by piece: 1 nothing of this yet, 2 the first row, which looks into the card, and then row by row. */
function Below({ of: t, typed, main, stop, part = ALL, more, low, onLow }: { of: TitleView; typed?: number; main: Place; stop: number; part?: number; more?: () => void; low: boolean; onLow?: (is: boolean) => void }) {
  const p = usePlayTitle(t.id, held(t)).data, [picked, setPicked] = useState<number>(), has = (n?: number) => n != null && t.seasons.some((s) => s.number === n), season = picked ?? (has(typed) ? typed! : seasonOf(t, p));
  const eps = t.kind === 'series' && t.seasons.length > 0, folk = peopleOf(t).length > 0, specs = useSpecs(t), alike = useLike(t.id), clips = useMemo(() => clipRows(t), [t]), is: Record<Part, boolean> = { eps, trailers: !!clips.trailers, extras: !!clips.extras, folk, copy: !!specs, /* Its place is kept free until movo has answered */ like: alike.isPending || !!alike.data?.length, end: true }, order = ROWS[t.kind], first = order.find((k) => is[k])!, above = ABOVE[first], inside = useWithin(), [at, put] = useState<Partial<Record<Part, Place>>>({});
  const room = useContext(InRoom), wants = useRef(false);
  const hands = useMemo(() => Object.fromEntries(ORDER.map((k) => [k, (v: Place) => { put((was) => (was[k] === v ? was : { ...was, [k]: v })); /* Somebody pressed Down for it already */ if (v && wants.current) { wants.current = false; requestAnimationFrame(() => requestAnimationFrame(() => focusOn(v))); } }])) as Record<Part, (v: Place) => void>, []), begin = order.map((k) => at[k as Part]).find(Boolean) ?? null, pick = useCallback((n: number) => setPicked(n), []);
  // The first one that is there stands under the lettering after the first step. It looks in below the buttons, so it is drawn at once, also in a card
  let rows = 1; const row = (key: Part) => is[key] && ++rows <= part && <Leads key={key} value={key === first ? stop : 0}><Upward value={DROID && key === first ? main : null}>{what[key]()}</Upward></Leads>;
  const short = part > 1 && part < 1 + order.filter((k) => is[k]).length;
  const what: Record<Part, () => ReactNode> = {
    eps: () => <Eps of={t} season={season} onSeason={pick} begin={hands.eps} lower={DROID ? low : undefined} />,
    trailers: () => clips.trailers && <Pieces head={clips.trailers.head} of={clips.trailers.clips} begin={hands.trailers} />,
    extras: () => clips.extras && <Pieces head={clips.extras.head} of={clips.extras.clips} begin={hands.extras} />,
    like: () => <Alike of={t} begin={hands.like} card={!!more} />,
    folk: () => <People of={t} begin={hands.folk} />,
    copy: () => <Mine of={t} begin={hands.copy} />,
    end: () => <Rest of={t} begin={hands.end} />,
  };
  useEffect(() => { if (!room || !short) return; room.comes = () => { wants.current = true; more?.(); return true; }; return () => { room.comes = null; }; }, [room, short, more]);
  return (
    <View collapsable={false} onFocus={() => { wants.current = false; inside.onFocus(); onLow?.(true); }} onBlur={inside.onBlur}>
      {order.map(row)}
      {rows <= part ? <From of={t} /> : /* The rest is still to come. The TV works out how far it scrolls when somebody presses, and on a page that is too short it would stop on the way */ part > 1 && <View style={{ height: pt(HIGH) }} />}
      {/* Down from the buttons is what comes next: the next episode and not the seasons over it. Up from the first row is the large button. The strips lie over the page: what something else covers, the focus never finds. An Android TV wants them between where one is and where one goes, and the seasons know their own ways there */}
      <Way to={inside.on || (DROID && eps) ? null : begin} style={{ position: 'absolute', left: -SIDE, right: -SIDE, top: pt(DROID ? above - 9 : -9), height: pt(4) }} />
      <Way to={inside.on && !DROID ? main : null} style={{ position: 'absolute', left: -SIDE, right: -SIDE, top: pt(-9 - above), height: pt(4) }} />
    </View>
  );
}
function Like({ of: t, begin, card }: { of: TitleView; begin: (v: Place) => void; card: boolean }) {
  const like = useLike(t.id);
  if (like.isPending) return <Block pictures={{ above: NAMED, high: 195 }} style={{ marginBottom: pt(ROW.after) }}><View style={{ height: pt(NAMED) }} /><Quiet style={{ height: pt(195) }}><Places wide={130} high={195} /></Quiet></Block>;
  return <Shelf head="More like this" items={like.data ?? []} of={(x) => x.id} width={130} halves={card ? 4 : undefined}>{(x, i) => <Cover ref={i ? undefined : begin} of={x} />}</Shelf>;
}
/** How far over its pictures the first row begins: the line of seasons, or a name. */
const NAMED = ROW.line + ROW.over, ABOVE: Record<Part, number> = { eps: 48, trailers: NAMED, extras: NAMED, folk: NAMED, like: NAMED, copy: NAMED, end: NAMED };
