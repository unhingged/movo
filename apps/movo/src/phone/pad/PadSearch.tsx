import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, useWindowDimensions, View, type TextInput } from 'react-native';
import { usePerson } from '@/api/client';
import { usePlayTitle, useUnseen } from '@/api/play';
import { useDiscover, useKnown, useMaker } from '@/api/titles';
import type { MakerView, TitleCard } from '@/api/types';
import { Before, Button, Empty, Face, Group, Head, Lifts, Opens, Page, Poster, Press, Row, short, toast, Waiting, Wide } from '@/kit';
import { Blend } from '@/kit/Blend';
import { CORNER, Icon, LIFT, list, many, T, useColours, useDark, useLarge } from '@/look';
import { useActions } from '@/phone/find/actions';
import { prepare } from '@/phone/find/ahead';
import { page, Says, Titles, usePlay } from '@/phone/find/cards';
import { FromDatabase, Old } from '@/phone/find/data';
import { useFinding, type Shown, type Where } from '@/phone/find/finding';
import { called, TASTE } from '@/phone/find/narrow';
import { remember, save, useSearches } from '@/phone/find/searches';
import { plays, verb } from '@/phone/find/watch';
import { comes, here, kindOf, where } from '@/phone/find/words';
import { Light } from '@/phone/parts/Light';
import { More } from '@/phone/parts/More';
import { Within } from '@/phone/parts/Within';
import { PadCovers, useColumn } from './PadCovers';
import { SearchField } from './SearchField';

const MOST = 1000, IN: [Where, string][] = [['', 'All'], ['movie', 'Movies'], ['series', 'Series'], ['people', 'People'], ['library', 'In the library']];
const knownFor = (p: MakerView) => p.knownFor && `Known for ${p.knownFor.replace(/, (?=[^,]*$)/, ' and ')}`;

/** The search on a tablet, after web/src/slices/catalogue/Search.tsx: the field is the title, the best match is large, and the people stand beside it. */
export function PadSearch() {
  const from = useLocalSearchParams<{ q?: string; person?: string; at?: string; type?: string }>(), me = usePerson(), input = useRef<ComponentRef<typeof TextInput>>(null), [text, setText] = useState(from.q ?? ''), [q, setQ] = useState(from.q ?? ''), [where, setWhere] = useState<Where>(''), [exact, setExact] = useState(false), [person, setPerson] = useState<{ id: string; name: string } | null>(null);
  const words = text.trim(), { shown, look } = useFinding(person ? '' : text, person ? '' : q, words ? where : '', exact), bare = !shown.titles.length && !shown.people.length, [none, setNone] = useState(''), lit = useRef<string>(undefined);
  // No question with every letter, only when somebody pauses
  useEffect(() => { const t = setTimeout(() => setQ(words), words ? 260 : 0); return () => clearTimeout(t); }, [words]);
  // Nothing before and nothing yet: what was said stays until the next answer, or it would blink with every letter
  useEffect(() => { if (!shown.asking) setNone(bare ? words : ''); }, [shown.asking, bare, words]);
  // And what was found stays until there is something else, instead of an empty page in between
  const seen = useRef<Shown>(undefined), before = words && !person && bare && !none ? seen.current : undefined;
  useEffect(() => { if (!words || person) seen.current = undefined; else if (!shown.asking || !bare) seen.current = bare ? undefined : shown; }, [words, person, shown, bare]);
  const put = useCallback((to: string, who: { id: string; name: string } | null = null) => { setText(to); setQ(to.trim()); setPerson(who); setExact(false); setWhere(''); }, []);
  useEffect(() => { if (from.q) { put(from.q, from.person ? { id: from.person, name: from.q } : null); input.current?.blur(); } }, [from.q, from.person, from.at]);
  // Whoever pressed the field on another page wants to type
  useEffect(() => { if (from.type) { const t = setTimeout(() => input.current?.focus(), 350); return () => clearTimeout(t); } }, [from.type]);
  const type = (to: string) => { if (person && to !== person.name) setPerson(null); if (to !== text) setExact(false); if (!to) setWhere(''); setText(to); };
  const press = () => { if (words) void remember(me.id, words); }, name = (p: MakerView) => { press(); put(p.name, { id: String(p.id), name: p.name }); };
  if (!words) lit.current = undefined; else if (!shown.asking && !person) lit.current = shown.titles[0]?.id;
  return (
    <Page title="Search" wide most={MOST} field={<SearchField input={input} value={text} onChange={type} onEnter={() => { setQ(words); press(); }} busy={look.isFetching && shown.asking && !!words && !person} />}>
      <Light within of={lit.current} much={0.95} />
      <Within of={lit.current} much={0.95}>
        {person ? <Made of={person} press={press} />
          : words ? (
            <>
              <Bar of={shown} where={where} q={words} onWhere={setWhere} onExact={() => setExact(true)} onWords={(w) => put(w)} />
              <Old since={shown.old} />
              {look.error && !shown.titles.length ? <FromDatabase of={{ ...look, data: undefined }}>{() => null}</FromDatabase>
                : bare && none ? <Nothing q={none} of={shown} where={where} exact={exact} press={press} onClear={() => put('')} onAll={() => { setWhere(''); setExact(false); }} />
                  : bare && !before ? <Waiting say="Looking in the movie database" /> : <Before on={!!before}><Results of={before ?? shown} where={where} press={press} onName={name} onPeople={() => setWhere('people')} /></Before>}
              <More of={look} asking={shown.asking} says={shown.titles.length > 0} />
            </>
          ) : <Start onWords={put} />}
      </Within>
    </Page>
  );
}

/** Where to look, and what came of it. */
function Bar({ of: s, where, q, onWhere, onExact, onWords }: { of: Shown; where: Where; q: string; onWhere: (w: Where) => void; onExact: () => void; onWords: (w: string) => void }) {
  const c = useColours(), dark = useDark(), all = s.titles.length + s.more.length, some = [all > 0 && many(all, 'title'), s.people.length > 0 && !s.exactly && many(s.people.length, 'person', 'people'), s.further && 'more'].filter((x): x is string => !!x);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 10, marginTop: 6, marginBottom: 26 }}>
      <View accessibilityRole="tablist" accessibilityLabel="Where to look" style={{ flexDirection: 'row', flexWrap: 'wrap', padding: 3, borderRadius: 25, backgroundColor: c.fill }}>
        {IN.map(([k, name]) => { const n = k && s.count[k], on = k === where; return <Press key={k} role="tab" label={n ? `${name}, ${n}` : name} state={{ selected: on }} round={22} onPress={() => onWhere(k)}><View style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 5, ...(on ? { backgroundColor: c.chosen, boxShadow: LIFT.card[dark ? 'dark' : 'light'] } : {}) }}><T style={{ fontSize: 16, fontWeight: '600', color: n === 0 ? c.label2 : c.label }}>{name}</T>{!!n && <T tone="label2" num style={{ fontSize: 16 }}>{n}</T>}</View></Press>; })}
      </View>
      <View accessibilityLiveRegion="polite" style={{ flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 4 }}>
        {s.instead ? <><T tone="label2">Showing results for <T style={{ fontWeight: '600' }}>{s.instead}</T>.</T><Said onPress={onExact}>{`Search for "${q}" instead`}</Said></>
          : s.asking ? <T tone="label2">Looking in the movie database</T>
            : s.meant ? <><T tone="label2">{some.length ? `${list(some)}. Did you mean` : 'Did you mean'}</T><Said onPress={() => onWords(s.meant!)}>{`${s.meant}?`}</Said></>
              : some.length > 0 && <T tone="label2">{list(some)}</T>}
      </View>
    </View>
  );
}
const Said = ({ children, onPress }: { children: string; onPress: () => void }) => <Press role="link" label={children} round={6} onPress={onPress}><View style={{ minHeight: 44, justifyContent: 'center' }}><T style={{ fontWeight: '600', textDecorationLine: 'underline' }}>{children}</T></View></Press>;

function Results({ of: s, where, press, onName, onPeople }: { of: Shown; where: Where; press: () => void; onName: (p: MakerView) => void; onPeople: () => void }) {
  const room = useColumn(MOST), large = useLarge(), beside = room >= 780 && !large, one = (p: MakerView) => <Row key={p.id} img={<Face of={{ id: p.name, name: p.name }} />} title={p.name} sub={knownFor(p) || undefined} onPress={() => onName(p)} />;
  if (where === 'people') return <View style={{ maxWidth: 780 }}><Group>{s.people.map(one)}</Group></View>;
  const [t, ...rest] = s.titles, first = t ? undefined : s.people[0], who = s.exactly && !t ? [] : t ? s.people : s.people.slice(1), by = new Map(s.with.map((w) => [w.title.id, w.names]));
  return (
    <>
      <View style={{ flexDirection: beside ? 'row' : 'column', alignItems: beside ? 'flex-start' : 'stretch', columnGap: 44, rowGap: 30, minHeight: t ? 256 : 0, marginBottom: 40 }}>
        <View style={beside ? { flex: 1, minWidth: 0 } : undefined}>{t ? <Best of={t} called={s.called} season={s.season} press={press} /> : first && <Person of={first} whole={!!s.exactly} onName={onName} />}</View>
        {who.length > 0 && <View style={beside ? { width: 316, marginTop: -6, marginBottom: -30 } : { marginBottom: -30 }}><Head text={t ? 'People' : 'Others'} more={who.length > 4 ? { label: 'Show all', onPress: onPeople } : undefined} /><Group>{who.slice(0, 4).map(one)}</Group></View>}
      </View>
      <PadCovers head={s.instead ? undefined : 'More titles'} of={rest} press={press} />
      <PadCovers head={s.exactly ? `With ${s.exactly}` : 'With them in it'} of={s.with.map((w) => w.title)} sub={s.exactly ? undefined : (x) => `With ${list(by.get(x.id)!)}`} press={press} />
      <PadCovers head="Further titles" of={s.more} press={press} />
    </>
  );
}

/** The one that fits best: its poster, what it is, and what can be done with it. */
function Best({ of: t, called: also, season, press }: { of: TitleCard; called?: string | null; season?: number | null; press: () => void }) {
  const play = usePlay(), large = useLarge(), at = here(t), p = usePlayTitle(t.id, at).data, can = useActions(t.id, false), first = can.all[0], stands = t.standing.kind === 'none' ? null : where(t.standing);
  const facts = [kindOf(t.kind), t.year && String(t.year), t.genres.slice(0, 3).join(', ')].filter((x): x is string => !!x);
  return (
    <Opens to={page(t.id, season)} before={() => { press(); prepare(t.id); }}>{(go) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 30, minHeight: 255, maxWidth: 820 }}>
      {!large && <Press label={`${t.name}, its cover`} round={12} onNear={() => prepare(t.id)} onPress={go}><Lifts><Poster id={t.id} title={t.name} size="l" round={12} none={!t.hasPoster} style={{ width: 170, boxShadow: '0 30px 54px -20px rgba(8,9,12,.6)' }} /></Lifts></Press>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Press role="link" label={t.name} round={8} sink={0.99} onPress={go}><T kind="big" style={{ fontSize: 42, lineHeight: 44, letterSpacing: -1.76 }}>{t.name}</T></Press>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 2, marginTop: 10 }}>
          {facts.map((x) => <T key={x} tone="label2">{x}</T>)}
          {!!t.rating && <View accessible accessibilityLabel={`${t.rating.toFixed(1)} out of 10`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Icon name="star" size={15} tone="label2" solid /><T tone="label2" num>{t.rating.toFixed(1)}</T></View>}
          {stands ? <Says of={stands} /> : t.comes && <T tone="label2">{comes(t.comes)}</T>}
        </View>
        {also && <T tone="label2" style={{ marginTop: 4 }}>{`Also called ${also}`}</T>}
        <T kind="small" numberOfLines={large ? 4 : 2} style={{ marginTop: 10, lineHeight: 21 }}>{t.overview}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
          {at ? <Button main icon="play" label={`${verb(p)}. ${t.name}`} onPress={() => { press(); play(t.id, plays(p)); }}>{verb(p)}</Button> : first && <Button main icon={first.icon} busy={first.busy} label={`${first.label}. ${t.name}`} onPress={() => { press(); first.onPress(); }}>{first.label}</Button>}
          <Button round icon="info" label={`About ${t.name}`} onPress={go} />
        </View>
      </View>
    </View>}</Opens>
  );
}

function Person({ of: p, whole, onName }: { of: MakerView; whole: boolean; onName: (p: MakerView) => void }) {
  const head = <T kind="big" style={{ fontSize: 42, lineHeight: 44, letterSpacing: -1.76 }}>{p.name}</T>, sub = whole ? p.titles != null && many(p.titles, 'title') : knownFor(p);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 30 }}>
      <Face of={{ id: p.name, name: p.name }} size={148} />
      <View style={{ flex: 1, minWidth: 0 }}>{whole ? head : <Press role="link" label={p.name} round={8} onPress={() => onName(p)}>{head}</Press>}{!!sub && <T tone="label2" style={{ marginTop: 4 }}>{sub}</T>}</View>
    </View>
  );
}

/** Everything with somebody. Two people can have the same name, so this one goes by the number. */
function Made({ of: p, press }: { of: { id: string; name: string }; press: () => void }) {
  const made = useMaker(p.id), m = made.data;
  return (
    <>
      <View style={{ marginTop: 6, marginBottom: 40 }}><Person whole onName={() => {}} of={{ id: Number(p.id), name: m?.name ?? p.name, knownFor: '', titles: m?.titles.length ?? null }} /></View>
      <FromDatabase of={made}>{(x) => (x.titles.length ? <PadCovers head={`With ${x.name}`} of={x.titles} press={press} /> : <Empty look="strip" icon="film" title="No titles yet">{`The movie database has nothing with ${x.name}.`}</Empty>)}</FromDatabase>
    </>
  );
}

function Nothing({ q, of: s, where, exact, press, onClear, onAll }: { q: string; of: Shown; where: Where; exact: boolean; press: () => void; onClear: () => void; onAll: () => void }) {
  const says = s.link ? 'The movie database has no title with this link or number.' : where === 'library' ? "It isn't in the library. Look everywhere, and you can ask for it." : `movo asked the movie database for titles and people${exact ? '' : ', also with other spellings'}. A link or a number from TMDB or IMDb finds a title for certain.`;
  return (
    <>
      <Empty look="strip" icon="search" title={`Nothing matches "${q}"`} action={<>{where !== '' ? <Button main big onPress={onAll}>Look everywhere</Button> : exact && <Button main big onPress={onAll}>Try other spellings</Button>}<Button big onPress={onClear}>Clear the search</Button></>}>{says}</Empty>
      <PadCovers head="The nearest titles" of={s.near} press={press} />
    </>
  );
}

/** Before somebody types. */
function Start({ onWords }: { onWords: (words: string) => void }) {
  const me = usePerson(), c = useColours(), dark = useDark(), room = useColumn(MOST), six = useWindowDimensions().width >= 1150 ? (room - 90) / 6 : undefined, past = useSearches(me.id) ?? [], unseen = useUnseen().data ?? [], popular = useDiscover().data?.popular ?? [];
  const drop = (x: string) => { save(me.id, past.filter((y) => y !== x)); toast(`"${short(x)}" was removed`, () => save(me.id, past)); };
  return (
    <>
      <Titles head="Here, and you haven't seen them" of={unseen} width={six} />
      {past.length > 0 && (
        <View style={{ marginBottom: 40 }}>
          <Head text="Recent searches" more={{ label: 'Clear', onPress: () => { save(me.id, []); toast('Recent searches cleared', () => save(me.id, past)); } }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {past.map((x) => (
              <View key={x} style={{ flexDirection: 'row', alignItems: 'center', maxWidth: '100%', borderRadius: 22, backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>
                <Press label={x} round={22} style={{ flexShrink: 1 }} onPress={() => onWords(x)}><View style={{ minHeight: 44, justifyContent: 'center', paddingLeft: 16, paddingRight: 2 }}><T numberOfLines={1} style={{ fontWeight: '600' }}>{x}</T></View></Press>
                <Press label={`Remove ${x}`} round={22} onPress={() => drop(x)}><View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={14} tone="label2" /></View></Press>
              </View>
            ))}
          </View>
        </View>
      )}
      <View style={{ marginBottom: 40 }}><Head text="Browse" /><Tiles /></View>
      <Titles head="Popular now" of={popular} width={six} />
    </>
  );
}

/** The most voted title of each genre, and no picture twice. A wide one has no lettering in the way. */
function Tiles() {
  const known = useKnown().data, router = useRouter(), c = useColours(), room = useColumn(MOST), n = Math.max(2, Math.floor((room + 14) / (182 + 14))), had = new Set<string>();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
      {TASTE.map((g) => {
        const all = (known ?? []).map((k) => k.title).filter((t) => (t.hasPoster || t.hasBackdrop) && (t.kind === g || t.genres.includes(g))), t = all.find((x) => x.hasBackdrop && !had.has(x.id)) ?? all.find((x) => !had.has(x.id)) ?? all[0];
        if (t) had.add(t.id);
        return (
          <Press key={g} role="link" label={called(g)} round={CORNER.wide(16)} style={{ width: (room - 14 * (n - 1)) / n }} onPress={() => router.push({ pathname: '/genre/[id]', params: { id: g } })}>
            <View style={{ height: 108, borderRadius: CORNER.wide(16), overflow: 'hidden', backgroundColor: c.fill2, justifyContent: 'flex-end' }}>
              {t && (t.hasBackdrop ? <Wide id={t.id} style={StyleSheet.absoluteFill} /> : <Poster id={t.id} title={t.name} quiet size="l" round={0} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} />)}
              <Blend colors={['rgba(6,7,9,.16)', 'rgba(6,7,9,.3)', 'rgba(6,7,9,.8)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
              <T kind="name" maxFontSizeMultiplier={1.7} style={{ color: '#fff', fontSize: 18, lineHeight: 22, letterSpacing: -0.36, marginHorizontal: 15, marginBottom: 11 }}>{called(g)}</T>
            </View>
          </Press>
        );
      })}
    </View>
  );
}
