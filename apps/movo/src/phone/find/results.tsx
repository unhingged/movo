import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { runs, usePerson } from '@/api/client';
import { useCarryOn, useSeenTitles } from '@/api/play';
import { useMine } from '@/api/titles';
import type { MakerView, TitleCard } from '@/api/types';
import { Bar, Button, Card, Face, Flow, Group, Lifts, Opens, Poster, Press, Row } from '@/kit';
import { CORNER, Icon, list, many, SIZE, T, useColours, useLarge, usePane } from '@/look';
import { prepare } from './ahead';
import { FIRST_TEN, page, Says, Shot, under, usePlay } from './cards';
import type { Shown } from './finding';
import { part, rest } from './watch';
import { comes, coming, dated, here, kindOf } from './words';

/** The most of a list before "Show all". */
const FEW = 8;
const knownFor = (p: MakerView) => p.knownFor.replace(/, (?=[^,]*$)/, ' and ');

/** Who says yes. */
const useBoss = () => useMine().data?.boss ?? 'whoever runs movo';

// ---------- One result ----------

/** What two rows of results have in common: a picture and words that open the page, and one button beside them. */
function Line({ of: id, label, img, half, title, sub, state, at, trail, press }: { of: string; label: string; img: ReactNode; /** The picture is as wide as the words */ half?: boolean; title: string; sub: string; state?: ReactNode; at?: number; /** The button. Without one the row has the arrow */ trail?: ReactNode; press?: () => void }) {
  const large = useLarge(), near = () => prepare(id);
  return (
    <View style={{ flexDirection: large ? 'column' : 'row', alignItems: large ? 'stretch' : 'center' }}>
      <Opens to={page(id)} before={() => { press?.(); near(); }}>{(open) => <Press label={label} hint="Opens its page" sink={1} style={large ? undefined : { flex: 1 }} onNear={near} onPress={open}>
        <View style={{ flexDirection: 'row', alignItems: large ? 'flex-start' : 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14 }}>
          {half ? <View style={{ flex: 1 }}><Lifts shape={16 / 9}>{img}</Lifts></View> : <Lifts>{img}</Lifts>}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T style={{ fontWeight: '600' }}>{title}</T>
            {sub !== '' && <T kind="small" tone="label2" num>{sub}</T>}
            {state}
            {!!at && <View style={{ marginTop: 8 }}><Bar at={at} high={4} /></View>}
          </View>
          {!trail && <Icon name="next" size={17} tone="label3" bold={2.4} />}
        </View>
      </Press>}</Opens>
      {trail && <View style={large ? { paddingHorizontal: 14, paddingBottom: 14 } : { marginRight: 14 }}>{trail}</View>}
    </View>
  );
}

/** Something that can be watched now: the round button plays it, everything else opens its page. */
function Hit({ of: t, press, by }: { of: TitleCard; press: () => void; /** Who of the names is in it */ by?: string }) {
  const c = useColours(), play = usePlay(), x = useCarryOn().data?.find((y) => y.titleId === t.id), seen = useSeenTitles().data?.find((y) => y.titleId === t.id);
  const what = x ? rest(x) : seen?.watched ? 'You have watched it' : t.kind === 'series' ? (t.standing.seasonsHere > 0 ? many(t.standing.seasonsHere, 'season') : t.year ? String(t.year) : '') : dated(t), says = [what, by && `with ${by}`].filter(Boolean).join(', ');
  return (
    <Line of={t.id} label={`${t.name}. ${says}`} title={t.name} sub={says} at={x?.at ? part(x) : 0} half img={<Shot id={t.id} name={t.name} round={CORNER.cover(10)} season={x?.season} episode={x?.episode} still={!!x && x.episode !== null} />} press={press}
      trail={<Press label={`${x?.at ? 'Carry on with' : 'Watch'} ${t.name}`} round={22} style={{ alignSelf: 'flex-start' }} onPress={() => { press(); play(t.id, x); }}><View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={17} solid /></View></Press>} />
  );
}

/** The button for something that isn't here, on every page the same: whoever runs movo gets it, a member asks for it, and a viewer has none. season: this one is ticked in the window. */
export function AskFor({ of: t, season, press, wide }: { of: TitleCard; season?: number | null; press?: () => void; wide?: boolean }) {
  const me = usePerson(), admin = runs(me), router = useRouter(), large = useLarge();
  if (me.role === 'viewer') return null;
  return <Button wide={wide} style={wide || large ? undefined : { alignSelf: 'center' }} icon={admin ? 'download' : 'plus'} label={`${admin ? 'Get' : 'Ask for'} ${t.name}${season ? `, season ${season}` : ''}`} onPress={() => { press?.(); router.push({ pathname: '/sheet/ask', params: { id: t.id, ...(season ? { seasons: String(season) } : {}) } }); }}>{admin ? 'Get' : 'Ask'}</Button>;
}

/** Something that isn't here: how far it is, or a button to ask for it. */
export function Wish({ of: t, press, season, what, by }: { of: TitleCard; press?: () => void; season?: number | null; /** What stands under its name instead of its kind and year */ what?: string; by?: string }) {
  const me = usePerson(), w = coming(t.standing), says = [what ?? (t.comes ? comes(t.comes) : [kindOf(t.kind), t.year && String(t.year)].filter(Boolean).join(', ')), by && `with ${by}`].filter(Boolean).join(', ');
  return (
    <Line of={t.id} label={[t.name, says, w?.text ?? 'Not here yet'].filter(Boolean).join(', ')} title={t.name} sub={says} state={w && <Says of={w} />} press={press}
      img={<Poster id={t.id} title={t.name} size="s" quiet round={CORNER.cover(8)} none={!t.hasPoster} style={{ width: 64, height: 96 }} />} trail={w || me.role === 'viewer' ? undefined : <AskFor of={t} season={season} press={press} />} />
  );
}

/** The heading over what isn't here, and what this person can do about it. */
export function NotHere({ style }: { style?: StyleProp<ViewStyle> }) {
  const me = usePerson(), boss = useBoss(), c = useColours();
  const text = runs(me) ? 'Press Get, and movo looks for it right away.' : me.role === 'viewer' ? `Tell ${boss} if you want one of them.` : !me.skipsApproval ? `Ask, and ${boss} decides. You hear when it's here.` : "Ask, and you hear when it's here.";
  return <View style={[{ marginHorizontal: 4, borderTopWidth: 1, borderTopColor: c.sep, paddingTop: 28, marginBottom: 14 }, style]}><T kind="name" accessibilityRole="header" style={{ fontSize: 26, lineHeight: 30, letterSpacing: -0.88 }}>Not here yet</T><T kind="small" tone="label2" style={{ marginTop: 3 }}>{text}</T></View>;
}

// ---------- The whole answer ----------

/** What was meant when the words have a slip. Otherwise the results speak for themselves. */
export function Found({ of: s, q, onExact, onWords }: { of: Shown; q: string; onExact: () => void; onWords: (w: string) => void }) {
  if (!s.instead && !(s.meant && !s.asking)) return null;
  const link = (text: string, go: () => void) => <Press role="link" label={text} round={8} onPress={go}><View style={{ minHeight: 44, marginTop: -10, marginBottom: -4, justifyContent: 'center' }}><T kind="strong" style={{ textDecorationLine: 'underline' }}>{text}</T></View></Press>;
  return (
    <View style={{ marginHorizontal: 4, marginTop: -6, marginBottom: 10, alignItems: 'flex-start' }}>
      <T tone="label2" accessibilityLiveRegion={s.asking ? 'none' : 'polite'}>{s.instead ? <>Showing results for <T kind="strong" tone="label2">{s.instead}</T>.</> : 'Did you mean something else?'}</T>
      {s.instead ? link(`Search for "${q}" instead`, onExact) : link(s.meant!, () => onWords(s.meant!))}
    </View>
  );
}

/** What can be watched comes first, then what somebody can ask for, and after that the people and what they are in. */
export function Results({ of: s, q, press, onName }: { of: Pick<Shown, 'titles' | 'people' | 'with' | 'more' | 'called' | 'exactly'>; q: string; press: () => void; onName: (p: MakerView) => void }) {
  const [every, setEvery] = useState(false), now = s.titles.filter(here), no = s.titles.filter((t) => !here(t)), had = new Set(s.titles.map((t) => t.id)), via = s.with.filter((w) => !had.has(w.title.id)), people = s.exactly ? [] : s.people.slice(0, 5), further = [...no.slice(FEW), ...s.more];
  useEffect(() => setEvery(false), [q]);
  return (
    <View accessibilityLiveRegion="polite">
      {now.length > 0 && <Group moves full head="To watch now">{(every ? now : now.slice(0, FEW)).map((t) => <Hit key={t.id} of={t} press={press} />)}</Group>}
      {now.length > FEW && !every && <View style={{ marginTop: -14, marginBottom: 28, alignItems: 'flex-start' }}><Button onPress={() => setEvery(true)}>{`Show all ${now.length}`}</Button></View>}
      {no.length > 0 && <Group moves full head="Not here yet">{no.slice(0, FEW).map((t) => <Wish key={t.id} of={t} press={press} />)}</Group>}
      {s.called && <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginTop: -16, marginBottom: 22 }}>{`${s.titles[0]?.name ?? q} is also called ${s.called}.`}</T>}
      {people.length > 0 && <Group moves head="People">{people.map((p) => <Row key={p.id} img={<Face of={{ id: String(p.id), name: p.name }} />} title={p.name} sub={p.titles != null ? many(p.titles, 'title') : p.knownFor ? `Known for ${knownFor(p)}` : undefined} label={p.knownFor ? `${p.name}, known for ${knownFor(p)}` : p.name} onPress={() => onName(p)} />)}</Group>}
      {via.length > 0 && <Group moves full head={s.exactly ? `With ${s.exactly}` : 'With them in it'}>{via.map(({ title: t, names }) => (here(t) ? <Hit key={t.id} of={t} press={press} by={list(names)} /> : <Wish key={t.id} of={t} press={press} by={list(names)} />))}</Group>}
      {further.length > 0 && <Flow comes><T kind="head" style={{ marginHorizontal: 4, marginBottom: 12 }}>More titles</T><Covers of={further} press={press} /></Flow>}
    </View>
  );
}

/** What comes nearest when nothing matches. */
export function Nearest({ of, press }: { of: TitleCard[]; press: () => void }) {
  return <Group full head="The nearest titles">{of.slice(0, FEW).map((t) => (here(t) ? <Hit key={t.id} of={t} press={press} /> : <Wish key={t.id} of={t} press={press} />))}</Group>;
}

/** How many covers stand next to each other. */
function useColumns() { const { width } = usePane(), large = useLarge(); return large ? 2 : width < 700 ? 3 : Math.max(4, Math.floor((width - 32) / 156)); }
/** Covers in lines, inside a page that scrolls already. */
function Many({ children }: { children: ReactNode[] }) {
  const n = useColumns(), lines = Array.from({ length: Math.ceil(children.length / n) }, (_, i) => children.slice(i * n, (i + 1) * n));
  return <View style={{ gap: 16 }}>{lines.map((l, i) => <View key={i} style={{ flexDirection: 'row', gap: SIZE.gap }}>{Array.from({ length: n }, (_, k) => <View key={k} style={{ flex: 1 }}>{l[k]}</View>)}</View>)}</View>;
}
/** soon, plain: as in the row they come from. places: the first ten have their number. */
export function Covers({ of, press, soon, plain, places }: { of: TitleCard[]; press?: () => void; soon?: boolean; plain?: boolean; places?: boolean }) {
  return <Many>{of.map((t, i) => <Card key={t.id} place={places && i < FIRST_TEN ? i + 1 : undefined} id={t.id} title={t.name} none={!t.hasPoster} {...under(t, { soon, plain })} to={page(t.id)} onNear={() => prepare(t.id)} onPress={() => { press?.(); prepare(t.id); }} />)}</Many>;
}
