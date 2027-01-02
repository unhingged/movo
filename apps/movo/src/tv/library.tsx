import { router } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useAsks } from '@/api/asks';
import { passes, runs, usePerson } from '@/api/client';
import { EVERYTHING, useCatalogue, useFolders, useGaps, useLibrary, useScan, type Shown } from '@/api/library';
import { useSeenTitles } from '@/api/play';
import { useDiscover, useMine } from '@/api/titles';
import type { LibraryTitle, LibraryView, TitleSeen } from '@/api/types';
import { Poster } from '@/kit';
import { useSwap } from '@/kit/swap';
import { many } from '@/look';
import { under as about } from '@/phone/find/facts';
import { wanted, type Want } from '@/phone/find/wanted';
import { way } from '@/phone/find/words';
import { coverSays, headSays, show, SORTS, useShown } from '@/phone/parts/shown';
import { answered } from './facts';
import { openChecks, openPage } from './go';
import { AskFor } from './hits';
import { emptySays, filterAloud, filtered, filterSays } from './sifted';
import { B } from './stage/B';
import { lineOf, LongSpot, Says as State, Seen } from './stage/Cover';
import { Grid, lines } from './stage/Grid';
import { Broken } from './stage/Hold';
import { Gather, Lined } from './stage/Gather';
import { Apart, Kind, KindNote, Kinds } from './stage/Kinds';
import { Beside, Line } from './stage/Line';
import { UnderName, WallName } from './stage/Named';
import { Plain } from './stage/Nothing';
import { Item, openPop, Rule, then } from './stage/Pop';
import { C, HIGH, pt, ROUND, SIDE } from './stage/pt';
import { Comes, Fold, QuietCovers, Said } from './stage/Quiet';
import { Calm, Room } from './stage/Room';
import { under, useAbove } from './stage/Shelf';
import type { SignName } from './stage/Sign';
import { COVER, LIBRARY, ROW, WALL } from './stage/sizes';
import { Lower, Spot } from './stage/Spot';
import { Title, W } from './stage/W';

const L = LIBRARY, ACROSS = L.across, WIDE = pt(L.cover), BESIDE = { marginLeft: pt(L.from) - SIDE }, ROUNDED = pt(ROUND.cover), /** The middle of the line somebody is in stands in the middle of the screen */ MIDDLE = (HIGH - L.cover * 1.5) / 2;
const KINDS: [Shown['kind'], string, SignName][] = [['all', 'All', 'grid'], ['movie', 'Movies', 'film'], ['series', 'Series', 'tv']];

/** Everything that is here, five covers side by side, and at the left what they are narrowed down by. After that comes what isn't here yet. */
export function Library() {
  const by = useShown(), asked = { ...by, q: '' }, q = useLibrary(asked), pages = q.data?.pages, first = pages?.[0], marks = useSeenTitles().data, seen = useMemo(() => new Map(marks?.map((m) => [m.titleId, m])), [marks]);
  // What the covers belong to. While the next ones are on their way it is still what was there before
  const now = useRef(''), shown = (now.current = q.isPlaceholderData ? now.current : JSON.stringify(by));
  const above = useAbove(), some = filtered(by), titles = useMemo(() => pages?.flatMap((p) => p.titles) ?? [], [pages]), rows = useMemo(() => lines(titles, ACROSS), [titles]), ids = useMemo(() => rows.map((r) => r.map((t) => t.title.id)), [rows]), more = () => { if (q.hasNextPage && !q.isFetchingNextPage && !(q.isFetchNextPageError && passes(q.error))) void q.fetchNextPage(); };
  // One page for all of it, so the list stays and keeps the focus whatever is found. It stands beside the covers, so Left from the first one leads into it
  return (
    <Beside value><Gather lines={ids} total={first?.total} more={more}><Room light={first?.newest} ends={some && titles.length ? MIDDLE : undefined} aside={<Narrows by={by} first={first} />} quiet={first || q.error ? undefined : <QuietLibrary />} list={{
      rows, turn: JSON.stringify(by), busy: q.isPlaceholderData, of: (row: LibraryTitle[]) => row[0]!.title.id, gap: WALL, end: more,
      draw: (row: LibraryTitle[], i) => <View style={BESIDE}><UnderName of={i ? undefined : above}><Lined n={i}><Calm at={MIDDLE}><Line block={false} full={row.length === ACROSS} align="flex-start" gap={pt(L.gap)}>{row.map((t, k) => <OnShelf key={t.title.id} of={t} by={by} seen={seen.get(t.title.id)} onFocus={i ? undefined : () => under(above, k, L.cover + L.gap)} />)}</Line></Calm></Lined></UnderName></View>,
      after: !first ? null : <View style={BESIDE}>{by.subtitles && first.total ? <W size={11.5} high={15} weight="500" tone="label2" center style={{ paddingVertical: pt(20) }}>movo looks for these by itself. There is nothing for you to do.</W> : !some && !q.hasNextPage ? <Wants kind={by.kind} /> : null}</View>,
    }}>
      <Apart of={shown} />
      {!first ? q.error && <View style={[BESIDE, { marginRight: -SIDE }]}><Broken error={q.error} again={() => q.refetch()} /></View>
        : titles.length ? <><View style={[BESIDE, { position: 'absolute', left: 0, right: 0, top: pt(L.says - ABOVE) }]}><WallName of={above}>{headSays(first, asked)}</WallName></View><View style={{ height: pt(L.top - ABOVE) }} /></>
        : <Nothing by={by} busy={q.isPlaceholderData} />}
    </Room></Gather></Beside>
  );
}
/** So far down a page with a menu begins (Room.tsx) */
const ABOVE = 76;
/** What it looks like before movo has answered. The list at the left is there already. */
const QuietLibrary = () => <View style={BESIDE}><Said wide={170} high={ROW.line} style={{ position: 'absolute', top: pt(L.says - ABOVE) }} /><View style={{ height: pt(L.top - ABOVE) }} /><QuietCovers columns={ACROSS} width={L.cover} gap={L.gap} down={WALL} foot={false} /></View>;
/** Covers are a little smaller here than in a row (COVER), with everything on them. */
const SMALLER = { transform: [{ scale: L.cover / COVER.wide }], transformOrigin: 'left top' } as const;
function OnShelf({ of: t, by, seen, onFocus }: { of: LibraryTitle; by: Shown; seen: TitleSeen | undefined; onFocus?: () => void }) {
  const [tag, aloud] = coverSays(t, by), it = t.title;
  return (
    <View style={{ width: WIDE, height: WIDE * 1.5 }}>
      <LongSpot of={it} opens={it.id} onFocus={onFocus} label={[it.name, aloud, seen && (seen.watched ? 'watched' : 'half watched')].filter(Boolean).join(', ')} onPress={() => openPage(it.id)} line={lineOf(it, tag || null)} style={SMALLER}
        picture={(round, past) => <Poster id={it.id} title={it.name} quiet none={!it.hasPoster} round={round} style={{ width: pt(COVER.wide) + 2 * past }} />}>
        {/* What is unusual about it. In the chosen one it stands in the line */}
        {(on) => <><Seen id={it.id} lit={on} />{!!tag && !on && <View style={{ position: 'absolute', left: pt(6), bottom: pt(seen?.part ? 18 : 6), maxWidth: pt(seen?.watched ? 88 : 118), borderRadius: pt(11), paddingHorizontal: pt(8), paddingVertical: pt(2), backgroundColor: 'rgba(8,9,11,.82)' }}><W size={12} high={17} weight="600" num numberOfLines={2} style={{ color: '#fff' }}>{tag}</W></View>}</>}
      </LongSpot>
    </View>
  );
}

/** The list at the left: which kind, then the order and what is left out, and last what waits for an answer. Every press counts at once. */
function Narrows({ by, first }: { by: Shown; first: LibraryView | undefined }) {
  const admin = runs(usePerson()), files = useAsks().files?.files ?? 0, sort = useRef<ComponentRef<typeof View>>(null), filter = useRef<ComponentRef<typeof View>>(null), any = filtered(by) || !!first?.total, order = SORTS.find(([k]) => k === by.sort)![1];
  return (
    <Kinds label="Library">
      {KINDS.map(([k, name, icon], i) => <Kind key={k} at={i} role="tab" icon={icon} title={name} on={by.kind === k} first={by.kind === k} onPress={() => show({ kind: k })} />)}
      {any && <>
        <Kind ref={sort} at={4} icon="updown" title={order} label={`Sort: ${order}`} onPress={() => openPop(() => sort.current, () => <Sorts />, 0, true)} />
        <Kind ref={filter} at={5} icon="filter" title={filterSays(by)} label={filterAloud(by)} on={filtered(by) || undefined} onPress={() => openPop(() => filter.current, () => <Filters />, 0, true)} />
      </>}
      {files > 0 && <Kind at={any ? 7 : 4} icon="eye" title="Not sure about" count={files} label={`${many(files, 'file')} movo isn't sure about. Answer`} onPress={() => openChecks('library')} />}
      {admin && !!first?.total && <Reading at={files > 0 ? 8 : 7} />}
    </Kinds>
  );
}
function Sorts() {
  const by = useShown(), admin = runs(usePerson());
  return SORTS.filter(([k]) => admin || k !== 'size').map(([k, text]) => <Item key={k} first={by.sort === k} title={text} on={by.sort === k} onPress={then(() => show({ sort: k }))} />);
}
/** A switch stays where it is. A genre is one of several, so with it the menu has done its work. */
function Filters() {
  const by = useShown(), admin = runs(usePerson()), first = useLibrary({ ...by, q: '' }).data?.pages[0], [all] = useState(() => filtered(by)), genres = first?.genres ?? [], [lacking] = useState(() => by.subtitles || !!first?.lacking);
  return (
    <>
      {all && <><Item first title="Show everything" icon="undo" onPress={then(() => show({ ...EVERYTHING, kind: by.kind, sort: by.sort }))} /><Rule /></>}
      <Item first={!all} title="Not complete" sub="Only series with something missing" on={by.gaps} toggle onPress={() => show({ gaps: !by.gaps })} />
      {lacking && <Item title="Subtitles missing" sub={`In a language ${admin ? 'somebody here reads' : 'you read'}`} on={by.subtitles} toggle onPress={() => show({ subtitles: !by.subtitles })} />}
      {genres.length > 0 && <><Rule /><Item title="All genres" on={!by.genre} onPress={then(() => show({ genre: '' }))} />{genres.map((g) => <Item key={g} title={g} on={by.genre === g} onPress={then(() => show({ genre: g }))} />)}</>}
    </>
  );
}
/** Only while there is something to say: it is reading, or it had to stop. */
function Reading({ at }: { at: number }) {
  const s = useScan().data, key = useCatalogue().data?.state;
  if (!s?.waiting || !(s.problem || s.running)) return null;
  return s.problem ? <KindNote at={at} need title={`${many(s.waiting, 'file')} still ${s.waiting === 1 ? 'has' : 'have'} no title`}>{key === 'missing' ? 'movo needs a key for the movie database. Add one in a browser, under Settings.' : s.problem}</KindNote> : <KindNote at={at} title="Reading your folders">{`${many(s.waiting, 'file')} to go. You can carry on meanwhile.`}</KindNote>;
}

/** The part for what isn't here, after everything that is. */
function Wants({ kind }: { kind: Shown['kind'] }) {
  const gaps = useGaps(true), popular = useDiscover(true), admin = runs(usePerson());
  // Both or neither, so nothing moves under the focus. Without the movie database there are still the missing seasons
  const known = answered(gaps) && answered(popular), all = !known ? [] : wanted(gaps.data?.titles ?? [], popular.data?.popular ?? [], kind, 2 * ACROSS);
  // Another filter: these go, and then the others come
  const [shown, swaps] = useSwap(kind, all);
  return <Fold open={shown.length > 0}><View style={{ marginTop: pt(34) }}><NotHere admin={admin} /><Animated.View style={swaps}><Grid items={shown} of={(w) => w.title.id} n={ACROSS} rows={20} cards>{(w) => <Wanted of={w} />}</Grid></Animated.View></View></Fold>;
}
function NotHere({ admin }: { admin: boolean }) {
  const me = usePerson(), boss = useMine().data?.boss ?? 'whoever runs movo';
  const text = admin ? 'Press Get, and movo looks for it right away.' : me.role === 'viewer' ? `Tell ${boss} if you want one of them.` : !me.skipsApproval ? `Ask, and ${boss} decides. You hear when it's here.` : "Ask, and you hear when it's here.";
  return <View style={{ borderTopWidth: pt(0.5), borderTopColor: C.sep, paddingTop: pt(26), marginBottom: pt(16) }}><Title size={19} high={23} tight={-0.034} accessibilityRole="header">Not here yet</Title><W size={14.5} high={19} weight="500" tone="label2" style={{ marginTop: pt(4) }}>{text}</W></View>;
}
function Wanted({ of: w }: { of: Want }) {
  const { title: t, season } = w, s = way(t.standing), what = about(w);
  return (
    <View style={{ width: WIDE }}>
      <Spot look="cover" round={ROUNDED} label={[t.name, what, s?.text ?? 'Not here yet'].filter(Boolean).join(', ')} hint="Opens its page" opens={t.id} onPress={() => openPage(t.id)}
        under={(on) => <Lower on={on} by={9}><W size={12.5} high={16} weight="600" numberOfLines={1} style={{ marginTop: pt(8), color: on ? '#fff' : C.label }}>{t.name}</W><W size={11.5} high={15} weight="500" tone="label2" num numberOfLines={1}>{what || ' '}</W></Lower>}>
        <Poster id={t.id} title={t.name} quiet none={!t.hasPoster} round={ROUNDED} style={{ width: WIDE }} />
      </Spot>
      <View style={{ height: pt(42), marginTop: pt(10), justifyContent: 'center' }}>{s ? <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><State of={s} icon={15} bold={2.5} gap={5} /></View> : <AskFor of={t} season={season} high={42} size={16} wide />}</View>
    </View>
  );
}

/** Nothing is here, or nothing fits: two lines in the middle of what is free, and what one can do under them. They fill the screen, and what isn't here yet comes after that. */
function Nothing({ by, busy }: { by: Shown; /** Another answer is on its way */ busy: boolean }) {
  const admin = runs(usePerson()), folders = useFolders().data, scan = useScan().data, key = useCatalogue().data?.state, says = emptySays(by, { admin, folders: folders?.length }, scan && { ...scan, key: key !== 'missing' });
  return <Comes key={says.title}><Plain above={ABOVE} busy={busy} title={says.title} action={says.does === 'all' ? <B onPress={() => show({ ...EVERYTHING, kind: by.kind, sort: by.sort })}>Show everything</B> : <B onPress={() => router.navigate('/')}>Look around</B>}>{says.text}</Plain></Comes>;
}
