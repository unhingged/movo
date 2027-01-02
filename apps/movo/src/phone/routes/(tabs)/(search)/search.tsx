import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { SearchBarCommands } from 'react-native-screens';
import { usePerson } from '@/api/client';
import { useUnseen } from '@/api/play';
import { useKnown, useMaker } from '@/api/titles';
import type { MakerView, TitleCard } from '@/api/types';
import { Before, Button, Empty, Group, Page, Poster, Press, Row, short, toast, Waiting, Wide } from '@/kit';
import { DROID } from '@/kit/Droid';
import { Blend } from '@/kit/Blend';
import { CORNER, SIZE, T, useColours, usePad, useWide } from '@/look';
import { Titles } from '@/phone/find/cards';
import { FromDatabase, Old } from '@/phone/find/data';
import { inBar, orders } from '@/phone/find/field';
import { useFinding, type Shown } from '@/phone/find/finding';
import { called, TASTE } from '@/phone/find/narrow';
import { Found, Nearest, Results } from '@/phone/find/results';
import { remember, save, useSearches } from '@/phone/find/searches';
import { PadSearch } from '@/phone/pad/PadSearch';
import { More } from '@/phone/parts/More';
import { Top } from '@/phone/parts/Top';

/** Movies, series and people. The field is the device's own at the bottom of an iPhone, and stands in place of the tabs on Android (parts/Bar.tsx). A name on another page comes with ?q=…&person=…&at=…, where at makes the same name count twice. */
export default function Search() { return usePad() ? <PadSearch /> : <OnPhone />; }

function OnPhone() {
  const from = useLocalSearchParams<{ q?: string; person?: string; at?: string }>(), me = usePerson(), field = useRef<SearchBarCommands>(null), quiet = useRef(0), [text, setText] = useState(''), [q, setQ] = useState(''), [exact, setExact] = useState(false), [person, setPerson] = useState<{ id: string; name: string } | null>(null);
  const words = text.trim(), { shown, look } = useFinding(person ? '' : text, person ? '' : q, '', exact), bare = !shown.titles.length && !shown.people.length, [none, setNone] = useState('');
  // No question with every letter, only when somebody pauses
  useEffect(() => { const t = setTimeout(() => setQ(words), words ? 260 : 0); return () => clearTimeout(t); }, [words]);
  // Nothing before and nothing yet: what was said stays until the next answer, or it would blink with every letter
  useEffect(() => { if (!shown.asking) setNone(bare ? words : ''); }, [shown.asking, bare, words]);
  // And what was found stays until there is something else, instead of an empty page in between
  const seen = useRef<Shown>(undefined), before = words && !person && bare && !none ? seen.current : undefined;
  useEffect(() => { if (!words || person) seen.current = undefined; else if (!shown.asking || !bare) seen.current = bare ? undefined : shown; }, [words, person, shown, bare]);
  const put = useCallback((to: string, who: { id: string; name: string } | null = null) => { field.current?.setText(to); setText(to); setQ(to.trim()); setPerson(who); setExact(false); }, []);
  // A name from another page brings its answer, so the keyboard would only cover it
  useEffect(() => { if (!from.q) return; put(from.q, from.person ? { id: from.person, name: from.q } : null); quiet.current = Date.now() + 1500; field.current?.blur(); }, [from.q, from.person, from.at]);
  const type = (to: string) => { if (person && to !== person.name) setPerson(null); if (to !== text) setExact(false); setText(to); };
  // On Android the field is in the bar at the bottom
  useEffect(() => { if (!DROID) return; field.current = orders; inBar.hears = { type, enter: () => { setQ(words); press(); }, clear: () => put('') }; });
  const press = () => { if (words) void remember(me.id, words); }, name = (p: MakerView) => { press(); put(p.name, { id: String(p.id), name: p.name }); };
  return (
    <Page title="Search" large wide tools={<Top />}>
      {!DROID && <Stack.Screen options={{ headerSearchBarOptions: { ref: field, placeholder: 'Movies, series, people', autoCapitalize: 'none', hideWhenScrolling: false, obscureBackground: false, /* Without the bar the first row would lie under the clock */ hideNavigationBar: false, onFocus: () => { if (Date.now() < quiet.current) field.current?.blur(); }, onChangeText: (e) => type(e.nativeEvent.text), onSearchButtonPress: () => { setQ(words); press(); }, onCancelButtonPress: () => put(''), onClose: () => put('') } }} />}
      {person ? <Made of={person} press={press} />
        : words ? (
          <>
            <Found of={shown} q={words} onExact={() => setExact(true)} onWords={(w) => put(w)} />
            <Old since={shown.old} />
            {look.error && !shown.titles.length ? <FromDatabase of={{ ...look, data: undefined }}>{() => null}</FromDatabase>
              : bare && none ? <Nothing q={none} link={shown.link} exact={exact} near={shown.near} press={press} onClear={() => put('')} onLoose={() => setExact(false)} />
                : bare && !before ? <Waiting say="Looking in the movie database" /> : <Before on={!!before}><Results of={before ?? shown} q={words} press={press} onName={name} /></Before>}
            <More of={look} asking={shown.asking} says={shown.titles.length > 0} />
          </>
        ) : <Start onWords={put} />}
    </Page>
  );
}

function Nothing({ q, link, exact, near, press, onClear, onLoose }: { q: string; link: boolean; exact: boolean; near: TitleCard[]; press: () => void; onClear: () => void; onLoose: () => void }) {
  const says = link ? 'The movie database has no title with this link or number.' : `movo asked the movie database for titles and people${exact ? '' : ', also with other spellings'}. A link or a number from TMDB or IMDb finds a title for certain.`;
  return (
    <>
      <Empty look="strip" icon="search" title={`Nothing matches "${q}"`} action={<>{exact && <Button main big onPress={onLoose}>Try other spellings</Button>}<Button big onPress={onClear}>Clear the search</Button></>}>{says}</Empty>
      {near.length > 0 && <Nearest of={near} press={press} />}
    </>
  );
}

/** Everything with somebody. Two people can have the same name, so this one goes by the number. */
function Made({ of: p, press }: { of: { id: string; name: string }; press: () => void }) {
  return <FromDatabase of={useMaker(p.id)}>{(x) => (x.titles.length ? <Results of={{ titles: x.titles, people: [], with: [], more: [] }} q={p.name} press={press} onName={() => {}} /> : <Empty icon="film" title="No titles yet">{`The movie database has nothing with ${p.name}.`}</Empty>)}</FromDatabase>;
}

/** Before somebody types. */
function Start({ onWords }: { onWords: (words: string) => void }) {
  const me = usePerson(), past = useSearches(me.id) ?? [], unseen = useUnseen().data ?? [];
  const drop = (x: string) => { save(me.id, past.filter((y) => y !== x)); toast(`"${short(x)}" was removed`, () => save(me.id, past)); };
  return (
    <>
      <Titles head="Here, and you haven't seen them" of={unseen} plain />
      {past.length > 0 && (
        <>
          <Group head="Recent searches">{past.map((x) => <Row key={x} icon="clock" title={x} chevron={false} onPress={() => onWords(x)} onLongPress={() => drop(x)} atOnce hold="Remove it" />)}</Group>
          <View style={{ alignItems: 'flex-start', marginTop: -20, marginBottom: 22, marginLeft: -11 }}><Button plain onPress={() => { save(me.id, []); toast('Recent searches cleared', () => save(me.id, past)); }}>Clear recent searches</Button></View>
        </>
      )}
      <T kind="head" style={{ marginHorizontal: 4, marginBottom: 12 }}>Browse</T>
      <Tiles />
    </>
  );
}

/** The most voted title of each genre, and no picture twice. A wide one has no lettering in the way. */
function Tiles() {
  const known = useKnown().data, router = useRouter(), c = useColours(), wide = useWide(), had = new Set<string>(), n = wide ? 5 : 2;
  const tiles = TASTE.map((g) => {
    const all = (known ?? []).map((k) => k.title).filter((t) => (t.hasPoster || t.hasBackdrop) && (t.kind === g || t.genres.includes(g))), t = all.find((x) => x.hasBackdrop && !had.has(x.id)) ?? all.find((x) => !had.has(x.id)) ?? all[0];
    if (t) had.add(t.id);
    return (
      <Press key={g} role="link" label={called(g)} round={CORNER.wide(18)} style={{ flex: 1 }} onPress={() => router.push({ pathname: '/genre/[id]', params: { id: g } })}>
        <View style={{ height: 96, borderRadius: CORNER.wide(18), overflow: 'hidden', backgroundColor: c.fill2, justifyContent: 'flex-end' }}>
          {t && (t.hasBackdrop ? <Wide id={t.id} style={{ position: 'absolute', inset: 0 }} /> : <Poster id={t.id} title={t.name} quiet size="l" round={0} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: '100%', height: '100%' }} />)}
          <Blend colors={['rgba(6,7,9,.1)', 'rgba(6,7,9,.72)']} style={{ position: 'absolute', inset: 0 }} />
          <T kind="strong" maxFontSizeMultiplier={1.7} style={{ color: '#fff', marginHorizontal: 14, marginBottom: 11 }}>{called(g)}</T>
        </View>
      </Press>
    );
  });
  return <View style={{ gap: SIZE.gap, marginBottom: 28 }}>{Array.from({ length: Math.ceil(tiles.length / n) }, (_, i) => <View key={i} style={{ flexDirection: 'row', gap: SIZE.gap }}>{tiles.slice(i * n, i * n + n)}</View>)}</View>;
}
