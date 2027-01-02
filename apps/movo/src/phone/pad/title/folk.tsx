/* Everybody who made a title, and somebody's own page, on a tablet, after prototype/title/pad.js. The row on the page of a title is find/folk.tsx. */
import { useRouter } from 'expo-router';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { runs, usePerson, useReach } from '@/api/client';
import { groupsOf, useEverybody, useMaker } from '@/api/titles';
import type { TitleCard } from '@/api/types';
import { Bones, Button, Closes, Flow, Lifts, Opens, Page, Poster, Press, toneOf, useBarOver, usePhase, Who } from '@/kit';
import { DROID } from '@/kit/Droid';
import { Scrolled } from '@/kit/Stretch';
import { Icon, T, useBeside, useColours, useEdge, useLarge, usePane } from '@/look';
import { prepare } from '@/phone/find/ahead';
import { page } from '@/phone/find/cards';
import { FromDatabase } from '@/phone/find/data';
import { Round } from '@/phone/find/folk';
import { H2, Section } from '@/phone/find/heads';
import { useDown } from '@/phone/find/lead';
import { coming, here as isHere } from '@/phone/find/words';
import { Light } from '@/phone/parts/Light';

/** As many as fit, none narrower than 140. */
function useCells(wide: number, gap: number) { const least = useLarge() ? 200 : 140, n = Math.max(1, Math.floor((wide + gap) / (least + gap))); return { n, width: Math.floor((wide - gap * (n - 1)) / n) }; }
const Grid = ({ gap: [row, column], children }: { gap: [number, number]; children: ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: row, columnGap: column }}>{children}</View>;

// ---------- Everybody ----------

/** So many are there from the first moment. The others come when the page stands, or it would be late. */
const FEW = 20;
export function PadEverybody({ id, name }: { id: string; name: string }) {
  const q = useEverybody(id), phase = usePhase(), [all, setAll] = useState(false), { width } = useCells(usePane().width - 2 * useEdge(), 20), size = Math.min(width, useLarge() ? 148 : 120);
  useEffect(() => { if (phase !== 'stands' || !q.data) return; const n = setTimeout(() => setAll(true), 60); return () => clearTimeout(n); }, [phase, !!q.data]);
  let left = all ? Infinity : FEW;
  return (
    <Page title="Cast and crew" large wide>
      <Light within of={id} much={0.8} />
      {name !== '' && <T tone="label2" style={{ marginBottom: 24, lineHeight: 22 }}>{name}</T>}
      <FromDatabase of={q} like="covers" columns={5}>{(e) => groupsOf(e).map(([head, people]) => {
        const some = people.slice(0, left); left -= some.length;
        return some.length > 0 && <Section key={head}><H2>{head}</H2><Grid gap={[30, 20]}>{some.map((p, i) => <View key={`${p.id} ${i}`} style={{ width, alignItems: 'center' }}><Round of={p} from={id} width={size} /></View>)}</Grid></Section>;
      })}</FromDatabase>
    </Page>
  );
}

// ---------- Somebody ----------

const SIDE = 220, BESIDE = 48, /* Android cuts letters off where their line ends, and these lines are low */ WHOLE = DROID ? ({ overflow: 'visible' } as const) : {};
/** Their picture and their name: at the left while the others go by, and above them on a tablet that stands. It is also what grows out of their small picture on Android (find/first.tsx). */
export function PadMe({ id, name, pic, children }: { id: string; name: string; pic: boolean; children?: ReactNode }) {
  const beside = useBeside(), top = 92 + useDown(), of = { id: Number(id), name, hasPicture: pic };
  if (beside) return (
    <View style={{ width: SIDE, paddingTop: top, alignItems: 'center' }}>
      <Who of={of} size={200} />
      <T kind="big" center textBreakStrategy="balanced" style={{ marginTop: 18, fontSize: 26, lineHeight: 30, letterSpacing: -0.94, ...WHOLE }}>{name}</T>
      {children}
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 26, paddingTop: top, marginBottom: 34 }}>
      <Who of={of} size={150} />
      <View style={{ flex: 1, minWidth: 0 }}><T kind="big" textBreakStrategy="balanced" style={{ fontSize: 32, lineHeight: 36, letterSpacing: -1.15, ...WHOLE }}>{name}</T>{children}</View>
    </View>
  );
}
/** It stays where it is while the page goes by. A pull that closes the page takes it along. */
function Still({ children }: { children: ReactNode }) { const at = useContext(Scrolled), stays = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(0, at?.value ?? 0) }] })); return <Animated.View style={stays}>{children}</Animated.View>; }

export function PadPerson({ id, name, pic, from }: { id: string; name: string; pic: boolean; from?: string }) {
  const q = useMaker(id), x = q.data, phase = usePhase(), beside = useBeside(), down = useDown(), [past, setPast] = useState(false), called = x?.name ?? name, here = x?.titles.filter(isHere) ?? [], rest = x?.titles.filter((t) => !isHere(t)) ?? [], pane = usePane().width - 2 * useEdge(), cells = useCells(beside ? pane - SIDE - BESIDE : pane, 20);
  // Beside the titles the name never goes, so the bar has nothing to say
  useBarOver(called, past && !beside);
  const me = <PadMe id={id} name={called} pic={x?.hasPicture ?? pic}>{x ? !!x.does && <Flow comes><T tone="label2" center={beside} style={{ marginTop: beside ? 6 : 4, fontSize: 16, lineHeight: 22 }}>{x.does}</T></Flow> : null}</PadMe>;
  const works = (of: TitleCard[]) => <Grid gap={[26, 20]}>{of.map((t) => <Work key={t.id} of={t} as={x?.parts?.[t.id]} width={cells.width} />)}</Grid>;
  const all = phase === 'stands' && (x ? (
    <Flow comes>
      {here.length > 0 && <Section><H2>In your library</H2>{works(here)}</Section>}
      {rest.length > 0 && <Section><H2>{here.length ? 'Also known for' : 'Known for'}</H2>{works(rest)}</Section>}
      {!here.length && !rest.length && <T kind="small" tone="label2" style={{ marginBottom: 30 }}>{`movo doesn't know of anything with ${called || 'this person'} yet.`}</T>}
    </Flow>
  ) : q.error ? <FromDatabase of={q}>{() => null}</FromDatabase> : <Bones like="covers" columns={cells.n} />);
  return (
    <Page title={called} art="bare" wide onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => setPast(e.nativeEvent.contentOffset.y > 150)}>
      <Closes />
      <Light within of={from} much={0.8} />
      {beside ? <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: BESIDE }}><Still>{me}</Still><View style={{ flex: 1, minWidth: 0, paddingTop: 92 + down }}>{all}</View></View> : <>{me}{all}</>}
    </Page>
  );
}

/** One title of theirs: its cover opens it, and what isn't here can be asked for. Without a cover its name stands on a card, once. */
function Work({ of: t, as, width }: { of: TitleCard; as?: string; width: number }) {
  const c = useColours(), router = useRouter(), me = usePerson(), admin = runs(me), far = useReach() === 'gone', at = isHere(t), way = at ? null : coming(t.standing), sub = [as, t.year].filter(Boolean).join(', ');
  return (
    <View style={{ width }}>
      <Opens to={page(t.id)} before={() => prepare(t.id)}>{(open) => (
        <Press label={[t.name, sub, at ? 'in your library' : way ? way.text : ''].filter(Boolean).join(', ')} round={12} sink={DROID ? 1 : 0.97} onNear={() => prepare(t.id)} onPress={open}>
          <Lifts>{t.hasPoster ? <Poster id={t.id} title={t.name} quiet round={12} style={{ width }} /> : (
            <View style={{ width, aspectRatio: 2 / 3, justifyContent: 'space-between', padding: 12, borderRadius: 12, backgroundColor: c.fill2 }}><T kind="name" numberOfLines={5} style={{ fontSize: 17, lineHeight: 20, letterSpacing: -0.3 }}>{t.name}</T><Icon name={t.kind === 'series' ? 'tv' : 'film'} size={24} tone="label3" /></View>
          )}</Lifts>
          {t.hasPoster && <T numberOfLines={2} style={{ marginTop: 10, fontSize: 16, lineHeight: 20, fontWeight: '600' }}>{t.name}</T>}
          {sub !== '' && <T kind="small" tone="label2" style={{ marginTop: t.hasPoster ? 2 : 10, lineHeight: 19 }}>{sub}</T>}
        </Press>
      )}</Opens>
      {way ? <T kind="small" style={{ marginTop: 8, lineHeight: 20, fontWeight: '600', color: toneOf(c, way.tone) }}>{way.text}</T>
        : !at && me.role !== 'viewer' && <View style={{ marginTop: 10, alignItems: 'flex-start' }}><Button height={DROID ? 48 : 44} words={16} disabled={far} label={`${admin ? 'Get' : 'Ask for'} ${t.name}`} onPress={() => router.push({ pathname: '/sheet/ask', params: { id: t.id } })}>{admin ? 'Get it' : 'Ask for it'}</Button></View>}
    </View>
  );
}
