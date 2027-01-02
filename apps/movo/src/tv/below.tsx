/* What stands under the picture of a title besides its episodes and its people, after prototype/title/tv.js: what has to be known first, the copy, and information. */
import { useMutation } from '@tanstack/react-query';
import { useCallback, useContext, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { api, problem, runs, usePerson } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { again, useTitleAsk, useWrong } from '@/api/requests';
import { useScores } from '@/api/titles';
import type { TitleView, WrongPage } from '@/api/types';
import { failed } from '@/kit';
import { list } from '@/look';
import { held } from '@/phone/find/answer';
import { clipsOf, warned } from '@/phone/find/extras';
import { useSpecs } from '@/phone/find/facts';
import { SmallSigns } from '@/phone/find/SmallSigns';
import { squareOf } from '@/phone/find/square';
import { infoOf, MORE_SCORES, sourcesOf } from '@/phone/find/tells';
import { WRONG } from '@/phone/requests/words';
import { openCopy } from './menus';
import { B } from './stage/B';
import { Begins } from './stage/Begins';
import { LINE } from './stage/focus';
import { Note } from './stage/Note';
import { openText } from './stage/Panel';
import { Plate } from './stage/Plate';
import { pt, ROUND, SIDE } from './stage/pt';
import { Fold } from './stage/Quiet';
import { Block } from './stage/Room';
import { Heading, Names } from './stage/Shelf';
import { Sign } from './stage/Sign';
import { SMALL } from './stage/signs';
import { ROW, STORY } from './stage/sizes';
import { Spot } from './stage/Spot';
import { useOn, useStrong, W } from './stage/W';
import { Step } from './stage/Step';
import { undo } from './stage/undo';
import { useUndo } from './stage/Undone';
import { useSubsLine } from './todo';
import type { Place } from './top';
import { openBetter, openWrong } from './ways';
import { aloud, columnsOf, languagesOf, meansHere } from './facts';

const SOFT = '#cfd2d8';

/** What has to be known before anything else: a no, or that something is wrong with it. That its file is gone stands at the top already. Once somebody said that it's fine, the same button takes that back, and the note goes with the next step. */
export function Told({ of: t, begin }: { of: TitleView; begin: (v: Place) => void }) {
  const a = useTitleAsk(t.id, true).data, admin = runs(usePerson()), w = useWrong(t.id).data, at = `/wrong/${encodeURIComponent(t.id)}` as const, here = !!w?.here, now = admin && here ? w.reports[0] : undefined, was = useRef(now), own = useRef<Place>(null), key = `fine ${t.id}`, did = useUndo(key, 'It still needs a look'), [back, setBack] = useState(false), done = did.on || back, first = now ?? (done ? was.current : undefined);
  if (now) was.current = now;
  const undoes = async () => { setBack(true); try { await api('POST', `${at}/not-fine`); await again(); } catch { failed("movo couldn't take that back"); } setBack(false); };
  const fine = useMutation({ mutationFn: () => api('POST', `${at}/fine`), onSuccess: () => { AccessibilityInfo.announceForAccessibility('Marked as fine'); undo.offers({ key, view: own.current, back: undoes }); void again(); } }), hand = useCallback((v: Place) => { own.current = v; if (done) begin(v); }, [done, begin]);
  return (
    <>
      <Fold open={!!a?.wasDeclined && !here}><Note tone="fail" title="This was declined">{a?.declinedBecause ? `${a.boss} wrote: ${a.declinedBecause}` : `No reason was given. ${a?.boss} can tell you more.`}</Note></Fold>
      <Fold open={!!first}>{first && <View style={{ paddingTop: pt(12) }}><Note after={18} tone={done ? 'ready' : 'need'} title={done ? 'Marked as fine' : `${list([...new Set((w as WrongPage).reports.map((r) => r.by.name))])}: ${WRONG[first.kind][0].toLowerCase()}`} actions={<>{!done && <B key="find" ref={begin} onPress={() => openBetter(t.id, null, first.kind)}>Find another copy</B>}<B key="fine" ref={hand} icon={done ? 'undo' : undefined} busy={fine.isPending || back} onPress={() => { if (done) did.takes(); else fine.mutate(); }}>{done ? 'Undo' : "It's fine"}</B></>}>{done ? 'The copy you have stays.' : problem(fine.error) ?? 'movo can look for a copy without this problem.'}</Note></View>}</Fold>
    </>
  );
}

/** The copy. What is wrong with it can be said beside its card: under it that would push the next row away. */
export function Yours({ of: t, begin }: { of: TitleView; begin: (v: Place) => void }) {
  const specs = useSpecs(t), [copy, setCopy] = useState<Place>(null), hand = useCallback((v: Place) => { setCopy(v); begin(v); }, [begin]);
  return specs && (
      <Block pictures={{ above: ROW.line + ROW.over, high: CARD }} style={{ marginHorizontal: -SIDE, marginBottom: pt(38) }}>
        <Heading>{specs.head}</Heading>
        <View {...LINE}><Step to={copy} up={0} style={{ marginHorizontal: SIDE, flexDirection: 'row', alignItems: 'center', gap: pt(20) }}><Copy ref={hand} of={t} specs={specs} /><Wrong of={t} /></Step></View>
      </Block>
  );
}
/** The story once more, and under it information, on a darker band as wide as the screen. */
export function End({ of: t, begin }: { of: TitleView; begin: (v: Place) => void }) {
  const [story, setStory] = useState<Place>(null), tell = useCallback((v: Place) => { setStory(v); begin(v); }, [begin]);
  return (
    <>
      {!!t.overview && <Block pictures={{ above: ROW.line + ROW.over, high: 131 }} style={{ marginHorizontal: -SIDE, marginBottom: pt(28) }}>
        <Heading>About</Heading>
        <View {...LINE}><Step to={story} up={0} style={{ marginHorizontal: SIDE, alignItems: 'flex-start' }}><About ref={tell} of={t} /></Step></View>
      </Block>}
      <Information of={t} begin={t.overview ? undefined : begin} />
    </>
  );
}
type Specs = NonNullable<ReturnType<typeof useSpecs>>;
const CARD = 80;
/** One card. Where another app has a picture stands how sharp it is. */
function Copy({ of: t, specs, ref }: { of: TitleView; specs: Specs; ref: Ref<ComponentRef<typeof View>> }) {
  const subs = useSubsLine(t.id), { here, sharp, sound, about, last, aloud: says } = squareOf(specs, subs?.head), ink = `rgba(255,255,255,${useStrong()(useContext(Names))})`;
  const box = { width: pt(280), minHeight: pt(CARD), flexDirection: 'row', alignItems: 'center', gap: pt(10), padding: pt(10), /* With a second line of subtitles it stays as high as Apple's */ paddingVertical: pt(8) } as const, inside = (on: boolean) => (
    <>
      <Plate on={on} round={pt(ROUND.wide)} />
      <View style={{ width: pt(100), height: pt(60), borderRadius: pt(6), alignItems: 'center', justifyContent: 'center', backgroundColor: '#111316' }}><W size={sharp.length > 3 ? 20 : 25} high={30} weight="700" style={{ color: '#fff' }}>{sharp}</W></View>
      <View style={{ flex: 1, minWidth: 0 }}><W size={14.5} high={19} weight="600" numberOfLines={2} style={{ color: '#fff' }}>{sound}</W>{about !== '' && <W size={11.5} high={15} weight="500" numberOfLines={2} style={{ color: ink }}>{about}</W>}<W size={11.5} high={15} weight="500" num style={{ color: ink }}>{last}</W></View>
    </>
  );
  return here ? <Spot ref={ref} look="plate" round={pt(ROUND.wide)} label={says} hint="Shows the details" onPress={() => openCopy(t.id)} inner={box}>{inside}</Spot> : <View accessible accessibilityLabel={says} style={box}>{inside(false)}</View>;
}
/** Quieter, right below the copy. Whoever said it already reads who knows of it. */
function Wrong({ of: t }: { of: TitleView }) {
  const admin = runs(usePerson()), w = useWrong(t.id).data;
  if (!w?.here || w.busy) return null;
  if (w.mine && !admin) return <View accessible style={{ flexDirection: 'row', gap: pt(10), flexShrink: 1, maxWidth: pt(280) }}><Sign name="warn" size={18} color={SOFT} /><W size={12.5} high={16} weight="500" style={{ flex: 1, color: SOFT }}>{`You said something is wrong. ${w.boss} knows about it.`}</W></View>;
  return <Spot look="card" round={pt(16.5)} label="Something is wrong with it" onPress={() => openWrong(t.id)} inner={{ height: pt(33), flexDirection: 'row', alignItems: 'center', gap: pt(8), paddingHorizontal: pt(14) }}><Quietly /></Spot>;
}
function Quietly() { const on = useOn(), ink = on ? '#111316' : SOFT; return <><Sign name="warn" size={17} color={ink} /><W size={12.5} high={16} weight="500" style={{ color: ink }}>Something is wrong with it</W></>; }

/** The story once more, for whoever comes from further up. OK opens all of it. */
function About({ of: t, ref }: { of: TitleView; ref: Ref<ComponentRef<typeof View>> }) {
  const ink = useStrong()(useContext(Names)), genres = t.genres.join(', ');
  return (
    <Spot ref={ref} look="story" round={pt(ROUND.wide)} label={aloud([t.name, genres, t.overview])} hint="Opens all of it" onPress={() => openText(t.name, t.overview, genres)} inner={{ width: pt(STORY.wide), paddingHorizontal: pt(STORY.side), paddingTop: pt(STORY.top), paddingBottom: pt(STORY.side) }}>
      {(on) => <>
        <Plate on={on} round={pt(ROUND.wide)} />
        <W size={15.5} high={19} weight="700" numberOfLines={2} style={{ color: '#fff' }}>{t.name}</W>
        {genres !== '' && <W size={11.5} high={15} weight="500" numberOfLines={1} style={{ color: `rgba(255,255,255,${on ? 0.88 : ink})` }}>{genres}</W>}
        <Begins lines={STORY.lines} size={12.5} high={16} more={`rgba(255,255,255,${on ? 0.88 : ink})`} style={{ marginTop: pt(13) }}>{t.overview}</Begins>
      </>}
    </Spot>
  );
}

/** Columns on a darker band, three beside each other: what is known about it, what the file can be heard and read in, and what the small signs mean. A column can be chosen, so the page comes down to it. What movo doesn't know isn't there. */
function Information({ of: t, begin }: { of: TitleView; begin?: (v: Place) => void }) {
  const admin = runs(usePerson()), omdb = useScores().data?.omdb, p = usePlayTitle(t.id, held(t)).data, warns = warned(t), languages = languagesOf(p), means = meansHere(t, languages), [first, ...others] = columnsOf([...infoOf(t), ...(warns ? [warns] : []), ...(admin && omdb?.state === 'missing' ? [[MORE_SCORES[0], `${MORE_SCORES[1]} Only people who run movo see this.`] as [string, string]] : [])]);
  const strong = useStrong(), ink = strong(useContext(Names)), heads = `rgba(255,255,255,${strong(0.7)})`, asks = (on: boolean) => ({ color: `rgba(255,255,255,${on ? 0.88 : ink})` }), says = (on: boolean) => (on ? 1 : 0.85), facts = (lines: [string, string][], cut?: boolean) => (on: boolean) => lines.map(([k, v], n) => <View key={k} style={{ marginTop: n ? pt(13.5) : 0 }}><W size={11.5} high={15} weight="500" style={asks(on)}>{k}</W><View style={{ marginTop: pt(3.5) }}>{cut ? <Begins lines={5} size={11.5} high={15} colour={`rgba(255,255,255,${says(on)})`} more={`rgba(255,255,255,${on ? 0.88 : ink})`}>{v}</Begins> : <W size={11.5} high={15} weight="500" style={{ color: `rgba(255,255,255,${says(on)})` }}>{v}</W>}</View></View>);
  const read = (lines: [string, string][]) => aloud(lines.map(([k, v]) => `${k}: ${v}`)), column = ([head, lines]: [string, [string, string][]]): Column => ({ head, label: read(lines), draw: facts(lines) });
  const all: Column[] = [
    ...(first ? [column(first)] : []),
    ...(languages.length ? [{ head: 'Languages', label: read(languages), draw: facts(languages, true), opens: () => openText('Languages', languages.map(([k, v]) => `${k}\n${v}`).join('\n\n'), t.name) }] : []),
    ...(means.length ? [{ head: 'What the signs mean', label: aloud(means.map(({ sign, text }) => `${sign.aloud}. ${text}`)), draw: (on: boolean) => means.map(({ sign, text }, n) => <View key={sign.text} style={{ marginTop: n ? pt(12) : 0 }}><SmallSigns of={[sign]} size={SIGN} ink={`rgba(255,255,255,${on ? 1 : strong(0.75)})`} /><W size={11.5} high={15} weight="500" style={{ marginTop: pt(4), color: `rgba(255,255,255,${says(on)})` }}>{text}</W></View>) }] : []),
    ...others.map(column),
  ];
  return (
    <View>
      <View pointerEvents="none" style={{ position: 'absolute', left: -SIDE, right: -SIDE, top: 0, bottom: pt(-300), backgroundColor: 'rgba(0,0,0,.2)' }} />
      {all.length ? [0, 3].map((n) => all.length > n && (
        <Block key={n} style={{ marginHorizontal: -SIDE, paddingTop: pt(6.5), paddingHorizontal: pt(30), marginBottom: pt(20) }}>
          <View {...LINE} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: pt(9) }}>
          {all.slice(n, n + 3).map(({ head, label, draw, opens }, i) => (
            <View key={head} style={{ width: pt(292.5) }}>
              <W size={19} high={24} weight="700" accessibilityRole="header" style={{ marginLeft: pt(10), marginBottom: pt(7.5), color: heads }}>{head}</W>
              <Spot ref={n || i ? undefined : begin} look="plate" role={opens ? 'button' : 'text'} round={pt(ROUND.wide)} label={label} hint={opens && 'Opens all of it'} onPress={opens ?? (() => {})} inner={{ paddingVertical: pt(7), paddingHorizontal: pt(10) }}>{(on) => <><Plate bare on={on} round={pt(ROUND.wide)} />{draw(on)}</>}</Spot>
            </View>
          ))}
          </View>
        </Block>
      )) : <View style={{ paddingTop: pt(6.5), marginBottom: pt(20) }}><W size={19} high={24} weight="700" accessibilityRole="header" style={{ marginBottom: pt(14), color: heads }}>Information</W><W size={11.5} high={15} weight="500" style={{ color: 'rgba(255,255,255,.85)' }}>Nothing more is known yet. The movie database fills up when the day comes closer.</W></View>}
    </View>
  );
}
interface Column { head: string; label: string; draw: (on: boolean) => ReactNode; /** OK shows all of it */ opens?: () => void }
/** A sign in front of what it means, a little larger than at the top of the page. */
const SIGN = { ...SMALL, letters: pt(9), line: pt(10), round: pt(3.2) };
/** The words IMDb and OMDb ask for come from the server, with an address in brackets after what it belongs to. A TV has no browser, so only the words are here. */
export function Sources({ of: t }: { of: TitleView }) {
  const all = sourcesOf(t, clipsOf(t) ? 'a trailer' : 'Trailer').map((x) => x.replace(/ \(https:\/\/[^)\s]+\)/g, ''));
  const ink = useStrong()(0.6);
  return all.length ? <W size={11.5} high={15} weight="500" style={{ maxWidth: pt(700), color: `rgba(255,255,255,${ink})` }}>{all.join(' ')}</W> : null;
}
