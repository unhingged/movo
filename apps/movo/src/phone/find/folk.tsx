/* Who made a title and who is in it, after prototype/title: the row on its page, everybody, and somebody's own page. */
import { Stack, useRouter } from 'expo-router';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { FlatList, Platform, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { runs, usePerson, useReach } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { groupsOf, knowsAll, peopleOf, prepareEverybody, prepareMaker, useEverybody, useMaker } from '@/api/titles';
import type { Credit, TitleCard, TitleView } from '@/api/types';
import { Bones, Button, Closes, Flow, Lifts, Opens, Page, Poster, Press, useBarOver, usePhase, Who } from '@/kit';
import { DROID } from '@/kit/Droid';
import { CORNER, Icon, Side, SIZE, T, useColours, useCover, useEdge, useLarge, usePad } from '@/look';
import { Light } from '@/phone/parts/Light';
import { prepare } from './ahead';
import { page, Says, usePlay } from './cards';
import { FromDatabase } from './data';
import { H2, Section } from './heads';
import { plays, verb } from './watch';
import { coming, here as isHere } from './words';

/** Somebody's page. Their name and picture are known where one comes from, so they stand there at once. from: the title whose light it has. */
export const personPage = (p: Credit, from?: string) => ({ pathname: '/person/[id]' as const, params: { id: String(p.id), name: p.name, ...(p.hasPicture ? { pic: '1' } : {}), ...(from ? { from } : {}) } });

/** The row "Cast and crew". The heading leads to everybody, when this movo knows them. */
export function Folk({ of: t }: { of: TitleView }) {
  const router = useRouter(), large = useLarge(), pad = usePad(), edge = useEdge(), /* A tablet shows the first twelve, and the heading leads to the others */ all = peopleOf(t).slice(0, pad ? 12 : undefined), cover = useCover(), /* On a phone they stand under each other with the covers of the page */ width = !pad ? cover : large ? 148 : 120, gap = pad ? 22 : SIZE.gap;
  if (!all.length) return null;
  return (
    <Section>
      <H2 aloud="Cast and crew, everybody" onNear={() => prepareEverybody(t.id)} onPress={knowsAll(t) ? () => router.push({ pathname: '/cast/[id]', params: { id: t.id, name: t.name } }) : undefined}>Cast and crew</H2>
      <FlatList
        horizontal data={all} keyExtractor={(p, i) => `${p.id} ${i}`} showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={width + gap} initialNumToRender={pad ? 8 : 4} windowSize={5} getItemLayout={(_, i) => ({ length: width + gap, offset: (width + gap) * i, index: i })}
        /* A picture that comes back from its page is larger than its row, until it lands */ style={{ marginHorizontal: -edge, overflow: 'visible' }} contentContainerStyle={{ paddingHorizontal: pad ? edge : edge + 4, paddingVertical: 4, gap }}
        renderItem={({ item: p }) => <Round of={p} from={t.id} width={width} />}
      />
    </Section>
  );
}

/** Somebody as a round picture with their name and their part under it. It grows into their page. */
export function Round({ of: p, from, width }: { of: Credit; from: string; width: number }) {
  const large = useLarge(), pad = usePad(), /* A long name has to stay in one piece in a narrow place */ small = !large && (DROID || (!pad && width < 108));
  return (
    <Opens to={personPage(p, from)} before={() => prepareMaker(p.id)}>{(open) => (
      <Press label={[p.name, p.as].filter(Boolean).join(', ')} hint="Shows what they are in" round={20} sink={DROID ? 1 : 0.96} onNear={() => prepareMaker(p.id)} onPress={open} style={{ width }}>
        <Lifts shape={1}><Who of={p} size={width} round={width / 2} /></Lifts>
        <T center textBreakStrategy="balanced" style={{ marginTop: 10, fontSize: small && !pad ? 15 : 16, lineHeight: 20, fontWeight: '600', letterSpacing: small ? -0.33 : -0.22 }}>{p.name}</T>
        {!!p.as && <T kind="small" tone="label2" center textBreakStrategy="balanced" numberOfLines={pad ? 2 : undefined} style={{ marginTop: 2, fontSize: pad ? 15 : 14, lineHeight: pad ? 19 : 18 }}>{p.as}</T>}
      </Press>
    )}</Opens>
  );
}

const Rule = () => { const c = useColours(); return <View style={{ position: 'absolute', top: 0, left: 74, right: 0, height: 1, backgroundColor: c.sep }} />; };

// ---------- Everybody ----------

/** So many are there from the first moment. The others come when the page stands, or it would be late. */
const FEW = 9;
export function EverybodyPage({ id, name }: { id: string; name: string }) {
  const q = useEverybody(id), phase = usePhase(), [all, setAll] = useState(false);
  useEffect(() => { if (phase !== 'stands' || !q.data) return; const n = setTimeout(() => setAll(true), 60); return () => clearTimeout(n); }, [phase, !!q.data]);
  let left = all ? Infinity : FEW;
  return (
    <Page title="Cast and crew" large>
      <Light within of={id} much={0.8} />
      {name !== '' && <T tone="label2" style={{ marginHorizontal: 4, marginTop: DROID ? -10 : 0, marginBottom: 22 }}>{name}</T>}
      <FromDatabase of={q} like="rows">{(e) => groupsOf(e).map(([head, people]) => {
        const some = people.slice(0, left); left -= some.length;
        return some.length > 0 && <Section key={head}><H2>{head}</H2><View style={{ marginTop: -4, marginHorizontal: 4 }}>{some.map((p, i) => <One key={`${p.id} ${i}`} of={p} from={id} first={!i} />)}</View></Section>;
      })}</FromDatabase>
    </Page>
  );
}
function One({ of: p, from, first }: { of: Credit; from: string; first: boolean }) {
  return (
    <Opens to={personPage(p, from)} before={() => prepareMaker(p.id)}>{(open) => (
      <Press label={[p.name, p.as].filter(Boolean).join(', ')} hint="Shows what they are in" round={12} sink={0.985} onNear={() => prepareMaker(p.id)} onPress={open}>
        {!first && <Rule />}
        <View style={{ minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 }}>
          <Lifts shape={1}><Who of={p} size={60} round={30} /></Lifts>
          <View style={{ flex: 1, minWidth: 0 }}><T style={{ fontWeight: '600' }}>{p.name}</T>{!!p.as && <T kind="small" tone="label2">{p.as}</T>}</View>
          <Icon name="next" size={15} tone="label3" bold={2.8} />
        </View>
      </Press>
    )}</Opens>
  );
}

// ---------- Somebody ----------

/** The bar says the name once the one on the page is gone. */
function Named({ title, past }: { title: string; past: boolean }) {
  const c = useColours(), beside = useContext(Side) > 0;
  useBarOver(title, past);
  return beside || Platform.OS === 'android' ? null : <Stack.Screen options={{ headerTitle: past ? title : '', headerTintColor: c.label }} />;
}
/** Their picture and their name. It is also what grows out of their small picture on Android (first.tsx). */
export function Head({ id, name, pic, children }: { id: string; name: string; pic: boolean; children?: ReactNode }) {
  const pad = usePad(), { top } = useSafeAreaInsets();
  return (
    <View style={{ alignItems: 'center', paddingTop: (pad ? 96 : top + (DROID ? 54 : 48)) + 4, paddingBottom: 34 }}>
      <View style={{ borderRadius: 78, boxShadow: '0 18px 44px -18px rgba(0,0,0,.5)' }}><Who of={{ id: Number(id), name, hasPicture: pic }} size={156} /></View>
      <T kind="big" center textBreakStrategy="balanced" style={{ marginTop: 18, fontSize: 30, lineHeight: 35, letterSpacing: -0.9 }}>{name}</T>
      {children}
    </View>
  );
}
export function PersonPage({ id, name, pic, from }: { id: string; name: string; pic: boolean; from?: string }) {
  const q = useMaker(id), x = q.data, phase = usePhase(), [past, setPast] = useState(false), called = x?.name ?? name, me = usePerson(), here = x?.titles.filter(isHere) ?? [], rest = x?.titles.filter((t) => !isHere(t)) ?? [];
  return (
    <Page title={called} art="bare" onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => setPast(e.nativeEvent.contentOffset.y > 200)}>
      <Closes />
      <Light within of={from} much={0.8} />
      <Named title={called} past={past} />
      <Head id={id} name={called} pic={x?.hasPicture ?? pic}>{x ? !!x.does && <Flow comes><T tone="label2" center style={{ marginTop: 4 }}>{x.does}</T></Flow> : null}</Head>
      {phase === 'stands' && (x ? (
        <Flow comes>
          {here.length > 0 && <Section><H2>In your library</H2><View style={{ marginTop: -4, marginHorizontal: 4 }}>{here.map((t, i) => <Work key={t.id} of={t} as={x.parts?.[t.id]} first={!i} here />)}</View></Section>}
          {rest.length > 0 ? <Section><H2>{here.length ? 'Also known for' : 'Known for'}</H2><View style={{ marginTop: -4, marginHorizontal: 4 }}>{rest.map((t, i) => <Work key={t.id} of={t} as={x.parts?.[t.id]} first={!i} viewer={me.role === 'viewer'} />)}</View></Section>
            : <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginBottom: 30 }}>{`movo doesn't know of anything else ${here.length ? 'with this person' : 'yet'}.`}</T>}
        </Flow>
      ) : q.error ? <FromDatabase of={q}>{() => null}</FromDatabase> : <Bones like="rows" />)}
    </Page>
  );
}
/** One title of theirs. What is here plays, and the rest can be asked for. */
function Work({ of: t, as, first, here, viewer }: { of: TitleCard; as?: string; first: boolean; here?: boolean; viewer?: boolean }) {
  const c = useColours(), router = useRouter(), large = useLarge(), play = usePlay(), admin = runs(usePerson()), far = useReach() === 'gone', p = usePlayTitle(t.id, !!here).data, way = here ? null : coming(t.standing), get = admin ? 'Get' : 'Ask for';
  const end = here ? <Press label={`${verb(p).startsWith('Carry on') ? 'Carry on with' : 'Watch'} ${t.name}`} round={24} onPress={() => play(t.id, plays(p))}><View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}><View style={{ marginLeft: 2 }}><Icon name="play" size={18} solid /></View></View></View></Press>
    : way ? <Says of={way} /> : viewer ? null : <Button height={DROID ? 48 : 44} words={15} disabled={far} label={`${get} ${t.name}`} onPress={() => router.push({ pathname: '/sheet/ask', params: { id: t.id } })}>{admin ? 'Get it' : 'Ask for it'}</Button>;
  return (
    <Opens to={page(t.id)} before={() => prepare(t.id)}>{(open) => (
      <View style={{ minHeight: 104, flexDirection: large ? 'column' : 'row', alignItems: large ? 'stretch' : 'center', gap: large ? 0 : 12, paddingBottom: large ? 12 : 0 }}>
        {!first && <Rule />}
        <Press label={[t.name, t.year && String(t.year), as].filter(Boolean).join(', ')} round={12} sink={0.985} onNear={() => prepare(t.id)} onPress={open} style={large ? undefined : { flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 }}>
            <Lifts><Poster id={t.id} title={t.name} quiet none={!t.hasPoster} round={CORNER.cover(9)} style={{ width: 60, height: 90, aspectRatio: undefined }} /></Lifts>
            <View style={{ flex: 1, minWidth: 0 }}><T style={{ fontWeight: '600' }}>{t.name}{t.year ? <T tone="label2">{` ${t.year}`}</T> : null}</T>{!!as && <T kind="small" tone="label2">{as}</T>}</View>
          </View>
        </Press>
        {end && <View style={large ? { marginLeft: 74, alignItems: 'flex-start' } : undefined}>{end}</View>}
      </View>
    )}</Opens>
  );
}
