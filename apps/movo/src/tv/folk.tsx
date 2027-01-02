/* Who made a title and who is in it, after prototype/title/tv.js: the row on its page, everybody, and somebody's own page. */
import { useContext, useMemo, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { runs, usePerson } from '@/api/client';
import { groupsOf, knowsAll, peopleOf, prepareEverybody, prepareMaker, useEverybody, useMaker } from '@/api/titles';
import type { Credit, TitleCard, TitleView } from '@/api/types';
import { Poster, Who } from '@/kit';
import { here as isHere, way } from '@/phone/find/words';
import { openEverybody, openPage, openPerson } from './go';
import { asks } from './stage/asks';
import { Asks, LongSpot } from './stage/Cover';
import { lines } from './stage/Grid';
import { Line } from './stage/Line';
import { Bare, Broken } from './stage/Hold';
import { C, pt, ROUND, SIDE } from './stage/pt';
import { OnDark, QuietShelf, Said, Slab } from './stage/Quiet';
import { Block, Calm, Leads, Room } from './stage/Room';
import { Heading, Names, Shelf, Track, useAbove } from './stage/Shelf';
import { COVER, LAST, PERSON as P, ROW } from './stage/sizes';
import { Sign } from './stage/Sign';
import { Begins } from './stage/Begins';
import { openText } from './stage/Panel';
import { Plate } from './stage/Plate';
import { Lower, Spot } from './stage/Spot';
import { Title, useOn, useStrong, W } from './stage/W';
import { Way } from './stage/Way';
import { playFirst } from './facts';
import { partOf, theirs } from './theirs';
import type { Place } from './top';
import { openAsk } from './ways';

const TEXT = '#c6cad1', SOFT = '#cfd2d8', FACE = 130, FEW = 11, /* Where there is no picture */ DISC = { backgroundColor: 'rgba(255,255,255,.12)' };
/** The name of a part, as white as the names of the rows (stage/Shelf.tsx). */
export const Head = ({ children, after = 12, style }: { children: string; after?: number; style?: object }) => { const ink = useStrong()(useContext(Names)); return <W size={ROW.size} high={ROW.line} weight="600" accessibilityRole="header" style={[{ marginBottom: pt(after), color: `rgba(255,255,255,${ink})` }, style]}>{children}</W>; };

/** Somebody: their picture in a circle, their name, and what they did or who they play. */
export function One({ of: p, first, onPress, ref }: { of: Credit; first?: boolean; onPress?: () => void; ref?: Ref<ComponentRef<typeof View>> }) {
  return (
    <Spot ref={ref} look="face" first={first} round={pt(FACE / 2)} role="link" label={[p.name, p.as].filter(Boolean).join(', ')} hint="Shows what they are in" near={() => prepareMaker(p.id)} onPress={onPress ?? (() => openPerson(p))} style={{ width: pt(FACE) }} under={(on) => <Named on={on} name={p.name} as={p.as ?? ''} />}>
      <Who of={p} size={pt(FACE)} style={DISC} />
    </Spot>
  );
}
/** Three lines at most. A long name takes two of them, and then what they play has one. */
const Named = ({ on, name, as }: { on: boolean; name: string; as: string }) => {
  const ink = useStrong()(useContext(Names)), [two, setTwo] = useState(false), large = useWindowDimensions().fontScale > 1;
  // In large text a long word is wider than the face above it. It may stand out a little, and gets smaller only after that
  const size = large ? 15.5 * Math.min(1, 11.5 / Math.max(...name.split(/[\s-]/).map((w) => w.length))) : 15.5;
  return (
    <Lower on={on} by={10} quick style={{ paddingTop: pt(2.5) }}>
      <W size={size} high={19} weight="500" center numberOfLines={2} onTextLayout={(e) => setTwo(e.nativeEvent.lines.length > 1)} style={{ color: '#fff', marginHorizontal: pt(large ? -7 : 0) }}>{name}</W>
      {as !== '' && <W size={12.5} high={16} weight="500" center numberOfLines={two ? 1 : 2} style={{ color: on ? '#fff' : `rgba(255,255,255,${ink})` }}>{as}</W>}
    </Lower>
  );
};

/** The row "Cast and crew": who plays in it, then who made it, eleven of them, and then the way to everybody, when this movo knows them. */
export function Folk({ of: t, begin }: { of: TitleView; begin: (v: Place) => void }) {
  /* When all of them stand in the row already there is nobody more to show */
  const name = useAbove(), by = Math.max(1, Math.min(1.3, useWindowDimensions().fontScale)), all = peopleOf(t), more = knowsAll(t) && t.everybody! > Math.min(all.length, FEW) ? t.everybody! : 0, row: (Credit | null)[] = useMemo(() => { const they = playFirst(all, t.cast, more ? FEW : all.length); return more ? [...they, null] : they; }, [t.people, t.cast, t.by, more]);
  if (!all.length) return null;
  return (
    <Block pictures={{ above: ROW.line + ROW.over, high: FACE }} style={{ marginHorizontal: -SIDE, marginBottom: pt(ROW.after) }}>
      <Heading of={name}>Cast and crew</Heading>
      {/* The row ends with one line of each. What needs more hangs into the space below it */}
      <View style={{ height: pt(FACE + 33.5 + 54 * (by - 1)) }}><Track label="Cast and crew" heading={name} items={row} of={(p) => (p ? `${p.id} ${row.indexOf(p)}` : 'all')} width={FACE} gap={20} head={16} foot={22} style={{ marginTop: pt(-16) }}>{(p, i) => (p ? <One ref={i ? undefined : begin} of={p} /> : <Everyone of={t} n={more} />)}</Track></View>
    </Block>
  );
}
function Everyone({ of: t, n }: { of: TitleView; n: number }) {
  return (
    <Spot look="every" round={pt(FACE / 2)} ground="rgba(255,255,255,.14)" role="link" label={`Everybody, ${n} people`} near={() => prepareEverybody(t.id)} onPress={() => openEverybody(t)} style={{ width: pt(FACE) }} inner={{ width: pt(FACE), height: pt(FACE), alignItems: 'center', justifyContent: 'center' }} under={(on) => <Named on={on} name="Everybody" as={`${n} people`} />}>
      <Next />
    </Spot>
  );
}
const Next = () => { const white = useOn(); return <Sign name="next" size={34} color={white ? '#111316' : '#fff'} />; };

// ---------- Everybody ----------

interface Faces { key: string; head?: string; people: Credit[]; top: boolean }
/** The whole cast, and then the crew. */
export function EverybodyPage({ id, name }: { id: string; name: string }) {
  const q = useEverybody(id), e = q.data, rows = useMemo(() => (e ? groupsOf(e).flatMap(([head, people], g) => lines(people, 6).map((line, i): Faces => ({ key: `${head} ${i}`, head: i ? undefined : head, people: line, top: !g && !i }))) : []), [e]);
  if (q.error && !e) return <Room deep title="Cast and crew" light={id} much={0.8}><Broken error={q.error} again={() => q.refetch()} /></Room>;
  return (
    <Room deep ends={88} title="Cast and crew" light={id} much={0.8} quiet={e ? undefined : <><Of>{name}</Of><Said wide={60} high={26} style={{ marginBottom: pt(20) }} /><QuietFaces /></>} list={{
      rows, gap: 26, of: (r: Faces) => r.key, draw: (r: Faces) => (
        <Calm at={r.head ? 109 : 155}>
          {r.head && <Head after={20} style={r.top ? undefined : { marginTop: pt(4) }}>{r.head}</Head>}
          <Line block={false} full={r.people.length === 6} align="flex-start" gap={pt(20)}>{r.people.map((p, i) => <View key={`${p.id} ${i}`} style={{ width: pt(130), alignItems: 'center' }}><One of={p} first={r.top && !i} /></View>)}</Line>
        </Calm>
      ),
    }}><Of>{name}</Of></Room>
  );
}
const Of = ({ children }: { children: string }) => <W size={14.5} high={19} weight="500" style={{ marginTop: pt(-14), marginBottom: pt(18), color: SOFT }}>{children || ' '}</W>;
const QuietFaces = () => <OnDark value="rgba(255,255,255,.1)"><View style={{ gap: pt(26) }}>{[0, 1].map((r) => <View key={r} style={{ flexDirection: 'row', gap: pt(20) }}>{[0, 1, 2, 3, 4, 5].map((i) => <View key={i} style={{ width: pt(130), alignItems: 'center' }}><Slab wide={FACE} high={FACE} round={FACE / 2} /><Said wide={104} high={19} style={{ marginTop: pt(2.5) }} /><Said wide={70} high={16} /></View>)}</View>)}</View></OnDark>;

// ---------- Somebody ----------

const /** The name of a row with what is under it */ NAMED = ROW.line + ROW.over;
/** Who it is, and under it what they are in: a row of movies and a row of series. What is here stands first in each. */
export function PersonPage({ id, name, pic }: { id: string; name: string; pic: boolean }) {
  const q = useMaker(id), x = q.data, called = x?.name ?? name, rows = useMemo(() => theirs(x?.titles ?? []), [x]), nothing = !!x && !rows.length;
  const about = x?.biography?.trim(), by = Math.max(1, Math.min(1.3, useWindowDimensions().fontScale)), pad = by > 1.1 ? 5 : 7, [said, setSaid] = useState<unknown>(null), [reads, setReads] = useState(false);
  const me = (
    <View style={{ height: pt(nothing ? P.rows - NAMED : P.rows) }}>
      <View style={{ position: 'absolute', left: pt(P.left) - SIDE, top: pt(P.top) }}><Who of={{ id: Number(id), name: called || ' ', hasPicture: x?.hasPicture ?? pic }} size={pt(P.face)} style={DISC} /></View>
      <View style={{ position: 'absolute', left: pt(P.words) - SIDE, right: 0, top: pt(P.middle - P.name[1] / 2), flexDirection: 'row', alignItems: 'flex-end', gap: pt(P.beside) }}>
        <Title size={P.name[0]} high={P.name[1]} tight={-0.03} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ flexShrink: 1 }}>{called}</Title>
        {!!x?.does && <W size={P.does[0]} high={P.does[1]} weight="500" numberOfLines={1} style={{ color: SOFT, marginBottom: pt(2) }}>{x.does}</W>}
      </View>
      {/* Three lines right under the name, and all of it on request. One comes here with Up: the page begins at the covers */}
      {!!about && (
        <Spot ref={setSaid} look="plate" round={pt(ROUND.wide)} label={about} hint="Reads all of it" onFocus={() => setReads(true)} onBlur={() => setReads(false)} onPress={() => openText(called, about)} style={{ position: 'absolute', left: pt(P.words - 10) - SIDE, top: pt(P.from + 8 * (by - 1) - pad), width: pt(P.wide + 20) }} inner={{ paddingVertical: pt(pad), paddingHorizontal: pt(10) }}>
          {(on) => <><Plate bare on={on} round={pt(ROUND.wide)} /><Begins lines={3} size={P.about[0]} high={P.about[1]} more={on ? '#fff' : undefined}>{about}</Begins></>}
        </Spot>
      )}
      {/* The text stands further right than the first covers, and Up from any of them leads to it */}
      {!!about && <Way to={reads ? null : said} style={{ position: 'absolute', left: -SIDE, right: -SIDE, bottom: pt(nothing ? 0 : NAMED), height: pt(4) }} />}
    </View>
  );
  if (q.error && !x) return <Room deep star>{me}<Broken error={q.error} again={() => q.refetch()} /></Room>;
  return (
    <Room deep star stays ends={rows.length > 1 ? LAST : 64} quiet={x ? undefined : <>{me}<OnDark value="rgba(255,255,255,.1)"><View style={{ marginTop: pt(-NAMED) }}><QuietShelf width={COVER.wide} high={COVER.high} head={60} under={false} after={ROW.after} /><QuietShelf width={COVER.wide} high={COVER.high} head={60} under={false} /></View></OnDark></>}>
      {me}
      {/* The first row stands where one sees it from the start, and stays there while somebody is in it */}
      {rows.map((r, n) => (
        <Leads key={r.key} value={n ? 0 : P.rows}>
          <Shelf head={r.head} items={r.titles} of={(t) => t.id} width={COVER.wide}>
            {(t, i) => <Work of={t} as={x?.parts?.[t.id] ?? ''} first={!n && !i} />}
          </Shelf>
        </Leads>
      ))}
      {nothing && <Bare icon="film" title="Nothing more is known">{`movo doesn't know of anything with ${called || 'this person'} yet.`}</Bare>}
    </Room>
  );
}
/** One title of theirs, like every cover of a row. Its line says what they did in it, and whether it is here. What is here or on its way opens its page. What isn't here is asked for with OK: one can ask for many without leaving this page. Holding OK opens its page then. */
function Work({ of: t, as, first }: { of: TitleCard; as: string; first: boolean }) {
  const me = usePerson(), here = isHere(t), going = here ? null : way(t.standing), ask = !here && !going && me.role !== 'viewer', says = here ? 'Here' : going ? going.text : !ask ? 'Not here yet' : runs(me) ? 'Get it' : 'Ask for it';
  return (
    <LongSpot of={t} opens={t.id} first={first} line={partOf(as, says)} label={[t.name, as, t.year && String(t.year), here ? 'in your library' : says].filter(Boolean).join(', ')} onPress={() => (ask ? openAsk(t.id) : openPage(t.id))} onHold={ask ? () => openPage(t.id) : undefined} hold="Opens its page"
      picture={(round, past) => (t.hasPoster ? <Poster id={t.id} title={t.name} quiet round={round} style={{ width: pt(COVER.wide) + 2 * past }} /> : <Blank of={t} round={round} past={past} />)}>{(on) => going && asks(t.standing, runs(me)) && <Asks of={going} />}</LongSpot>
  );
}
/** It has no cover, so its name stands on a card, and only there. */
const Blank = ({ of: t, round, past }: { of: TitleCard; round: number; past: number }) => <View style={{ width: pt(COVER.wide) + 2 * past, height: pt(COVER.high) + 2 * past, borderRadius: round, padding: pt(12), justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,.12)', borderWidth: pt(0.5), borderColor: 'rgba(255,255,255,.1)' }}><Title slim size={17} high={20} tight={-0.02} numberOfLines={6}>{t.name}</Title><Sign name={t.kind === 'series' ? 'tv' : 'film'} size={24} tone="label3" /></View>;
