import { router, useLocalSearchParams } from 'expo-router';
import { useContext, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { ApiProblem, problem, runs, usePerson, useReach } from '@/api/client';
import { failed, useDo, useEpisodes, useParts, useRequest } from '@/api/requests';
import type { OfferView, OldChoice, OldFile, RequestPage, SeasonPick } from '@/api/types';
import { Poster } from '@/kit';
import { ago, gb, list, many, MONO, say } from '@/look';
import { asked, comesOn, otherWays, releaseSays, seasonsOf, useCancel, useChoices, useGets, useReleases, useSees, whoSays, type Choice, type Does, type SeasonCell, type Sees } from '@/phone/requests/model';
import { deleteOld, oldPath } from '@/phone/requests/old';
import { about, cap, day, label, left, onItsWay, picture, pieces, room as space } from '@/phone/requests/words';
import { openDecline } from './decline';
import { openChecks, openPage, watch } from './go';
import { B } from './stage/B';
import { inkOf } from './stage/Cover';
import { Face } from './stage/Face';
import { Five } from './stage/Five';
import { useCard } from './stage/Glow';
import { Bare, Broken } from './stage/Hold';
import { frame, InRoom } from './stage/keep';
import { Line } from './stage/Line';
import { Glyph, Group, Row } from './stage/lists';
import { Note } from './stage/Note';
import { C, EDGE, HIGH, pt } from './stage/pt';
import { Comes, Fold, Quiet, QuietGroup, Said, Slab } from './stage/Quiet';
import { requestOf } from './stage/ready';
import { Block, Calm, Room } from './stage/Room';
import { openSheet, question, Sheet } from './stage/Sheet';
import { Sign } from './stage/Sign';
import { Spot } from './stage/Spot';
import { useInk, useOn, W, Title } from './stage/W';
import { Says } from './ways';

interface Act extends Does { icon?: 'play' | 'check'; danger?: boolean }
const WIDTH = 556;

/** A request with everything that can be done with it from the sofa: the answer first, then what it gets, and beside that what can be chosen. */
export function Request() {
  const { id = '' } = useLocalSearchParams<{ id: string }>(), me = usePerson(), q = useRequest(id), gone = q.error instanceof ApiProblem && q.error.status === 404, [late] = useState(!q.data);
  if (gone) return <Room deep title="Request"><Bare icon="requests" title="This request is gone" action={<B first main onPress={() => router.dismissTo('/requests')}>{runs(me) ? 'All requests' : 'My requests'}</B>}>It was cancelled or removed.</Bare></Room>;
  if (!q.data && q.error) return <Room deep title="Request"><Broken error={q.error} again={() => q.refetch()} /></Room>;
  return q.data ? <Body key={id} page={q.data} late={late} /> : <Early id={id} />;
}
/** What a list said about it is there at once: its name, its picture and its light. The rest has its place. */
function Early({ id }: { id: string }) {
  const [r] = useState(() => requestOf(id));
  return (
    <Room deep title={r?.titleName ?? 'Request'} light={r?.titleId} much={0.8} aside={<Panel><Quiet><Said wide={140} high={25} style={{ marginBottom: pt(12) }} />{[0, 1, 2].map((i) => <Slab key={i} wide={250} high={62} round={14} style={{ marginBottom: pt(12) }} />)}</Quiet></Panel>}>
      <View style={{ width: pt(WIDTH), marginTop: pt(1.5) }}>
        <View style={{ flexDirection: 'row', gap: pt(18), marginBottom: pt(24.5) }}>
          {r ? <Poster id={r.titleId} title={r.titleName} size="l" quiet round={pt(8)} style={{ width: pt(100), height: pt(150) }} /> : <Quiet><Slab wide={100} high={150} round={10} /></Quiet>}
          <Quiet><Said wide={230} high={26} /><Said wide={330} style={{ marginTop: pt(6) }} /><Said wide={180} style={{ marginTop: pt(6) }} /><View style={{ flexDirection: 'row', gap: pt(16), marginTop: pt(22) }}><Slab wide={140} high={33} round={16.5} /><Slab wide={110} high={33} round={16.5} /></View></Quiet>
        </View>
        <Quiet><QuietGroup head lines={3} wide={WIDTH} /></Quiet>
      </View>
    </Room>
  );
}

function Body({ page, late }: { page: RequestPage; /** Its places were there first */ late: boolean }) {
  const me = usePerson(), admin = runs(me), away = useReach() === 'gone', v = useSees(page, me.id, admin, away, useParts(page.request.id, page.request.state)), { p, act, run } = v, r = p.request, live = v.open || !!v.pick, wrong = failed(act.error), more = r.state !== 'asked' ? p.more : null;
  const gets = useGets(v, question), cancel = useCancel(v, question, () => (router.canGoBack() ? router.back() : router.replace('/requests' as never))), where = whereIs(v), [head, line] = whoSays(v), st = say(r);
  const end: Act | null = r.state === 'asked' && live ? (admin ? { label: 'Decline', press: () => openDecline(r.id) } : cancel) : !live ? cancel && (onItsWay(r.state) || r.stuck) ? { ...cancel, danger: false } : null : null;
  const acts: Act[] = [...(live ? [...(gets.main ? [gets.main] : []), ...gets.others] : where.acts), ...(end ? [end] : [])];
  return (
    <Room deep title={r.titleName} light={r.titleId} much={0.8} aside={<Panel><Comes now={!late}>{live ? <Gets {...gets} /> : where.panel}</Comes></Panel>}>
      <View style={{ width: pt(WIDTH), marginTop: pt(1.5) }}>
        <Block top style={{ flexDirection: 'row', gap: pt(18), marginBottom: pt(live && acts.length ? 24.5 : 26.5) }}>
          <Poster id={r.titleId} title={r.titleName} size="l" quiet round={pt(8)} style={{ width: pt(100), height: pt(150) }} />
          <Comes now={!late} style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(10), minHeight: pt(26) }}>
              {r.by.length > 0 && <View style={{ flexDirection: 'row' }}>{r.by.map((x, i) => <View key={x.id} style={i ? { marginLeft: pt(-6) } : undefined}><Face of={x} size={26} /></View>)}</View>}
              <W size={14.5} high={19} weight="700" numberOfLines={2} style={{ flexShrink: 1 }}>{head}</W>
            </View>
            <W size={14.5} high={19} weight="500" tone="label2" num style={{ marginTop: pt(6), marginRight: pt(-60) }}>{line}</W>
            {!!p.note && !(r.by[0]?.id === me.id && v.open) && <View style={{ marginTop: pt(8), paddingLeft: pt(12), borderLeftWidth: pt(2), borderColor: C.fill2 }}><W size={14.5} high={19} weight="500">{p.note}</W></View>}
            {live && <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(8), marginTop: pt(6) }}><View><Five of={r} /></View><W size={14.5} high={19} weight="600" tone={inkOf(st.tone)}>{st.text}</W></View>}
            {acts.length > 0 && <Line block={false} gap={pt(16)} style={{ marginTop: pt(live ? 24 : 22), marginRight: pt(-60) }}>{acts.map((a, i) => <B key={i} main={!i && acts.length > 1} first={!i} icon={a.icon} busy={a.busy} danger={a.danger} onPress={a.press} onPlay={a.icon === 'play' ? a.press : undefined}>{a.label}</B>)}</Line>}
          </Comes>
        </Block>
        <Comes now={!late}>
        <Fold open={!!wrong}><Note tone="fail" title={wrong ?? ''} /></Fold>
        {!!p.fileProblem && <Note tone="need" title="movo couldn't use the file you chose">{`${p.fileProblem}${onItsWay(r.state) ? ' Until then it looks for a release.' : ''} Choose another one on the phone or in a browser.`}</Note>}
        {!!p.both && admin && !away && <Both {...v} />}
        {p.qualityGone && <Note tone="need" title={`The quality it was asked for is gone, so movo uses "${p.choices.all.find((q) => q.id === p.choices.default)?.name}"`}>{v.open ? 'You can choose another one below.' : undefined}</Note>}
        {more && admin && <Note tone="need" title={`${list(more.by.map((x) => x.name))} ${more.by.length > 1 ? 'ask' : 'asks'} for ${pieces(more.seasons, more.episodes)} too`} actions={[<B key="y" busy={act.isPending} onPress={() => run('approve', `Approved. ${list(more.by.map((x) => x.name))} will hear about it.`)}>Approve</B>, <B key="n" onPress={() => openDecline(r.id)}>Decline</B>]}>The rest is on its way already.</Note>}
        {more && !admin && <Note tone="off" title={`${cap(pieces(more.seasons, more.episodes))} ${more.seasons.length + more.episodes.length > 1 ? 'wait' : 'waits'} for a yes`}>{`${p.boss} decides about that. The rest is on its way.`}</Note>}
        {p.talk.length > 0 && <Talk p={p} me={me.id} />}
        {v.open ? <Choices {...v} /> : <Asked {...v} />}
        <Ways {...v} />
        {r.state !== 'asked' && <Story p={p} first={!acts.length && !otherWays(v)} />}
        {live && r.state !== 'asked' && cancel && <Calm style={{ alignItems: 'flex-start', marginTop: pt(16) }}><B danger busy={cancel.busy} onPress={cancel.press}>{cancel.label}</B></Calm>}
        </Comes>
      </View>
    </Room>
  );
}

// ---------- At the right: what it gets, or where it is ----------

/** It stays where it is while the page beside it moves, and says at once what a choice changes. */
function Panel({ children }: { children: ReactNode }) {
  const card = useCard();
  return <View pointerEvents="none" style={{ position: 'absolute', left: pt(620), top: pt(122), width: pt(300), borderRadius: pt(10), padding: pt(18), backgroundColor: card, boxShadow: EDGE }}>{children}</View>;
}
const Head = ({ children }: { children: string }) => <W size={11.5} high={15} weight="600" tone="label2" style={{ letterSpacing: 0 }}>{children}</W>;
const Big = ({ children, need }: { children: string; need?: boolean }) => <Title size={25} high={29} tight={-0.032} accessibilityRole="header" style={need ? { color: C.need } : undefined}>{children}</Title>;
const Bill = ({ lines }: { lines: [string, string, string][] }) => <View>{lines.map(([k, a, b]) => <View key={k} accessible style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: pt(12), paddingVertical: pt(7), borderTopWidth: pt(0.5), borderTopColor: C.sep }}><W size={16} high={23} tone="label2">{a}</W><W size={16} high={23} weight="600" num>{b}</W></View>)}</View>;

function Gets({ head, none, title, text, bill, small, disk }: ReturnType<typeof useGets>) {
  return (
    <View accessibilityLiveRegion="polite">
      <Head>{head}</Head>
      <View style={{ marginTop: pt(14), gap: pt(5) }}><Big need={none?.need}>{none?.title ?? title!}</Big><W size={14.5} high={19} weight="500" tone="label2">{none?.text ?? text!}</W></View>
      {bill.length > 0 && <View style={{ marginTop: pt(13) }}><Bill lines={bill} /></View>}
      {small.map((s, i) => <W key={s} size={14} high={18} tone="label2" style={{ marginTop: pt(i ? 10 : 6) }}>{s}</W>)}
      {disk && <Disk {...disk} />}
    </View>
  );
}
/** How much of what is free this takes. */
function Disk({ size, free }: { size: number; free: number }) {
  const over = size > free, part = Math.min(1, Math.max(0.025, size / Math.max(free, 1)));
  return (
    <View style={{ marginTop: pt(15) }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: pt(12) }}><W size={14.5} high={19} weight="500" tone="label2">On the disk</W><W size={14.5} high={19} weight="600" num tone={over ? 'need' : 'label'}>{over ? `${gb(size - free)} too much` : `${space(free - size)} left`}</W></View>
      <View accessible accessibilityRole="image" accessibilityLabel={`It takes ${gb(size)} of the ${gb(free)} that is free`} style={{ height: pt(10), marginTop: pt(7), borderRadius: pt(5), backgroundColor: C.fill2, overflow: 'hidden' }}><View style={{ height: '100%', width: `${part * 100}%`, borderRadius: pt(5), backgroundColor: over ? C.need : C.label }} /></View>
      <W size={11.5} high={15} weight="500" tone="label2" style={{ marginTop: pt(7) }}>{over ? `Only ${gb(free)} is free. Choose something smaller, or make room on the phone or in a browser.` : 'The filled part is what this takes.'}</W>
    </View>
  );
}

/** On its way, in trouble, declined or ready: where it is, and what can still be done from here. */
function whereIs({ p, admin, away, run, act }: Sees): { panel: ReactNode; acts: Act[] } {
  const r = p.request, st = say(r), x = r.release, does = (name: string, text: string, said?: string): Act => ({ label: text, busy: act.isPending && act.variables.act === name, press: () => run(name, said) }), mine = (all: Act[]) => (admin && !away ? all : []);
  // A link doesn't always say how large it is
  const size = p.parts.reduce((n, q) => n + q.size, 0) || (r.state === 'ready' && x?.size) || 0, frames = <View style={{ marginTop: pt(14), marginHorizontal: pt(-3), marginBottom: pt(-3) }}><Five of={r} big bare /></View>, soft = (text: string, top = 5) => <W size={14.5} high={19} weight="500" tone="label2" num style={{ marginTop: pt(top) }}>{text}</W>;
  if (r.state === 'declined') return { panel: <><Head>{st.text}</Head>{soft(r.declinedBecause ?? 'No reason was given.', 14)}</>, acts: mine([does('approve', 'Approve after all', 'Approved')]) };
  if (r.state === 'ready') {
    const film = r.kind === 'movie', page = () => openPage(r.titleId);
    return { acts: film ? [{ label: 'Watch', icon: 'play', press: () => watch(r.titleId) }, { label: 'Open its page', press: page }] : [{ label: 'Choose an episode', press: page }], panel: <><Head>Ready to watch</Head>{frames}{x && <View style={{ marginTop: pt(14) }}><Big>{picture(x.facts)}</Big>{soft(about(x))}<View style={{ marginTop: pt(13) }}><Bill lines={[...(size > 0 ? [['size', 'Size', gb(size)] as [string, string, string]] : []), ['by', 'Added', ago(r.steps.at(-1)?.at ?? r.askedAt).toLowerCase()]]} /></View></View>}</> };
  }
  const what = x && admin && soft(`${label(x)}. ${about(x).split('. ').slice(1).join('. ')}`, 6);
  const parts = p.parts.length > 1 && <View style={{ marginTop: pt(13) }}><Bill lines={p.parts.map((q): [string, string, string] => [q.id, cap(pieces(q.seasons, q.episodes)) || 'The rest', q.stuck ? say({ ...r, stuck: q.stuck }).text : q.state === 'downloading' ? `${Math.round(q.percent)}%` : q.state === 'ready' ? 'Here' : q.state === 'importing' ? 'Being added' : 'Next'])} /></View>;
  if (r.stuck) {
    const code = r.stuck.code, acts: Act[] = code === 'stalled' ? [does('next', 'Take the next best now'), does('wait', 'Keep waiting')] : code === 'check' ? [{ label: 'Answer', press: () => openChecks(undefined, p.parts.find((q) => q.checkId)?.checkId ?? undefined) }] : code === 'client' ? [] : [does('again', code === 'nothing' ? 'Look again now' : 'Try again')];
    return { acts: mine(acts), panel: <><Head>{st.text}</Head>{frames}{soft(admin ? `${r.stuck.text}${code === 'client' || code === 'space' ? ' Put it right on the phone or in a browser.' : ''}` : code === 'nothing' ? "movo looks again every few hours. You don't have to do anything." : `movo keeps trying, and ${p.boss} can see it. You'll hear when it's ready.`, 12)}{what}{parts}</> };
  }
  const loads = r.state === 'downloading', copy = r.state === 'importing' ? r.copy : null, done = p.parts.reduce((n, q) => n + (q.size * q.percent) / 100, 0), comes = comesOn(p);
  return {
    acts: mine(r.holdUntil && !p.comes ? [does('start', 'Start now')] : []),
    panel: <><Head>{r.state === 'asked' ? 'Where it is' : r.holdUntil ? st.text : 'On its way'}</Head>{frames}{r.holdUntil ? !!comes && soft(comes, 12) : <View style={{ marginTop: pt(18) }}><Big>{loads ? `${Math.round(r.percent)}%` : copy ? say({ ...r, copy: null }).text /* the number has no room beside it */ : st.text}</Big>{(loads || r.state === 'importing') && !r.paused && soft(loads && r.minutesLeft != null ? `${left(r.minutesLeft)}${admin && size > 0 ? `, ${gb(done)} of ${gb(size)}` : ''}` : copy ? [`${Math.round(copy.percent)}%`, copy.minutesLeft != null && left(copy.minutesLeft).toLowerCase()].filter(Boolean).join(', ') : '\u00a0')}</View>}{what}{parts}</>,
  };
}

// ---------- What can be chosen ----------

function Part({ label: name, bad, high = 14, children }: { label: string; bad?: string; high?: number; children: ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: pt(14), paddingHorizontal: pt(16), paddingVertical: pt(high) }}><W size={14.5} high={19} weight="600" style={{ width: pt(74), paddingTop: pt(name === 'Seasons' ? 14 : 19) }}>{name}</W><View style={{ flex: 1, minWidth: 0 }}>{children}{!!bad && <Bad>{bad}</Bad>}</View></View>;
}
const Bad = ({ children }: { children: string }) => <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: pt(7), marginTop: pt(9) }}><Sign name="warn" size={16} tone="need" /><W size={11.5} high={15} weight="500" tone="need" style={{ flex: 1 }}>{children}</W></View>;
const Name = ({ children }: { children: string }) => <W size={15.5} high={19} weight="600" accessibilityRole="header" style={{ marginHorizontal: pt(4) }}>{children}</W>;
/** Parts on one card, with a line between them. */
function Card({ children, inset = 16 }: { children: ReactNode[]; inset?: number }) {
  const card = useCard();
  return <View style={{ borderRadius: pt(20), backgroundColor: card, boxShadow: EDGE }}>{children.filter(Boolean).map((x, i) => <View key={i}>{i > 0 && <View style={{ position: 'absolute', left: pt(inset), right: 0, top: 0, height: pt(0.5), backgroundColor: C.sep }} />}{x}</View>)}</View>;
}

function Choices(v: Sees) {
  const c = useChoices(v), { p } = v;
  return (
    <View style={{ marginTop: pt(1.5), marginBottom: pt(28) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: pt(25), marginBottom: pt(10) }}><Name>{c.head}</Name>{c.reset && <Calm><B plain icon="undo" busy={c.reset.busy} onPress={c.reset.press}>{c.reset.label}</B></Calm>}</View>
      {!!c.wrong && <View style={{ marginHorizontal: pt(4), marginBottom: pt(12) }}><Bad>{c.wrong}</Bad></View>}
      <Card>{[p.request.kind === 'series' && <Seasons key="s" p={p} set={c.seasons} />, ...c.lines.map((l) => <Part key={l.key} label={l.label} bad={l.bad}><Pills of={l} /></Part>)]}</Card>
    </View>
  );
}
/** One of a few, with what each of them gets under its name. */
function Pills({ of: l }: { of: Choice }) {
  // When nothing fits whatever is pressed, saying so under each one is noise
  const dead = l.items.every((x) => x.none), two = l.items.length > 3;
  return (
    <Block>
      <View accessibilityRole="radiogroup" accessibilityLabel={l.label} style={{ flexDirection: 'row', flexWrap: two ? 'wrap' : 'nowrap', padding: pt(3), borderRadius: pt(15), backgroundColor: C.fill }}>
        {l.items.map((x) => { const on = x.value === l.value; return (
          <Spot key={x.value} look="name" round={pt(12)} role="radio" label={[x.name, !dead && x.sub].filter(Boolean).join(', ')} state={{ selected: on, checked: on }} ground={on ? 'rgba(150,156,170,.42)' : undefined} onPress={() => { if (!on) l.set(x.value); }} style={two ? { width: '50%' } : { flex: 1 }} inner={{ minHeight: pt(54), alignItems: 'center', justifyContent: 'center', paddingHorizontal: pt(4), paddingVertical: pt(6) }}>
            <W size={11.5} high={15} weight="600" numberOfLines={1}>{x.name}</W>{!!x.sub && !dead && <W size={11.5} high={15} weight="600" num tone={x.none ? 'need' : on ? 'label' : 'label2'} numberOfLines={1} style={{ letterSpacing: 0 }}>{x.sub}</W>}
          </Spot>
        ); })}
      </View>
    </Block>
  );
}

function Seasons({ p, set }: { p: RequestPage; set: (...picks: SeasonPick[]) => void }) {
  const s = seasonsOf(p, set), [open, setOpen] = useState(false);
  return (
    <Part label="Seasons">
      <Block>
        <View accessibilityLabel="Seasons" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: pt(8) }}>{s.cells.map((x) => <Cell key={x.season.number} of={x} />)}</View>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: pt(6), marginBottom: pt(-8), marginLeft: pt(2), marginRight: pt(-8) }}>
          <W size={11.5} high={15} weight="500" tone="label2" num style={{ marginRight: 'auto' }}>{many(s.count, 'episode')}</W>
          <B plain soft onPress={() => setOpen(!open)}>{open ? 'Close episodes' : 'Pick episodes'}</B>
          {s.all && <B plain soft onPress={s.all}>All seasons</B>}
        </View>
      </Block>
      {open && s.chosen.map((x) => <Episodes key={x.number} p={p} season={x.number} set={set} />)}
    </Part>
  );
}
function Cell({ of: x }: { of: SeasonCell }) {
  const flat = x.here || x.on;
  const inside = <CellIn of={x} />, box = { width: pt(103), minHeight: pt(55), justifyContent: 'center' as const, paddingHorizontal: pt(12), paddingVertical: pt(6) };
  // The last one stays, so a press on it does nothing, but it keeps the focus
  return x.here ? <View accessible accessibilityLabel={x.label} style={[box, { borderRadius: pt(13), boxShadow: `inset 0 0 0 ${pt(0.5)}px ${C.sep}` }]}>{inside}</View>
    : <Spot look="season" round={pt(13)} role="checkbox" label={x.label} hint={x.alone ? 'At least one season stays' : undefined} state={{ checked: x.on }} ground={flat ? undefined : C.fill} edge={x.on ? `inset 0 0 0 ${pt(1.75)}px ${C.label}` : undefined} onPress={() => { if (!x.alone) x.flip(); }} inner={box}>{inside}</Spot>;
}
function CellIn({ of: x }: { of: SeasonCell }) {
  const c = useInk(), on = useOn();
  return (
    <>
      <W size={14.5} high={19} weight={x.on ? '700' : '600'} num>{x.name}</W><W size={11.5} high={15} weight="500" num tone={x.here ? 'ready' : 'label2'} numberOfLines={1}>{x.sub}</W>
      {(x.here || x.on) && <View style={{ position: 'absolute', top: pt(8), right: pt(8), width: pt(18), height: pt(18), borderRadius: pt(9), alignItems: 'center', justifyContent: 'center', backgroundColor: x.here ? undefined : c.label }}><Sign name="check" size={x.here ? 15 : 11} color={x.here ? c.ready : on ? '#fff' : '#111316'} bold={x.here ? 3 : 3.6} /></View>}
    </>
  );
}
/** Single episodes of one season, each a small button with its number. */
function Episodes({ p, season, set }: { p: RequestPage; season: number; set: (pick: SeasonPick) => void }) {
  const eps = useEpisodes(p.request.titleId, season), w = p.wish, can = eps.data?.filter((e) => !e.here).map((e) => e.number) ?? [], some = w.episodes.filter((e) => e.season === season).map((e) => e.number), now = w.seasons.includes(season) ? can : some;
  const flip = (n: number) => {
    const next = now.includes(n) ? now.filter((x) => x !== n) : [...now, n].sort((a, b) => a - b);
    // Nothing left to ask for would be another thing than asking for less
    if (next.length || w.episodes.some((e) => e.season !== season) || w.seasons.some((s) => s !== season)) set({ season, episodes: next.length === can.length ? null : next });
  };
  return (
    <Block style={{ marginTop: pt(14), gap: pt(6) }}>
      <W size={11.5} high={15} weight="500" tone="label2">{season ? `Season ${season}` : 'Specials'}</W>
      {eps.error ? <Bad>{problem(eps.error) ?? "The episodes didn't load."}</Bad> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: pt(6) }}>
          {(eps.data ?? []).map((e) => { const on = now.includes(e.number), says = `${e.name}${e.here ? ', here already' : !e.out && e.airs ? `, out ${day(e.airs)}` : ''}`, box = { minWidth: pt(48), height: pt(44), alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: pt(6) }, name = `Season ${season}, episode ${e.number}${says && `, ${says.replace(/^, /, '')}`}`;
            return e.here ? <View key={e.number} accessible accessibilityLabel={name} style={[box, { borderRadius: pt(10), boxShadow: `inset 0 0 0 ${pt(0.5)}px ${C.sep}` }]}><W size={11.5} high={15} weight="600" num tone="ready">{String(e.number)}</W></View>
              : <Spot key={e.number} look="season" round={pt(10)} role="checkbox" label={name} state={{ checked: on }} ground={on ? undefined : C.fill} edge={on ? `inset 0 0 0 ${pt(1.5)}px ${C.label}` : undefined} onPress={() => flip(e.number)} inner={box}><W size={11.5} high={15} weight="600" num tone={on ? 'label' : 'label2'}>{String(e.number)}</W></Spot>; })}
        </View>
      )}
    </Block>
  );
}

/** Afterwards: the same lines, without anything to press. */
function Asked(v: Sees) {
  return (
    <View style={{ marginBottom: pt(28) }}>
      <View style={{ marginBottom: pt(9) }}><Name>What was asked for</Name></View>
      <Card>{asked(v).map((f) => <View key={f.key} accessible style={{ flexDirection: 'row', gap: pt(12), minHeight: pt(46), alignItems: 'center', paddingHorizontal: pt(16), paddingVertical: pt(11) }}><W size={14.5} high={19} weight="500" tone="label2" style={{ width: pt(84) }}>{f.label}</W>{f.path ? <W size={13.2} high={19} tone="label2" style={{ ...MONO, flexShrink: 1, letterSpacing: 0 }}>{f.value}</W> : <W size={14.5} high={19} weight="600">{f.value}</W>}{!!f.more && <W size={11.5} high={15} weight="500" tone="label2" style={{ flexShrink: 1 }}>{f.more}</W>}</View>)}</Card>
    </View>
  );
}

// ---------- Another release ----------

function Ways(v: Sees) {
  const w = otherWays(v), card = useCard();
  if (!w) return null;
  return (
    <View style={{ marginBottom: pt(28) }}>
      <View style={{ marginBottom: pt(9) }}><Name>{w.head}</Name></View>
      <View style={{ borderRadius: pt(20), backgroundColor: card, boxShadow: EDGE, paddingBottom: pt(8) }}>
        <Calm style={{ flexDirection: 'row', alignItems: 'center', gap: pt(14), minHeight: pt(70), paddingVertical: pt(11), paddingHorizontal: pt(18) }}>
          <Glyph name="list" /><View style={{ flex: 1 }}><W size={14.5} high={19} weight="600">Choose the release yourself</W><W size={11.5} high={15} weight="500" tone="label2">Press one to see what it gets</W></View>
          <B label={`See all ${many(w.all, 'release')}`} onPress={() => openSheet(() => <Releases p={v.p} />)}>{`All ${w.all}`}</B>
        </Calm>
        <View accessibilityRole="radiogroup" accessibilityLabel="Release" style={{ paddingHorizontal: pt(8) }}>
          {w.offers.map((o) => <Calm key={`${o.of.indexerId} ${o.of.name || o.of.size}`}><Spot look="hit" round={pt(12)} role="radio" ground={o.on ? C.fill : undefined} state={{ checked: o.on, selected: o.on }} label={`${o.name}, ${gb(o.of.size)}. ${o.says}`} onPress={o.press} inner={{ minHeight: pt(60), flexDirection: 'row', alignItems: 'center', gap: pt(12), paddingLeft: pt(11), paddingRight: pt(8), paddingVertical: pt(9) }}><Offer on={o.on} name={o.name} says={o.says} size={gb(o.of.size)} /></Spot></Calm>)}
        </View>
      </View>
    </View>
  );
}
function Offer({ on, name, says, size }: { on: boolean; name: string; says: string; size: string }) {
  const c = useInk(), here = useOn();
  return (
    <>
      <View style={{ width: pt(20), height: pt(20), borderRadius: pt(10), alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.label : undefined, borderWidth: on ? 0 : pt(1.5), borderColor: c.label3 }}>{on && <Sign name="check" size={12} color={here ? '#fff' : '#111316'} bold={3.4} />}</View>
      <View style={{ flex: 1, minWidth: 0 }}><W size={14.5} high={19} weight="600">{name}</W><W size={11.5} high={15} weight="500" tone="label2">{says}</W></View>
      <W size={14.5} high={19} weight="600" num>{size}</W>
    </>
  );
}
/** Every release the indexers offer. OK takes one. */
function Releases({ p }: { p: RequestPage }) {
  const r = useReleases(p, question, () => frame.shut()), [all, setAll] = useState(false), no = all ? r.refused : r.refused.slice(0, 40);
  const one = (o: OfferView, first: boolean) => { const s = releaseSays(o, p); return <Row key={o.id} first={first} title={s.name} label={`${s.name}. ${s.facts}. ${s.why}${s.chosen ? '. Chosen' : ''}`} chosen={s.chosen || undefined} chevron={false} onPress={s.chosen || r.busy ? () => {} : () => void r.take(o)} sub={<Release facts={s.facts} why={s.why} fits={o.fits} name={o.name} />} />; };
  return (
    <Sheet title={`Releases of ${p.request.titleName}`} width={640}>
      <Says>{r.says}</Says>
      {r.wrong && <Note tone="fail" title={r.wrong} after={14} />}
      {r.fits.length > 0 && <Group head="Fits">{r.fits.map((o, i) => one(o, !i))}</Group>}
      {no.length > 0 && <Group head="Refused" foot="You can still take one of these for this title only.">{no.map((o, i) => one(o, !r.fits.length && !i))}</Group>}
      {no.length < r.refused.length && <B onPress={() => setAll(true)}>{`Show all ${r.refused.length}`}</B>}
    </Sheet>
  );
}
function Release({ facts, why, fits, name }: { facts: string; why: string; fits: boolean; name: string }) {
  return <><W size={11.5} high={15} weight="500" tone="label2" num>{facts}</W><View style={{ flexDirection: 'row', gap: pt(5), marginTop: pt(2) }}><Sign name={fits ? 'check' : 'close'} size={15} tone={fits ? 'ready' : 'need'} bold={2.6} /><W size={11.5} high={15} weight="500" tone={fits ? 'ready' : 'need'} style={{ flex: 1 }}>{why}</W></View>{!!name && <W size={12} high={17} tone="label2" numberOfLines={2} style={{ ...MONO, letterSpacing: 0, marginTop: pt(2) }}>{name}</W>}</>;
}

// ---------- The rest ----------

/** movo was to replace a film from before it and didn't, so both are here. */
function Both({ p, act }: Sees) {
  const old = p.old, tell = (gone: OldFile | null) => act.mutate({ act: 'old', body: { delete: gone } satisfies OldChoice });
  return <Note tone="need" title="Two copies are here" actions={[old && <B key="d" busy={act.isPending} onPress={() => void question(deleteOld(old)).then((yes) => { if (yes) tell(old); })}>Delete the old one</B>, <B key="k" onPress={() => { if (!act.isPending) tell(null); }}>Keep both</B>]}>{`${p.both}${old ? ` The older one is ${oldPath(old)}.` : ''}`}</Note>;
}
/** What was asked back, and a yes or a no for whoever it is for. */
function Talk({ p, me }: { p: RequestPage; me: string }) {
  const act = useDo(p.request.id), card = useCard(), answer = (yes: boolean) => act.mutate({ act: 'answer', body: { yes } });
  return (
    <View style={{ borderRadius: pt(20), backgroundColor: card, boxShadow: EDGE, padding: pt(16), gap: pt(14), marginBottom: pt(28) }}>
      {p.talk.map((q) => (
        <View key={q.id} style={{ flexDirection: 'row', gap: pt(12) }}>
          <Face of={q.from} size={30} />
          <View style={{ flex: 1, gap: pt(4) }}>
            <W size={14.5} high={19} weight="500">{q.text}</W>
            {q.answer !== null ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(7) }}><Face of={q.to} size={24} /><W size={11.5} high={15} weight="500" tone="label2" style={{ flexShrink: 1 }}>{`${q.to.name}: ${q.answer ? q.yes : 'No'}`}</W></View> : q.to.id === me ? <Calm style={{ flexDirection: 'row', gap: pt(14), marginTop: pt(6) }}><B main busy={act.isPending} onPress={() => answer(true)}>Yes</B><B busy={act.isPending} onPress={() => answer(false)}>No</B></Calm> : <W size={11.5} high={15} weight="500" tone="label2">{`Waiting for ${q.to.name}`}</W>}
          </View>
        </View>
      ))}
      {problem(act.error) && <Note tone="fail" title={problem(act.error)!} after={0} />}
    </View>
  );
}
/** Everything that happened to it, the newest first. */
function Story({ p, first }: { p: RequestPage; first: boolean }) {
  const [open, setOpen] = useState(false), room = useContext(InRoom), box = useRef<ComponentRef<typeof View>>(null), steps = p.request.steps;
  // Nothing in it can be chosen, so the page has to come to it by itself
  const show = () => box.current?.measureInWindow((_x, y, _w, h) => { const over = y + h - pt(HIGH - 40); if (over > 0) room?.to?.((room?.far ?? 0) + Math.min(over, y - pt(170))); });
  return (
    <View>
      <Calm style={{ alignItems: 'flex-start' }}>
        <Spot look="button" round={pt(22)} first={first} label="What happened" state={{ expanded: open }} onPress={() => setOpen(!open)} inner={{ height: pt(44), justifyContent: 'center', paddingHorizontal: pt(16) }}>
          {/* It begins where the lines around it begin, until it is chosen */}
          {(on) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(8), transform: [{ translateX: on ? 0 : pt(-16) }] }}><W size={14.5} high={19} weight="700">What happened</W><View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><Sign name="down" size={17} tone="label2" /></View></View>}
        </Spot>
      </Calm>
      {open && <View ref={box} collapsable={false} onLayout={() => requestAnimationFrame(show)} style={{ marginTop: pt(13), gap: pt(12), paddingBottom: pt(10) }}>{steps.map((s, i) => <View key={i} accessible style={{ flexDirection: 'row', gap: pt(12) }}><View style={{ width: pt(8), height: pt(8), borderRadius: pt(4), marginTop: pt(7), backgroundColor: i === steps.length - 1 ? C.label : C.fill2 }} /><View style={{ flex: 1 }}><W size={14.5} high={19} weight="500">{s.text}</W><W size={11.5} high={15} weight="500" tone="label2">{ago(s.at)}</W></View></View>).reverse()}</View>}
    </View>
  );
}
