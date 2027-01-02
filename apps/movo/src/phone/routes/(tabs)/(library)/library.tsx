import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, FlatList, Keyboard, RefreshControl, TextInput, View } from 'react-native';
import { runs, usePerson } from '@/api/client';
import { EVERYTHING, useCatalogue, useFolders, useLibrary, useScan, useSettled, type Shown } from '@/api/library';
import { useSeenTitles } from '@/api/play';
import type { LibraryTitle, TitleSeen } from '@/api/types';
import Animated from 'react-native-reanimated';
import { Bar, Button, Empty, Lifts, Load, Note, Opens, PadFrame, Pick, Poster, Press, Seg, Stale, Stays, useSwap } from '@/kit';
import { again, BigTitle, DROID, DroidFrame } from '@/kit/Droid';
import { gb, Icon, many, SIZE, T, TEXT, useColours, useDark, useEdge, useLarge, usePad, usePane } from '@/look';
import { UnsureRow } from '@/phone/asks/UnsureRow';
import { prepare } from '@/phone/find/ahead';
import { page } from '@/phone/find/cards';
import { Wants } from '@/phone/find/Wants';
import { Light } from '@/phone/parts/Light';
import { coverSays, headSays, show, SORTS, useShown } from '@/phone/parts/shown';
import { Top } from '@/phone/parts/Top';

export default function Library() {
  const by = useShown(), router = useRouter(), c = useColours(), large = useLarge(), pad = usePad(), marks = useSeenTitles().data, seen = useMemo(() => new Map(marks?.map((m) => [m.titleId, m])), [marks]), folders = useFolders().data, { width } = usePane(), edge = useEdge(), admin = runs(usePerson()), [text, setText] = useState(''), [q, setQ] = useSettled(text), enter = () => setQ(text.trim()), [pulled, setPulled] = useState(false);
  const asked = { ...by, q }, all = useLibrary(asked), pages = all.data?.pages, first = pages?.[0], any = by.kind !== 'all' || by.gaps || by.subtitles || !!by.genre, bare = !any && !q && first?.total === 0;
  // Another filter shows its covers when they are there, one wall after the other
  const of = JSON.stringify(asked), had = useRef(of);
  if (!all.isPlaceholderData) had.current = of;
  const [covers, turning] = useSwap(had.current, { pages, kind: by.kind });
  // On a tablet there are fewer and larger covers, with their name, as in the browser
  const gap = pad ? 20 : SIZE.gap, columns = pad ? Math.max(2, Math.floor((width - edge * 2 + gap) / ((large ? 200 : 140) + gap))) : Math.max(large ? 2 : 3, Math.floor((width - 20 - (edge - SIZE.edge) * 2) / (large ? 200 : 130))), wide = (width - edge * 2 - gap * (columns - 1)) / columns;
  // The field stands there at first, as drawn, and goes away with the list. An iPhone hides it from the start unless it hears about that later, and it only listens when something of the bar changes too: that is the second step. On a busy phone half a second was too early for it
  const [step, setStep] = useState(0), list = useRef<FlatList<LibraryTitle>>(null);
  // Said without drawing anything: with some hundred covers in the list, a title pressed here would otherwise wait until all of them were drawn once more
  useFocusEffect(useCallback(() => { again.go = () => list.current?.scrollToOffset({ offset: 0, animated: true }); }, []));
  const titles = useMemo(() => covers.pages?.flatMap((p) => p.titles) ?? [], [covers.pages]);
  useEffect(() => { if (!first || step > 1) return; const n = setTimeout(() => setStep(step + 1), step ? 60 : 1500); return () => clearTimeout(n); }, [first, step]);
  const pull = useCallback(() => { setPulled(true); void all.refetch().finally(() => setPulled(false)); }, [all.refetch]);
  // Whoever searches or filters wants to see what is here. And without a folder nothing could be got
  const apart = !!first && !q && !by.genre && !by.gaps && !by.subtitles && !all.hasNextPage && !(bare && admin && !folders?.length);
  const clear = () => { setText(''); show(EVERYTHING); }, /* Nothing to find in: no field */ field = !(bare || (!first && !!all.error && !q)), droid = DROID && !pad;
  const nothing = <Load like="covers" columns={columns} of={{ data: first, error: all.error, refetch: all.refetch }}>{() => (bare ? <Nothing admin={admin} />
          : q && !any ? <Empty look="strip" icon="search" title={`Nothing here matches "${q}"`} action={<Button main big icon="search" onPress={() => router.navigate({ pathname: '/search', params: { q } })}>Search everywhere</Button>}>It isn't in the library. Search everywhere, and you can ask for it.</Empty>
          : <Empty look="strip" icon="filter" title="Nothing fits these filters" action={<Button big onPress={clear}>Show everything</Button>}>{by.gaps ? 'Every series in this selection is complete.' : by.subtitles ? 'Every title in this selection has its subtitles.' : 'Try another genre, or show everything.'}</Empty>)}</Load>;
  const lists = (at?: Parameters<ComponentProps<typeof PadFrame>['children']>[0]) => (
      <FlatList
        ref={list} key={columns} /* Its title stands over the covers of an empty library */ ListHeaderComponentStyle={DROID ? { zIndex: 1 } : undefined} data={titles} numColumns={columns} keyExtractor={(t) => t.title.id} contentInsetAdjustmentBehavior={at ? 'never' : 'automatic'} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" scrollsToTop={at?.up} onScroll={at?.onScroll} scrollEventThrottle={at ? 16 : undefined}
        initialNumToRender={columns * 5} onEndReachedThreshold={1.2} onEndReached={() => { if (all.hasNextPage && !all.isFetchingNextPage && !all.isFetchNextPageError) void all.fetchNextPage(); }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} progressViewOffset={at?.top} tintColor={c.label2} colors={[c.run]} progressBackgroundColor={c.card} />}
        columnWrapperStyle={{ gap }} contentContainerStyle={{ flexGrow: 1, ...(at ? { paddingLeft: at.left, paddingRight: at.right, paddingTop: at.top } : { paddingHorizontal: edge, paddingTop: 4 }), paddingBottom: pad ? 44 : 40, gap: pad ? 28 : gap }}
        ListHeaderComponent={<View style={{ marginBottom: pad ? -6 : 4 }}>
          <Light within of={first?.newest} />
          {droid && <BigTitle>Library</BigTitle>}
          {!bare && first && <Stale at={all.dataUpdatedAt} onAgain={all.refetch} />}
          {droid && field && <View style={{ marginHorizontal: 4, marginBottom: 12 }}><Find text={text} onText={setText} onEnter={enter} /></View>}
          {admin && <Reading />}
          {pad && !bare && <Choose by={by} of={first} />}
          {pad && first?.instead && <T kind="small" tone="label2" style={{ marginLeft: 4, marginTop: 10 }}>Showing results for {first.instead}</T>}
          {!pad && first && !bare && <>
            <Seg label="Kind" items={[['all', 'All'], ['movie', 'Movies'], ['series', 'Series']]} value={by.kind} onChange={(kind: Shown['kind']) => show({ kind })} />
            <View style={{ flexDirection: large ? 'column' : 'row', alignItems: large ? 'flex-start' : 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, marginLeft: 4 }}>
              {/* All the room there is: with only what it needs, Android broke "4 titles, newest first" into two lines */}
              <T kind="small" tone="label2" num accessibilityLiveRegion="polite" style={large ? undefined : { flex: 1 }}>{headSays(first, asked)}</T>
              <Button plain soft words={15} icon="filter" onPress={() => router.push('/sheet/library')} style={{ marginRight: -8 }}>Sort and filter</Button>
            </View>
            {first.instead && <T kind="small" tone="label2" style={{ marginLeft: 4, marginBottom: 6 }}>Showing results for {first.instead}</T>}
          </>}
          {/* Also while movo is away: when it went, everything under it would move */ first && !bare && admin && !any && !q && <View style={{ marginTop: 20, marginBottom: -16 }}><UnsureRow /></View>}
        </View>}
        ListEmptyComponent={droid ? <View style={{ flexGrow: 1, /* The page of an error begins right below the title */ marginTop: all.isError && !first ? -16 : 0 }}>{nothing}</View> : <Animated.View style={[{ flexGrow: 1 }, turning]}>{nothing}</Animated.View>}
        ListFooterComponent={/* The button also stands there for the moment in which everything is asked anew, so the end keeps its height */ all.hasNextPage ? <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 12, minHeight: SIZE.button + 24 }}>{all.isFetchingNextPage && !all.isFetchNextPageError ? <ActivityIndicator color={c.label2} /> : <Button icon="refresh" busy={all.isFetchingNextPage} onPress={() => void all.fetchNextPage()} style={{ alignSelf: 'center' }}>Load more</Button>}</View>
          : by.subtitles && first?.total ? <T kind="small" tone="label2" center style={{ paddingVertical: 14 }}>movo looks for these by itself. There is nothing for you to do.</T> : apart ? <Animated.View style={turning}><Wants kind={covers.kind} above={pad ? 28 : /* The covers of an empty library reach 36 further down than their page says */ bare && DROID ? gap - 36 : gap} /></Animated.View> : undefined}
        renderItem={({ item }) => <Animated.View style={turning}><Cover of={item} by={by} wide={wide} named={pad} seen={seen.get(item.title.id)} /></Animated.View>}
      />
  );
  if (pad) return <PadFrame title="Library" tools={bare ? undefined : <PadTools by={by} text={text} onText={setText} onEnter={enter} of={first} admin={admin} />}>{lists}</PadFrame>;
  if (DROID) return <DroidFrame title="Library" tools={<Top />}>{({ top, onScroll }) => lists({ top, left: edge, right: edge, up: true, onScroll })}</DroidFrame>;
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{
        title: 'Library', headerBackTitle: step > 1 ? 'Library' : undefined, headerLargeTitleEnabled: true, headerRight: () => <View style={{ flexDirection: 'row' }}><Top /></View>,
        headerSearchBarOptions: !field ? undefined : { placeholder: 'Find in the library', placement: 'stacked', hideWhenScrolling: step > 0, autoCapitalize: 'none', obscureBackground: false, tintColor: c.label, textColor: c.label, hintTextColor: c.label2, headerIconColor: c.label2, onChangeText: (e) => setText(e.nativeEvent.text), onSearchButtonPress: enter, onCancelButtonPress: () => setText(''), onClose: () => setText('') },
      }} />
      {lists()}
    </View>
  );
}

/** On a tablet everything one can choose is in the bar and over the covers, as in the browser. A phone has the sheet "Sort and filter" for it. */
function PadTools({ by, text, onText, onEnter, of: first, admin }: { by: Shown; text: string; onText: (text: string) => void; onEnter: () => void; of: { genres: string[] } | undefined; admin: boolean }) {
  return (
    <>
      <Find text={text} onText={onText} onEnter={onEnter} />
      {/* Whoever chooses has typed enough, and the keyboard covers half of a tablet */}
      <View onTouchStart={Keyboard.dismiss} style={{ flexDirection: 'row', gap: 8 }}><Pick label="Genre" items={[['', 'All genres'], ...(first?.genres ?? (by.genre ? [by.genre] : [])).map((g) => [g, g] as [string, string])]} value={by.genre} onChange={(genre) => show({ genre })} />
      <Pick label="Sort" items={SORTS.filter(([k]) => admin || k !== 'size').map(([k, name]) => [k, !k && text.trim() ? 'Best match first' : name])} value={by.sort} onChange={(sort) => show({ sort })} /></View>
    </>
  );
}

function Choose({ by, of: first }: { by: Shown; of: { total: number; size: number; lacking?: unknown } | undefined }) {
  const kinds: [string, string][] = [['all', 'All'], ['movie', 'Movies'], ['series', 'Series'], ['gaps', 'Not complete'], ...(by.subtitles || first?.lacking ? [['subtitles', 'Subtitles missing'] as [string, string]] : [])];
  return (
      <View onTouchStart={Keyboard.dismiss} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 10 }}>
        <Seg fit label="Which ones" items={kinds} value={by.gaps ? 'gaps' : by.subtitles ? 'subtitles' : by.kind} onChange={(k) => show({ kind: k === 'movie' || k === 'series' ? k : 'all', gaps: k === 'gaps', subtitles: k === 'subtitles' })} />
        {first && <T tone="label2" num accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>{many(first.total, 'title') + (by.sort === 'size' ? `, ${gb(first.size)}` : '')}</T>}
      </View>
  );
}

function Find({ text, onText, onEnter }: { text: string; onText: (text: string) => void; onEnter: () => void }) {
  const c = useColours(), dark = useDark();
  return (
    <View style={{ width: DROID ? '100%' : 270, flexShrink: 1, minHeight: 44, borderRadius: 99, paddingLeft: 13, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.fill }}>
      <Icon name="search" size={17} tone="label2" />
      <TextInput value={text} onChangeText={onText} onSubmitEditing={onEnter} testID="Find in the library" accessibilityLabel="Find in the library" placeholder="Find in the library" placeholderTextColor={c.label2} autoCapitalize="none" autoCorrect={false} spellCheck={false} returnKeyType="search" keyboardAppearance={dark ? 'dark' : 'light'} selectionColor={c.focus} style={[TEXT.body, { lineHeight: undefined, flex: 1, minHeight: 44, paddingVertical: 8, paddingHorizontal: 0, color: c.label }]} />
      {text !== '' && <Press label="Clear" round={22} onPress={() => onText('')}><View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={16} tone="label2" /></View></Press>}
    </View>
  );
}

const Cover = memo(function Cover({ of: t, by, wide, named, seen }: { of: LibraryTitle; by: Shown; wide: number; /** Its name stands under it, so nothing has to be written on it */ named: boolean; /** Whether this person has watched it, or how far they are. Not there: nothing of it yet */ seen: TitleSeen | undefined }) {
  const [said, aloud] = coverSays(t, by), tag = named ? '' : said, at = seen?.part ?? 0;
  return (
    <Opens to={page(t.title.id)} before={() => prepare(t.title.id)}>{(open) => <Press onNear={() => prepare(t.title.id)} onPress={open} label={[t.title.name, aloud, seen && (seen.watched ? 'watched' : 'half watched')].filter(Boolean).join(', ')} round={SIZE.poster} style={{ width: wide }}>
      <View><Lifts><Poster id={t.title.id} title={t.title.name} quiet none={!t.title.hasPoster} /></Lifts>{(!!tag || at > 0 || seen?.watched) && <Stays>
        {!!tag && <View style={{ position: 'absolute', left: 6, bottom: at > 0 ? 18 : 6, maxWidth: wide - (seen?.watched ? 42 : 12), borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: 'rgba(8,9,11,.82)' }}><T kind="tinyStrong" num maxFontSizeMultiplier={1.6} numberOfLines={2} style={{ color: '#fff', fontSize: 12, lineHeight: 17 }}>{tag}</T></View>}
        {at > 0 && <View style={{ position: 'absolute', left: 8, right: 8, bottom: 8 }}><View style={{ borderRadius: 4, boxShadow: '0 0 0 0.5px rgba(0,0,0,.3)' }}><Bar at={at} high={4} over="cover" /></View></View>}
        {seen?.watched && <View style={{ position: 'absolute', right: 6, bottom: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(8,9,11,.74)' }}><Icon name="check" size={13} color="#fff" bold={3} /></View>}
      </Stays>}</View>
      {named && <><T kind="strong" numberOfLines={1} style={{ marginTop: 10 }}>{t.title.name}</T><T kind="tiny" tone="label2" num numberOfLines={1}>{aloud}</T></>}
    </Press>}</Opens>
  );
});

function Nothing({ admin }: { admin: boolean }) {
  const folders = useFolders().data, scan = useScan().data, router = useRouter();
  // The note above says what the files wait for. "Nothing" below it would be wrong
  if (admin && scan?.problem && scan.waiting) return null;
  return admin && folders && !folders.length ? <Empty icon="folder" title="movo has no folders yet">It needs to know where your movies and series are. Add a folder in a browser, under Settings.</Empty>
    // Right under the title: the list keeps a gap for its first row
    : <View style={{ flexGrow: 1, marginTop: -20 }}><Empty look="grey" icon="library" title="Nothing in the library yet" action={<Button main big onPress={() => router.navigate('/')}>Look around</Button>}>{admin ? 'movo shows what it finds in your folders, and everything it adds later.' : "What the household asks for shows up here once it's ready."}</Empty></View>;
}

/** Only while there is something to say: it is reading, or it had to stop. */
function Reading() {
  const s = useScan().data, key = useCatalogue().data?.state;
  if (!s?.waiting) return null;
  if (s.problem) return <Note tone="need" title={`${many(s.waiting, 'file')} still ${s.waiting === 1 ? 'has' : 'have'} no title`}>{key === 'missing' ? 'movo gives them their titles as soon as it has a key for the movie database. Add one in a browser, under Settings.' : s.problem}</Note>;
  return s.running ? <Note tone="run" title="Reading your folders">{`${many(s.waiting, 'file')} to go. You can carry on meanwhile.`}</Note> : null;
}
