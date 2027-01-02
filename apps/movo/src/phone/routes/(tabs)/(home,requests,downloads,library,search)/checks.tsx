import { useLocalSearchParams, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeOutLeft, FadeOutRight, ZoomIn } from 'react-native-reanimated';
import { Button, Group, Load, Note, Page, Poster, Row, Switched, toast } from '@/kit';
import { DROID } from '@/kit/Droid';
import { CORNER, FIXED, gb, haptic, Icon, many, T, useCalm, useDark, useLarge, usePad, usePane, MONO, useRoomy } from '@/look';
import { Outs, Picks } from '@/phone/asks/answers';
import { Asking } from '@/phone/asks/Asking';
import { clearing } from '@/phone/asks/ClearSheet';
import { useQuestions, type Act } from '@/phone/asks/flow';
import { filmsOf, last, parts, type Ask } from '@/phone/asks/model';
import { More } from '@/phone/asks/More';
import { Search } from '@/phone/asks/Search';
import { Light } from '@/phone/parts/Light';

/* One question after the other, and one press answers each. The rules are in asks/flow.ts. */
type State = ReturnType<typeof useQuestions>['s'];
/** The question, as large as it is drawn */
const ASKED = { fontSize: 27, lineHeight: 32, letterSpacing: -0.86 };
/** The next ones lie behind, each a little smaller, more turned and darker: left, top, size, turn, how dark in light and in dark */
const BEHIND: [number, number, number, number, [number, number]][] = [[0, 0, 1, 0, [0, 0]], [17, -3, 0.945, 2.2, [0.08, 0.26]], [30, -5, 0.89, 4.2, [0.14, 0.5]]];

/** What movo isn't sure about: a download it has to file, or files that were there before. */
export default function Checks() {
  const { id, title: titleId, from } = useLocalSearchParams<{ id?: string; title?: string; from?: string }>(), router = useRouter(), pad = useRoomy(), page = useRef<ComponentRef<typeof ScrollView>>(null);
  // To the very top, under the large title, and not a hair beyond: the device leaves the page wherever it is put. The bar is highest while its large title shows
  const bar = useHeaderHeight(), high = useRef(0), up = () => page.current?.scrollTo({ y: Platform.OS === 'ios' ? -high.current : 0, animated: false });
  useEffect(() => { high.current = Math.max(high.current, bar); }, [bar]);
  const { s, q, n, all, act, several, clear, ready, fixing, odd, pick, wrong, lit, onAgain, load } = useQuestions({ id, title: titleId, from }, { up, done: haptic.done, wrong: haptic.wrong, said: toast, remove: (id) => router.push({ pathname: '/sheet/connection', params: { what: 'remove', id, check: '1' } }) });

  return (
    <Page title="movo asks" large scroller={page as never}>
      <Light within of={lit} much={0.5} />
      {!fixing && n > 0 && ready && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 6, minHeight: 40, marginTop: pad ? 5 : DROID ? 3 : -6, marginBottom: pad ? 18 : DROID ? 7 : 16 }}>
          <T tone="label2" accessibilityLiveRegion="polite"><T kind="strong" num>{n.toLocaleString('en-US')}</T>{' left'}</T>
          {clear.length > 1 && <Button wide={!pad} style={pad ? undefined : { flexBasis: '100%' }} onPress={() => { clearing.of = clear; clearing.yes = several; router.push({ pathname: '/sheet/connection', params: { what: 'clear' } }); }}>{clear.length === n ? `Yes to all ${clear.length}` : `Yes to the ${clear.length} clear ones`}</Button>}
        </View>
      )}
      {s.wrong && s.wrong.id === q?.id && <Note tone="fail" title={s.wrong.title}>{s.wrong.text || undefined}</Note>}
      {fixing ? <Load of={wrong}>{() => (q ? <Question q={q} next={[]} s={s} act={act} onCancel={() => (odd.length > 1 ? pick(undefined) : router.back())} /> : odd.length ? <WhichFile of={odd} onPick={pick} /> : <End been={0} skipped={0} />)}</Load>
        : <Load of={{ data: ready || undefined, error: load.error, refetch: load.again }}>{() => (q ? <Question key={`${s.step} ${q.id}`} q={q} next={all.filter((x) => x !== q && (x.title ?? x.titles[0])).slice(0, 2)} s={s} act={act} /> : <End been={s.n} skipped={s.skip.length} fixed={!!titleId} onAgain={onAgain} />)}</Load>}
    </Page>
  );
}

function Question({ q, next, s, act, onCancel }: { q: Ask; next: Ask[]; s: State; act: Act; onCancel?: () => void }) {
  const calm = useCalm(), dark = useDark(), large = useLarge(), no = s.no === q.id, find = no || q.mode === 'what', /* A choice or a search: what somebody reads begins at the left, as the posters do */ side = find || q.mode === 'which', heap = q.mode === 'what' && q.files > 1 && !!q.f?.leave, h = no ? (q.title ? `What is it, if not ${q.title.name}?` : 'What is it then?') : q.h, more = s.more === q.id, films = q.c ? filmsOf(q.c) : [];
  const pad = usePad() && !large, slim = usePane().width < 800, asked = pad ? (slim ? { fontSize: 29, lineHeight: 34, letterSpacing: -0.93 } : { fontSize: 34, lineHeight: 39, letterSpacing: -1.09 }) : ASKED;
  const text = (
    <View style={{ alignItems: side || pad ? 'flex-start' : 'center' }}>
      {/* With the next question a screen reader reads it at once */}
      <View key={h} accessible accessibilityRole="header" ref={(x) => { if (x && s.step) AccessibilityInfo.sendAccessibilityEvent(x as never, 'focus'); }}><T kind="name" center={!side && !pad} style={asked}>{h}</T></View>
      {!!q.sub && !no && <T tone="label2" center={!side && !pad} style={{ marginTop: 5 }}>{q.sub}</T>}
      {!no && !!q.why && <T center={!side && !pad} style={pad ? { marginTop: 16, fontSize: 17, lineHeight: 24 } : { marginTop: side ? 6 : 10 }}>{q.why}</T>}
      <Name of={q} side={side || pad} pad={pad} />
    </View>
  );
  const skip = <Button big plain soft wide onPress={onCancel ?? act.skip}>{onCancel ? 'Cancel' : 'Skip'}</Button>, half = large ? { width: '100%' } as const : { flex: 1, minWidth: 130 } as const, rest = <More q={q} open={more} act={act} />;
  const size = large ? 0.6 : pad ? (slim ? 200 / 164 : 248 / 164) : 1;
  const deck = !find && q.mode !== 'which' && q.title && (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ alignSelf: 'center', width: 164 * size, height: 246 * size, ...(pad ? { alignSelf: 'flex-start' } : { marginRight: 14, marginBottom: 20 }) }}>
      {[q, ...next].map((x, i) => {
        const t = (x.title ?? x.titles[0])!, [left, top, scale, turn, dim] = BEHIND[i]!;
        return (
          // Its place and its turn stay outside of the animation, which has a transform of its own
          <View key={x.id} style={{ position: 'absolute', left: pad ? left : left * size, top: pad ? top : top * size, width: '100%', transformOrigin: '50% 100%', transform: [{ rotate: `${turn}deg` }, { scale }], zIndex: 3 - i }}><Animated.View entering={calm || i ? undefined : ZoomIn.duration(240)}><Poster id={t.id} title={t.name} quiet none={t.none} round={CORNER.cover(14)} />{i > 0 && <View style={[StyleSheet.absoluteFill, { borderRadius: CORNER.cover(14), backgroundColor: `rgba(0,0,0,${dim[dark ? 1 : 0]})` }]} />}</Animated.View></View>
        );
      }).reverse()}
    </View>
  );
  const out = calm ? undefined : (s.way === 'yes' ? FadeOutRight : FadeOutLeft).duration(180);
  if (pad) {
    // The buttons stay where they are from one question to the next: in one row, and on a tablet that stands Yes has a line of its own
    const beside = !!deck, one = beside && slim ? { flex: 1 } : undefined, first = beside && slim ? { flexBasis: '100%', flexGrow: 1 } as const : { minWidth: 124 }, last = <Button plain soft style={one} onPress={onCancel ?? act.skip}>{onCancel ? 'Cancel' : 'Skip'}</Button>;
    const does = find ? <>{no && <Button onPress={act.back}>Never mind</Button>}{last}</> : q.mode === 'which' ? <><Button onPress={act.no}>None of these</Button>{last}</>
      : q.mode === 'more' ? <><Button main icon="check" style={first} onPress={act.yes}>Keep it</Button><Button style={one} onPress={act.alone}>Leave it out</Button>{last}</>
      : q.mode === 'no' ? <><Button main style={first} onPress={q.c!.byHand ? act.alone : act.remove}>{q.c!.byHand ? 'Leave it alone' : 'Remove it'}</Button>{last}</>
      : q.mode === 'is' || q.mode === 'add' ? <><Button main icon="check" style={first} label={q.mode === 'add' ? `Yes, add ${q.title!.name}` : `Yes, it's ${q.title!.name}`} onPress={act.yes}>Yes</Button>{q.mode === 'add' ? <Button style={one} onPress={q.c!.byHand ? act.alone : act.remove}>{q.c!.byHand ? 'No, leave it alone' : 'No, remove it'}</Button> : <Button style={one} onPress={act.no}>No, another one</Button>}{last}</>
      : last;
    const body = (
      <>
        <View style={beside ? { minHeight: 196, paddingBottom: 18 } : { marginBottom: 24 }}>{text}</View>
        {find ? <>{heap && !no && <View style={{ marginBottom: 18 }}><Outs q={q} act={act} /></View>}<Search key={String(no)} q={q} no={no} onPick={act.is} /></> : q.mode === 'which' ? <View style={{ marginBottom: 28 }}><Picks of={q.titles} label={q.h} best={q.best} onPick={act.is} /></View>
          : q.mode === 'film' ? <Group foot={`The ${films.length > 2 ? 'others stay' : 'other one stays'} in the download folder.`}>{films.map((f) => <Row key={f.path} icon="film" title={f.title ?? f.name} sub={`${f.name}, ${gb(f.size)}`} chevron={false} onPress={() => act.film(f.path)} />)}</Group>
          : q.mode === 'rule' ? <Rules q={q} act={act} /> : q.mode === 'no' && q.c!.howTitle && !q.c!.canFile && q.c!.howText ? <Note tone="need" title={q.c!.howTitle}>{q.c!.howText}</Note> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 26 }}>{does}</View>
        {!!q.c?.stays && <T kind="tiny" tone="label2" style={{ marginBottom: 14 }}>{`If you leave it out, the files stay in ${q.c.stays}.`}</T>}
        {!no && <View style={{ marginBottom: 11 }}><Facts of={q} /></View>}
        {find && (!heap || no) ? <Outs q={q} act={act} /> : rest}
      </>
    );
    return <Animated.View exiting={out}>{beside ? <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 52 }}>{deck}<View style={{ flex: 1, minWidth: 0 }}>{body}</View></View> : body}</Animated.View>;
  }
  return (
    <Animated.View exiting={out}>
      {deck}
      {text}
      {find ? <>{heap && !no && <View style={{ marginTop: 18 }}><Outs q={q} act={act} /></View>}<Search key={String(no)} q={q} no={no} onPick={act.is} /></> : q.mode === 'which' ? <View style={{ marginTop: 24 }}><Picks two of={q.titles} label={q.h} best={q.best} onPick={act.is} /></View> : null}
      {!find && q.mode === 'film' && <View style={{ marginTop: 20 }}><Group foot={`The ${films.length > 2 ? 'others stay' : 'other one stays'} in the download folder.`}>{films.map((f) => <Row key={f.path} icon="film" title={f.title ?? f.name} sub={`${f.name}, ${gb(f.size)}`} chevron={false} onPress={() => act.film(f.path)} />)}</Group></View>}
      {!find && q.mode === 'rule' && <Rules q={q} act={act} />}
      {!find && q.mode === 'no' && q.c!.howTitle && !q.c!.canFile && q.c!.howText && <View style={{ marginTop: 18 }}><Note tone="need" title={q.c!.howTitle}>{q.c!.howText}</Note></View>}
      <View style={{ gap: 10, marginTop: side ? 0 : q.mode === 'film' || q.mode === 'rule' ? 20 : 48, marginBottom: 26 }}>
        {find || q.mode === 'which' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{no ? <Button big style={half} onPress={act.back}>Never mind</Button> : !find && <Button big style={half} onPress={act.no}>None of these</Button>}<View style={half}>{skip}</View></View>
          : q.mode === 'more' ? <><Button main big wide icon="check" onPress={act.yes}>Keep it</Button><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}><Button big style={half} onPress={act.alone}>Leave it out</Button><View style={half}>{skip}</View></View></>
          : q.mode === 'no' ? <><Button main big wide onPress={q.c!.byHand ? act.alone : act.remove}>{q.c!.byHand ? 'Leave it alone' : 'Remove it'}</Button>{skip}</>
          : q.mode === 'is' || q.mode === 'add' ? <><Button main big wide icon="check" label={q.mode === 'add' ? `Yes, add ${q.title!.name}` : `Yes, it's ${q.title!.name}`} onPress={act.yes}>Yes</Button><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{q.mode === 'add' ? <Button big style={half} onPress={q.c!.byHand ? act.alone : act.remove}>{q.c!.byHand ? 'No, leave it alone' : 'No, remove it'}</Button> : <Button big style={half} onPress={act.no}>No, another one</Button>}<View style={half}>{skip}</View></View></>
          : skip}
      </View>
      {!!q.c?.stays && <T kind="small" tone="label2" center style={{ marginBottom: 14 }}>{`If you leave it out, the files stay in ${q.c.stays}.`}</T>}
      {!no && <Facts of={q} />}
      {find && (!heap || no) ? <Outs q={q} act={act} /> : rest}
    </Animated.View>
  );
}

/** The name of the file, with what movo read in it underlined. */
const Name = ({ of: q, side, pad }: { of: Ask; side: boolean; pad?: boolean }) => (
  <View style={{ marginTop: pad ? 14 : 10, gap: 2 }}>
    <T kind={pad ? 'tiny' : 'small'} center={!side} tone="label2" style={pad ? { ...MONO, lineHeight: 20 } : { fontFamily: FIXED }} accessibilityLabel={`File ${q.file}`}>{parts(q.file, q.read).map(([text, read], i) => <T key={i} kind={pad ? (read ? 'tinyStrong' : 'tiny') : read ? 'smallStrong' : 'small'} tone={read ? 'label' : 'label2'} style={{ ...(pad ? { ...MONO, fontWeight: read ? '700' : '400' } : (DROID ? { fontFamily: FIXED, fontWeight: read ? '700' as const : '400' as const } : { fontFamily: read ? 'Menlo-Bold' : FIXED })), textDecorationLine: read ? 'underline' : 'none' }}>{text}</T>)}</T>
    {q.files > 1 && <T kind="small" center={!side} tone="label2">{`and ${q.files - 1} more`}</T>}
  </View>
);

const Facts = ({ of: q }: { of: Ask }) => (q.facts.length === 0 ? null : (
  <View style={{ gap: 9, marginBottom: 9 }}>
    {q.facts.map((f) => <View key={f.text + (f.path ?? '')} accessible accessibilityLabel={`${f.tone === 'ok' ? 'Fits. ' : f.tone === 'odd' ? 'Odd. ' : ''}${f.text}${f.path ?? ''}${f.after ?? ''}`} style={{ flexDirection: 'row', gap: 11 }}><View style={{ paddingTop: 2 }}><Icon name={f.icon} size={17} tone={f.tone === 'ok' ? 'ready' : f.tone === 'odd' ? 'need' : 'label2'} bold={f.tone ? 2.6 : undefined} grows /></View><T tone={f.tone === 'odd' ? 'label' : 'label2'} style={{ flex: 1, ...(f.tone === 'odd' ? { fontWeight: '500' } : {}) }}>{f.text}{!!f.path && <T kind="small" tone={f.tone === 'odd' ? 'label' : 'label2'} style={{ fontFamily: FIXED }}>{f.path}</T>}{f.after}</T></View>)}
  </View>
));

function Rules({ q, act }: { q: Ask; act: Act }) {
  const [always, setAlways] = useState(false);
  return (
    <View style={{ marginTop: 20 }}>
      <Group>{q.c!.rules.map((f) => <Row key={f.id} icon="folder" title={f.says ?? f.path} sub={f.path} chevron={false} onPress={() => act.rule(f.id, always)} />)}</Group>
      <Group><Switched title="Do the same next time" sub="Then movo stops asking when both fit" on={always} onChange={setAlways} /></Group>
    </View>
  );
}

const WhichFile = ({ of, onPick }: { of: Ask[]; onPick: (id: string) => void }) => (
  <>
    <T kind="name" center accessibilityRole="header" style={ASKED}>Which file is something else?</T>
    <T tone="label2" center style={{ marginTop: 5, marginBottom: 20 }}>{`${many(of.length, 'copy', 'copies')} of ${of[0]!.title?.name ?? 'this title'} are in the library.`}</T>
    <Group>{of.map((q) => <Row key={q.id} icon="film" title={last(q.file)} sub={`${gb(q.f!.size)}, in ${q.f!.folder}`} onPress={() => onPick(q.id)} />)}</Group>
  </>
);

/** Nothing is left. How often movo asks can be changed right here, once somebody has answered. */
function End({ been, skipped, fixed, onAgain }: { been: number; skipped: number; /** They came to put one title right */ fixed?: boolean; onAgain?: () => void }) {
  const router = useRouter();
  return (
    <>
      <View style={{ alignItems: 'center', paddingTop: 98, paddingBottom: 64, paddingHorizontal: 20 }}>
        <Icon name="checkcircle" size={44} tone="ready" bold={1.8} />
        <View accessible accessibilityRole="header" style={{ marginTop: 18 }}><T kind="name" center style={ASKED}>{skipped ? "That's all for now" : been ? 'All sorted' : 'movo has no questions'}</T></View>
        <T tone="label2" center style={{ marginTop: 6, marginBottom: 20 }}>{skipped ? `You skipped ${skipped}. Nothing happened to ${skipped === 1 ? 'it' : 'them'}.` : been ? "movo asks here when it isn't sure again." : "It asks here when it isn't sure what a file is."}</T>
        {skipped ? <Button big onPress={onAgain} style={{ alignSelf: 'center' }}>Look at them again</Button> : fixed && been > 0 && <Button big onPress={() => router.navigate('/library')} style={{ alignSelf: 'center' }}>Back to the library</Button>}
      </View>
      {!skipped && been > 0 && <Asking />}
    </>
  );
}
