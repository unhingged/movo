import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';
import { problem, usePerson } from '@/api/client';
import { useUnseen } from '@/api/play';
import type { TitleCard } from '@/api/types';
import { Poster } from '@/kit';
import { useFinding, type Shown } from '@/phone/find/finding';
import { called, TASTE } from '@/phone/find/narrow';
import { kindOf } from '@/phone/find/words';
import { remember, save, useSearches } from '@/phone/find/searches';
import { openGenre, openPage } from './go';
import { NAMED, Nearest, Results } from './hits';
import { keyOf, latelyOf, pastOf, without, type Lately } from './lately';
import { Letters } from './letters';
import { clear, drop, keep, useOpened } from './opened';
import { B } from './stage/B';
import { Cover } from './stage/Cover';
import { GenreArt, useGenreTitles } from './stage/GenreArt';
import { lines } from './stage/Grid';
import { Broken } from './stage/Hold';
import { Line } from './stage/Line';
import { Note } from './stage/Note';
import { Strip } from './stage/Nothing';
import { Plate } from './stage/Plate';
import { C, pt, ROUND, SIDE } from './stage/pt';
import { Fold, Quiet, QuietShelf, Turns } from './stage/Quiet';
import { Block, Calm, Room } from './stage/Room';
import { Heading, Shelf, under, useAbove } from './stage/Shelf';
import { Sign } from './stage/Sign';
import { COVER, GENRE, LAST, ROW, SEARCH as S } from './stage/sizes';
import { Spot } from './stage/Spot';
import { undo } from './stage/undo';
import { Undone, useUndo } from './stage/Undone';
import { W } from './stage/W';

/** Under "Nothing matches" the page ends with the screen. With more under it, Down on an Android TV moved the whole page a little, to nothing. */
const BARE = 22;

/** The letters stand in one line at the top, and under them what is found, with every letter. A name on another page comes with ?q=…&at=…, where at makes the same name count twice. */
export function Search() {
  const from = useLocalSearchParams<{ q?: string; at?: string }>(), me = usePerson(), [text, setText] = useState(''), [q, setQ] = useState(''), [exact, setExact] = useState(false);
  const words = text.trim(), { shown, look } = useFinding(text, q, '', exact), bare = !shown.titles.length && !shown.people.length, [none, setNone] = useState(''), [down, setDown] = useState<unknown>(null);
  // No question with every letter, only when somebody pauses
  useEffect(() => { const t = setTimeout(() => setQ(words), words ? 260 : 0); return () => clearTimeout(t); }, [words]);
  // Nothing before and nothing yet: what was said stays until the next answer, or it would blink with every letter
  useEffect(() => { if (!shown.asking) setNone(bare ? words : ''); }, [shown.asking, bare, words]);
  const put = useCallback((to: string) => { setText(to); setQ(to.trim()); setExact(false); }, []);
  useEffect(() => { if (from.q) put(from.q); }, [from.q, from.at]);
  const type = (to: string) => { if (to !== text) setExact(false); setText(to); };
  // A title that was opened stands among the last searches with its cover, and the words that led to it don't. Without one the words stay
  const past = useSearches(me.id), done = () => { if (words) void remember(me.id, words); };
  const press = (t: TitleCard) => { void keep(me.id, latelyOf(t)); const left = past && without(past, words); if (left && left !== past) save(me.id, left); };
  return (
    <Room star ends={!words ? LAST : bare ? BARE : LAST - NAMED}>
      <Block top><Letters text={text} onText={type} onDone={done} down={down} /></Block>
      <LayoutAnimationConfig skipEntering><Turns of={words ? 'found' : 'start'}>
        {!words ? <Start onWords={put} /> : (
          <>
            <Instead of={shown} q={words} onExact={() => setExact(true)} onWords={put} />
            {look.error && !shown.titles.length ? <Broken error={look.error} again={() => look.refetch()} />
              : bare && none ? <Nothing q={none} link={shown.link} exact={exact} near={shown.near} press={press} onClear={() => put('')} onLoose={() => setExact(false)} hand={setDown} />
                : <Turns of={bare ? 'quiet' : 'hits'}>{bare ? <Quiet now><QuietShelf width={130} high={195} /></Quiet> : <Results of={shown} q={words} press={press} onName={done} />}</Turns>}
            {look.hasNextPage && !shown.asking && <Calm style={{ marginBottom: pt(20) }}><Line block={false}><B busy={look.isFetchingNextPage} onPress={() => void look.fetchNextPage()}>Show more</B></Line></Calm>}
            {look.error && shown.titles.length > 0 && <Note tone="fail" title="More didn't load" actions={<B onPress={() => void look.refetch()}>Try again</B>}>{problem(look.error)}</Note>}
          </>
        )}
      </Turns></LayoutAnimationConfig>
    </Room>
  );
}

function Instead({ of: s, q, onExact, onWords }: { of: Shown; q: string; onExact: () => void; onWords: (w: string) => void }) {
  return (
    <Fold open={!!s.instead || (!!s.meant && !s.asking)}><View style={{ marginBottom: pt(20), alignItems: 'flex-start' }}>
      <W size={14.5} high={19} weight="500" tone="label2" accessibilityLiveRegion={s.asking ? 'none' : 'polite'} style={{ marginBottom: pt(10) }}>{s.instead ? `Showing results for ${s.instead}.` : 'Did you mean something else?'}</W>
      <Calm style={{ alignSelf: 'stretch' }}><Line block={false}>{s.instead ? <B onPress={onExact}>{`Search for "${q}" instead`}</B> : <B onPress={() => onWords(s.meant!)}>{s.meant ?? ' '}</B>}</Line></Calm>
    </View></Fold>
  );
}
function Nothing({ q, link, exact, near, press, onClear, onLoose, hand }: { q: string; link: boolean; exact: boolean; near: TitleCard[]; press: (t: TitleCard) => void; onClear: () => void; onLoose: () => void; /** It stands in the middle, so the letters have to know it */ hand: (v: unknown) => void }) {
  const says = link ? 'The movie database has no title with this link or number.' : `movo asked the movie database for titles and people${exact ? '' : ', also with other spellings'}. A link or a number from TMDB or IMDb finds a title for certain.`;
  return (
    <>
      <Strip title={`Nothing matches "${q}"`} action={<View style={{ flexDirection: 'row', gap: pt(14) }}>{exact && <B onPress={onLoose}>Try other spellings</B>}<B ref={hand} onPress={onClear}>Clear the search</B></View>}>{says}</Strip>
      {near.length > 0 && <Nearest of={near} press={press} />}
    </>
  );
}
/** Before somebody types: what they searched before, the genres, and behind those what only movo knows. */
function Start({ onWords }: { onWords: (words: string) => void }) {
  const me = usePerson(), words = useSearches(me.id), opened = useOpened(me.id), unseen = useUnseen().data ?? [];
  const all = () => { clear(me.id); save(me.id, []); };
  // They lie on the device and are there in a moment. The genres under them would jump
  if (!words || !opened) return null;
  return (
    <>
      <Shelf head="Recent searches" items={pastOf(opened, words)} of={keyOf} width={S.again.wide} high={S.again.high} gap={S.again.between} moves>
        {(p) => 'title' in p ? <Again of={p.title} off={() => drop(me.id, p.title.id)} />
          : 'words' in p ? <Said icon="clock" onPress={() => onWords(p.words)} off={() => save(me.id, words.filter((y) => y !== p.words))}>{p.words}</Said>
            : <Said icon="close" onPress={all}>Clear recent searches</Said>}
      </Shelf>
      <Browse />
      <Shelf head="Here, and you haven't seen them" items={unseen} of={(t) => t.id} width={130}>{(t) => <Cover of={t} plain />}</Shelf>
    </>
  );
}
/** What a card of search lies on. It gets stronger when it is chosen. off: holding it takes it away, and then it says "Undo" for as long as somebody stays on it. */
function Card({ label, hint, opens, onPress, off, children }: { label: string; hint?: string; opens?: string; onPress: () => void; off?: () => void; children: (on: boolean) => ReactNode }) {
  const A = S.again, own = useRef<ComponentRef<typeof View>>(null), key = `searched ${opens ?? label}`, { on: was, over, takes } = useUndo(key, 'It is back');
  return <Spot ref={own} look="plate" round={pt(ROUND.wide)} role={opens && !was ? 'link' : 'button'} opens={was ? undefined : opens} label={was ? `${label}. Removed. Undo` : label} hint={was ? undefined : hint} onPress={was ? takes : onPress} /* It keeps this while it says Undo, or letting go of the same hold would already be a press */ onHold={off && (() => { if (!was) undo.offers({ key, view: own.current, leaves: off }); })} hold="Remove it" inner={{ width: pt(A.wide), minHeight: pt(A.high), flexDirection: 'row', alignItems: 'center', gap: pt(A.in), padding: pt(A.in) }}>{(on) => <><Plate on={on} round={pt(ROUND.wide)} /><View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: pt(A.in), opacity: over ? 0 : 1 }}>{children(on)}</View><Undone bare on={over} round={pt(ROUND.wide)}>Removed</Undone></>}</Spot>;
}
/** A title somebody opened from here before. */
function Again({ of: t, off }: { of: Lately; off: () => void }) {
  const A = S.again, about = [kindOf(t.kind), t.genre && called(t.genre)].filter(Boolean).join(', ');
  return (
    <Card opens={t.id} label={`${t.name}. ${about}`} hint="Opens its page" onPress={() => openPage(t.id)} off={off}>
      {(on) => (
        <>
          <Poster id={t.id} title={t.name} size="s" quiet none={!t.cover} round={pt(5)} style={{ width: pt(A.cover[0]), height: pt(A.cover[1]) }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <W size={A.name[0]} high={A.name[1]} weight="500" numberOfLines={2} style={{ color: '#fff' }}>{t.name}</W>
            <W size={A.line[0]} high={A.line[1]} weight="500" numberOfLines={1} style={{ color: on ? 'rgba(255,255,255,.88)' : C.label2 }}>{about}</W>
          </View>
        </>
      )}
    </Card>
  );
}
/** The same with words alone: what was typed, or what to do with all of it. */
function Said({ icon, onPress, off, children }: { icon: 'clock' | 'close'; onPress: () => void; off?: () => void; children: string }) {
  const A = S.again;
  return <Card label={children} onPress={onPress} off={off}>{() => <><View style={{ width: pt(A.cover[0]), alignItems: 'center' }}><Sign name={icon} size={20} color="#fff" /></View><W size={A.name[0]} high={A.name[1]} weight="500" numberOfLines={2} style={{ flex: 1, color: '#fff' }}>{children}</W></>}</Card>;
}
/** All genres as covers. Each line of them comes to the middle of the screen, and the name goes along with the first one. */
function Browse() {
  const from = useGenreTitles(), name = useAbove(), G = S.genre, all = lines([...TASTE], G.n);
  return (
    <View style={{ marginBottom: pt(ROW.after) }}>
      {all.map((line, i) => (
        <Block key={line[0]} pictures={{ above: i ? 0 : ROW.line + ROW.over, high: COVER.high }} style={{ marginTop: i ? pt(G.rows) : 0 }}>
          {!i && <View style={{ marginHorizontal: -SIDE }}><Heading of={name} by={GENRE.up}>Browse</Heading></View>}
          <Line block={false} full={line.length === G.n} gap={pt(20)}>
            {line.map((g, k) => <Spot key={g} look="genre" round={pt(ROUND.cover)} role="link" label={called(g)} onPress={() => openGenre(g)} onFocus={i ? undefined : () => under(name, k, 150)} onBlur={i ? undefined : () => under(name, null, 150)} style={{ width: pt(COVER.wide) }}><GenreArt of={g} from={from.get(g)} /></Spot>)}
          </Line>
        </Block>
      ))}
    </View>
  );
}
