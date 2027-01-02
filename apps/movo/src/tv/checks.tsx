import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { problem, runs, usePerson } from '@/api/client';
import { size, useTags, useTagsChange } from '@/api/downloads';
import type { CheckWhen } from '@/api/types';
import { Poster } from '@/kit';
import { gb, many, MONO, useCalm } from '@/look';
import { useQuestions, type Act } from '@/phone/asks/flow';
import { filmsOf, last, parts, type Ask, type One } from '@/phone/asks/model';
import { openRemove } from './loads';
import { B } from './stage/B';
import { Bare, Broken } from './stage/Hold';
import { frame } from './stage/keep';
import { Line } from './stage/Line';
import { Group, Row } from './stage/lists';
import { Note } from './stage/Note';
import { C, pt } from './stage/pt';
import { Quiet, QuietGroup, Said, Slab, Turns } from './stage/Quiet';
import { Block, Calm, Room } from './stage/Room';
import { Seg } from './stage/Seg';
import { openSheet, Sheet } from './stage/Sheet';
import { Sign, type SignName } from './stage/Sign';
import { Spot } from './stage/Spot';
import { Title, W } from './stage/W';
import { Way } from './stage/Way';
import { Says, Tick } from './ways';

/** The next ones lie behind, each a little smaller, more turned and darker: left, top, size, turn, how dark */
const BEHIND: [number, number, number, number, number][] = [[0, 0, 1, 0, 0], [17, -3, 0.945, 2.2, 0.26], [30, -5, 0.89, 4.2, 0.5]];

/** What movo isn't sure about, one question after the other, and one press answers each. The right title of an unknown file is typed, so that waits for the phone. */
export function Checks() {
  const { id, from } = useLocalSearchParams<{ id?: string; from?: string }>(), mine = runs(usePerson()), [said, setSaid] = useState<{ text: string; undo?: () => void } | null>(null), undo = useRef<unknown>(null), [way, setWay] = useState<unknown>(null);
  const a = useQuestions({ id, from }, { up: () => { setSaid(null); frame.room.to?.(0); }, said: (text, undo) => setSaid({ text, undo }), remove: (x) => openRemove(x, true) }), { q, n, s, act, clear, ready } = a;
  useEffect(() => { if (said) AccessibilityInfo.announceForAccessibility(said.text); }, [said]);
  if (!mine) return <Room deep title="movo asks"><Bare icon="eye" title="Only for whoever runs movo" action={<B main first onPress={() => router.back()}>Back</B>}>movo asks them what a file is when it isn't sure.</Bare></Room>;
  return (
    <Room deep title="movo asks" light={a.lit ?? undefined} much={0.5}>
      {(n > 0 || said) && ready && (
        <Calm style={{ minHeight: pt(35), marginTop: pt(-2), marginBottom: pt(16.5), flexDirection: 'row', alignItems: 'center', gap: pt(14) }}>
          <W size={14.5} high={19} weight="500" tone="label2" accessibilityLiveRegion="polite">{n > 0 ? <><W size={14.5} high={19} weight="700" num>{n.toLocaleString('en-US')}</W>{' left'}</> : ''}</W>
          <View style={{ flex: 1 }} />
          {said && <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(7) }}><Sign name="check" size={17} tone="ready" bold={2.6} /><W size={14.5} high={19} weight="600">{said.text}</W></View>}
          {said?.undo && <B plain ref={(v) => { undo.current = v; setWay(v); }} onPress={() => { const back = said.undo!; setSaid(null); back(); }} style={{ marginRight: pt(-10) }}>Undo</B>}
          {clear.length > 1 && <B onPress={() => openSheet(() => <Clear of={clear} yes={a.several} />)}>{clear.length === n ? `Yes to all ${clear.length}` : `Yes to the ${clear.length} clear ones`}</B>}
          {/* It stands far at the right, and Up from the answers would pass it */}
          {!!way && !!said?.undo && clear.length < 2 && <Way to={way} style={{ position: 'absolute', left: 0, right: pt(60), top: 0, bottom: 0 }} />}
        </Calm>
      )}
      {s.wrong && s.wrong.id === q?.id && <Note tone="fail" title={s.wrong.title}>{s.wrong.text || undefined}</Note>}
      <Turns of={!ready ? (a.load.error ? 'error' : 'quiet') : q ? `${s.step} ${q.id}` : 'end'}>{!ready ? (a.load.error ? <Broken error={a.load.error} again={a.load.again} /> : <Quiet><View style={{ flexDirection: 'row', gap: pt(52), marginTop: pt(49.5) }}><Slab wide={220} high={330} /><View><Said wide={380} high={34} /><Said wide={300} style={{ marginTop: pt(5) }} /><Said wide={420} style={{ marginTop: pt(15) }} /><View style={{ flexDirection: 'row', gap: pt(14), marginTop: pt(22), marginBottom: pt(24) }}><Slab wide={120} high={33} round={16.5} /><Slab wide={120} high={33} round={16.5} /></View><QuietGroup lines={2} wide={560} /></View></View></Quiet>) : q ? <Question key={`${s.step} ${q.id}`} q={q} next={a.all.filter((x) => x !== q && (x.title ?? x.titles[0])).slice(0, 2)} more={s.more === q.id} step={s.step} act={act} /> : <End been={s.n} skipped={s.skip.length} onAgain={() => { setSaid(null); a.onAgain(); }} />}</Turns>
    </Room>
  );
}

function Question({ q, next, more, step, act }: { q: Ask; next: Ask[]; more: boolean; step: number; act: Act }) {
  // The one before may have left the page further down
  useEffect(() => { if (!step || q.mode === 'which') return; const t = [80, 420].map((ms) => setTimeout(() => frame.room.to?.(0), ms)); return () => t.forEach(clearTimeout); }, []);
  const calm = useCalm(), films = q.c ? filmsOf(q.c) : [], heap = q.mode === 'what' && q.files > 1 && !!q.f?.leave, deck = q.mode !== 'which' && q.mode !== 'what' && q.title;
  const text = (
    <View style={{ alignItems: 'flex-start' }}>
      {/* With the next question a screen reader reads it at once */}
      <View key={q.h} accessible accessibilityRole="header" accessibilityLabel={q.h} ref={(x) => { if (x && step) AccessibilityInfo.sendAccessibilityEvent(x as never, 'focus'); }}><Title size={28.5} high={33} tight={-0.032}>{q.h}</Title></View>
      {!!q.sub && <W size={14.5} high={19} weight="500" tone="label2" num style={{ marginTop: pt(5) }}>{q.sub}</W>}
      {!!q.why && <W size={14.5} high={19} weight="500" style={{ marginTop: pt(15) }}>{q.why}</W>}
      <Name of={q} />
    </View>
  );
  const skip = (first = false) => <B soft min={84} first={first} onPress={act.skip}>Skip</B>, can = q.mode === 'is' || q.mode === 'add';
  const does = q.mode === 'more' ? <><B main icon="check" min={84} first onPress={act.yes}>Keep it</B><B onPress={act.alone}>Leave it out</B>{skip()}</>
    : q.mode === 'no' ? <><B main first onPress={q.c!.byHand ? act.alone : act.remove}>{q.c!.byHand ? 'Leave it alone' : 'Remove it'}</B>{skip()}</>
    : can ? <><B main icon="check" min={84} first label={q.mode === 'add' ? `Yes, add ${q.title!.name}` : `Yes, it's ${q.title!.name}`} onPress={act.yes}>Yes</B>{q.mode === 'add' && <B onPress={q.c!.byHand ? act.alone : act.remove}>{q.c!.byHand ? 'No, leave it alone' : 'No, remove it'}</B>}{skip()}</>
    : skip(q.mode === 'what' && !heap);
  const wide = !deck, foot = q.mode === 'which' ? 'None of these? Skip it' : q.mode === 'is' ? 'Another one? Skip it' : q.mode === 'what' ? 'Skip it' : '';
  // Whoever is at the answers sees the page from its start. A choice between covers comes to a calm place instead
  const Part = q.mode === 'which' ? View : Start, body = (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Part>
        {q.mode === 'which' ? <Block><View style={{ marginBottom: pt(20) }}>{text}</View><Picks of={q.titles} label={q.h} best={q.best} onPick={act.is} /></Block> : <View style={{ marginBottom: pt(22) }}>{text}</View>}
        {heap && <Outs q={q} act={act} first />}
        {q.mode === 'film' && <Group foot={`The ${films.length > 2 ? 'others stay' : 'other one stays'} in the download folder.`}>{films.map((f, i) => <Row key={f.path} first={!i} icon="film" title={f.title ?? f.name} sub={`${f.name}, ${gb(f.size)}`} chevron={false} onPress={() => act.film(f.path)} />)}</Group>}
        {q.mode === 'rule' && <Rules q={q} act={act} />}
        {q.mode === 'no' && q.c!.howTitle && !q.c!.canFile && q.c!.howText && <Note tone="need" title={q.c!.howTitle}>{q.c!.howText}</Note>}
        <View style={wide ? { flexDirection: 'row', alignItems: 'center', gap: pt(14) } : { gap: pt(14) }}>
          <Line gap={pt(14)} block={wide}>{does}</Line>
          {!!foot && <W size={11.5} high={15} weight="500" tone="label2" style={{ marginLeft: pt(8) }}>{`${foot}, and search for it on the phone or in a browser.`}</W>}
        </View>
      </Part>
      {!!q.c?.stays && <W size={11.5} high={15} weight="500" tone="label2" style={{ marginTop: pt(14) }}>{`If you leave it out, the files stay in ${q.c.stays}.`}</W>}
      <Facts of={q} />
      {q.mode === 'what' && !heap ? <View style={{ marginTop: pt(24) }}><Outs q={q} act={act} /></View> : <More q={q} open={more} act={act} />}
    </View>
  );
  if (!deck) return body;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: pt(52) }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: pt(220), height: pt(330) }}>
        {[q, ...next].map((x, i) => {
          const t = (x.title ?? x.titles[0])!, [left, top, scale, turn, dim] = BEHIND[i]!;
          // Its place and its turn stay outside of the animation, which has a transform of its own
          return <View key={x.id} style={{ position: 'absolute', left: pt(left), top: pt(top), width: '100%', transformOrigin: '50% 100%', transform: [{ rotate: `${turn}deg` }, { scale }], zIndex: 3 - i }}><Animated.View entering={calm || i ? undefined : ZoomIn.duration(240)}><Poster id={t.id} title={t.name} size="l" quiet none={t.none} round={pt(8)} style={{ width: pt(220) }} />{i > 0 && <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: pt(8), backgroundColor: `rgba(0,0,0,${dim})` }} />}</Animated.View></View>;
        }).reverse()}
      </View>
      {body}
    </View>
  );
}

const Start = ({ children }: { children: ReactNode }) => <Block top>{children}</Block>;

/** The name of the file, with what movo read in it underlined. */
const Name = ({ of: q }: { of: Ask }) => (
  <View style={{ marginTop: pt(15), gap: pt(2) }}>
    <W size={11.5} high={15} weight="500" tone="label2" accessibilityLabel={`File ${q.file}`} style={{ ...MONO, letterSpacing: 0 }}>{parts(q.file, q.read).map(([text, read], i) => <W key={i} size={15} high={20} tone={read ? 'label' : 'label2'} weight={read ? '700' : '400'} style={{ ...MONO, letterSpacing: 0, fontWeight: read ? '700' : '500', textDecorationLine: read ? 'underline' : 'none' }}>{text}</W>)}</W>
    {q.files > 1 && <W size={11.5} high={15} weight="500" tone="label2">{`and ${q.files - 1} more`}</W>}
  </View>
);

const Facts = ({ of: q }: { of: Ask }) => (q.facts.length === 0 ? null : (
  <View style={{ gap: pt(9), marginTop: pt(20) }}>
    {q.facts.map((f) => <View key={f.text + (f.path ?? '')} accessible accessibilityLabel={`${f.tone === 'ok' ? 'Fits. ' : f.tone === 'odd' ? 'Odd. ' : ''}${f.text}${f.path ?? ''}${f.after ?? ''}`} style={{ flexDirection: 'row', gap: pt(11) }}><View style={{ paddingTop: pt(2.5) }}><Sign name={f.icon as SignName} size={17} tone={f.tone === 'ok' ? 'ready' : f.tone === 'odd' ? 'need' : 'label2'} bold={f.tone ? 2.6 : undefined} /></View><W size={14.5} high={19} tone={f.tone === 'odd' ? 'label' : 'label2'} weight={f.tone === 'odd' ? '500' : '400'} style={{ flex: 1 }}>{f.text}{!!f.path && <W size={15} high={22} tone={f.tone === 'odd' ? 'label' : 'label2'} style={{ ...MONO, letterSpacing: 0 }}>{f.path}</W>}{f.after}</W></View>)}
  </View>
));

/** Several titles: the covers are the buttons. */
function Picks({ of, label, best, onPick }: { of: One[]; label: string; best?: string; onPick: (t: One) => void }) {
  const at = Math.max(0, of.findIndex((t) => t.id === best));
  return (
    <View accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: pt(24), rowGap: pt(18), marginBottom: pt(20) }}>
      {of.map((t, i) => (
        <Spot key={t.id} look="cover" round={pt(12)} first={i === at} label={[t.name, t.kind === 'series' ? 'series' : 'movie', t.year, t.id === best && 'Same length', t.here && 'in the library'].filter(Boolean).join(', ')} onPress={() => onPick(t)} style={{ width: pt(128) }}
          under={(on) => (
            <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ transform: [{ translateY: on ? pt(8) : 0 }] }}>
              <W size={14.5} high={19} weight="600" numberOfLines={2} style={{ marginTop: pt(10) }}>{t.name}</W>
              <W size={11.5} high={15} weight="500" tone="label2" num>{[t.year, t.kind === 'series' && 'series'].filter(Boolean).join(', ')}</W>
              {t.id === best ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(5) }}><Sign name="check" size={14} tone="ready" bold={2.8} /><W size={11.5} high={15} weight="600" tone="ready">Same length</W></View> : t.here && <W size={11.5} high={15} weight="500" tone="label2">In the library</W>}
            </View>
          )}>
          <Poster id={t.id} title={t.name} quiet none={t.none} round={pt(8)} style={{ width: pt(128) }} />
        </Spot>
      ))}
    </View>
  );
}

/** What isn't a film or a series can stay out, one by one or the whole folder. */
function Outs({ q, act, first }: { q: Ask; act: Act; first?: boolean }) {
  if (q.c) return q.mode === 'more' ? null : <Group>{q.c.byHand ? <Row icon="close" title="Leave it alone" sub={`It stays in ${q.c.app ?? 'its folder'}, and movo stops asking`} chevron={false} onPress={act.alone} /> : <Row icon="trash" title="Remove it" sub="movo looks for another release, or stops looking" onPress={act.remove} />}</Group>;
  if (q.f!.was) return null;
  const some = q.files > 1, l = q.f!.leave, all = q.mode === 'what' && some;
  const one = (first?: boolean) => <Row key="one" first={first} icon="close" title={some ? `Leave these ${q.files} files out` : 'Leave this file out'} sub={some ? "movo doesn't show them and stops asking. They stay where they are" : "movo doesn't show it and stops asking. It stays where it is"} chevron={false} onPress={act.out} />;
  const folder = (first?: boolean) => l && <Row key="all" first={first} icon="folder" title={`Leave everything in ${l.name} out`} sub={`${many(l.files, 'file')} now, and new ones later. You can take it back in a browser, in Settings, Folders`} chevron={false} onPress={act.folder} />;
  return <Group head="Not a movie or a series?">{all ? [folder(first), one()] : [one(first), folder()]}</Group>;
}
function Rules({ q, act }: { q: Ask; act: Act }) {
  const [always, setAlways] = useState(false);
  return <><Group after={12}>{q.c!.rules.map((f, i) => <Row key={f.id} first={!i} icon="folder" title={f.says ?? f.path} sub={f.path} chevron={false} onPress={() => act.rule(f.id, always)} />)}</Group><Group after={20}><Row title="Do the same next time" sub="Then movo stops asking when both fit" toggle={always} onPress={() => setAlways(!always)} /></Group></>;
}

const KIND: Record<string, [icon: SignName, says: string]> = { video: ['film', ''], subtitles: ['captions', 'Subtitles'], extra: ['film', 'Goes to its extras folder'], program: ['stop', 'A program. movo never opens it'], archive: ['file', "Packed. movo can't unpack it"], junk: ['file', 'Stays where it is'] };
/** What somebody rarely needs, one press away: the files inside, and the ways out. */
function More({ q, open, act }: { q: Ask; open: boolean; act: Act }) {
  if (q.f?.was) return null;
  const inside = q.c ? q.c.files.map((f) => ({ name: f.name, icon: KIND[f.kind]?.[0] ?? 'file', sub: f.kind === 'subtitles' ? 'Subtitles' : [size(f.size), KIND[f.kind]?.[1]].filter(Boolean).join('. '), odd: !['video', 'subtitles'].includes(f.kind) })) : q.f!.inside.map((f) => ({ name: f.name, icon: 'film' as SignName, sub: size(f.size), odd: false }));
  return (
    <View style={{ marginTop: pt(19) }}>
      <Calm style={{ alignItems: 'flex-start', marginLeft: pt(-14), marginBottom: pt(14) }}><Spot look="button" round={pt(22)} label="More" state={{ expanded: open }} onPress={act.more} inner={{ height: pt(44), flexDirection: 'row', alignItems: 'center', gap: pt(11), paddingHorizontal: pt(14) }}><View style={{ transform: [{ rotate: open ? '0deg' : '-90deg' }] }}><Sign name="down" size={17} tone="label2" /></View><W size={14.5} high={19} weight="600" tone="label2">More</W></Spot></Calm>
      {open && <>
        <Inside of={inside} total={q.c ? q.c.files.length : q.files} />
        {q.f?.together && <Group><Row icon="list" title="Ask about them one by one" sub="When they aren't the same after all" chevron={false} onPress={act.apart} /></Group>}
        {q.mode !== 'what' && <Outs q={q} act={act} />}
      </>}
    </View>
  );
}
function Inside({ of, total }: { of: { name: string; icon: SignName; sub: string; odd: boolean }[]; total: number }) {
  const [all, setAll] = useState(false), few = of.length > 5 && !all;
  if (!of.length) return null;
  // Whatever is odd shows without asking
  const shown = few ? [...of.slice(0, 5), ...of.slice(5).filter((f) => f.odd).slice(0, 4)] : of;
  return (
    <Group head={many(total, 'file')} after={21} foot={all && total > of.length ? `And ${total - of.length} more.` : undefined}>
      {shown.map((f, i) => <Row key={`${i}${f.name}`} high={50} icon={f.icon} title={f.name} sub={f.sub} size={[[14, 20], [14, 19]]} />)}
      {of.length > 5 && <Row title={few ? `Show all ${of.length} files` : 'Show fewer'} chevron={false} onPress={() => setAll(!all)} />}
    </Group>
  );
}

/** Everything that gets a yes is in the list first, and each can be taken out. */
function Clear({ of, yes }: { of: Ask[]; yes: (some: Ask[]) => void }) {
  const [off, setOff] = useState<string[]>([]), some = of.filter((q) => !off.includes(q.id)), n = some.length;
  return (
    <Sheet title="The clear ones" close="Cancel" main={{ label: n === 1 ? 'Yes to this one' : `Yes to ${n === of.length ? 'all ' : ''}${n}`, first: true, off: !n, onPress: () => { frame.shut(); yes(some); } }}>
      <Says>The name fits, and nothing speaks against it. Take out what looks wrong.</Says>
      <Group>{of.map((q) => {
        const on = !off.includes(q.id), t = q.title!, more = q.files > 1 ? ` and ${q.files - 1} more` : '';
        return <Row key={q.id} role="checkbox" state={{ checked: on }} label={`${t.name}, ${t.year ?? ''}, ${last(q.file)}${more}`} chevron={false} title={[t.name, t.year].filter(Boolean).join(' ')} sub={`${last(q.file)}${more}`} img={<View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(12) }}><Tick on={on} /><Poster id={t.id} title={t.name} size="s" quiet none={t.none} round={pt(6)} style={{ width: pt(40), height: pt(60) }} /></View>} onPress={() => setOff(on ? [...off, q.id] : off.filter((x) => x !== q.id))} />;
      })}</Group>
    </Sheet>
  );
}

const WHEN: Record<CheckWhen, string> = { unsure: "movo files what it's sure about, and asks about the rest.", always: 'Nothing goes into the library before somebody looked at it.', never: 'movo files everything by its best guess. You can still correct it afterwards.' };
/** Nothing is left. How often movo asks can be changed right here, once somebody has answered. */
function End({ been, skipped, onAgain }: { been: number; skipped: number; onAgain: () => void }) {
  const tags = useTags().data?.ask, change = useTagsChange(), now = (change.isPending ? change.variables.ask : null) ?? tags, asks = !skipped && been > 0 && !!now;
  return (
    <>
      <View style={{ alignItems: 'center', paddingTop: pt(been && !skipped ? 48 : 97), paddingBottom: pt(48) }}>
        <Sign name="checkcircle" size={44} tone="ready" bold={1.8} />
        <Title size={28.5} high={33} tight={-0.032} accessibilityRole="header" style={{ marginTop: pt(16), textAlign: 'center' }}>{skipped ? "That's all for now" : been ? 'All sorted' : 'movo has no questions'}</Title>
        <W size={14.5} high={19} weight="500" tone="label2" center num style={{ marginTop: pt(6), marginBottom: pt(20) }}>{skipped ? `You skipped ${skipped}. Nothing happened to ${skipped === 1 ? 'it' : 'them'}.` : been ? "movo asks here when it isn't sure again." : "It asks here when it isn't sure what a file is."}</W>
        {skipped ? <B first onPress={onAgain}>Look at them again</B> : <B first onPress={() => (router.canGoBack() ? router.back() : router.replace('/library' as never))}>Done</B>}
      </View>
      {asks && <Block style={{ alignItems: 'center', gap: pt(10) }}><W size={15.5} high={19} weight="600" accessibilityRole="header">When movo asks</W><Seg label="When movo asks" value={now} items={[['unsure', 'When unsure'], ['always', 'Always'], ['never', 'Never']]} onChange={(when: CheckWhen) => change.mutate({ ask: when })} /><W size={11.5} high={15} weight="500" tone={change.error && !change.isPending ? 'fail' : 'label2'} center>{(!change.isPending && problem(change.error)) || WHEN[now]}</W></Block>}
    </>
  );
}
