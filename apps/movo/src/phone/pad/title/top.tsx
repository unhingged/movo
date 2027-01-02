/* The top of a title's page on a tablet, after prototype/title/pad.js: the words on the picture, and everything one does in one line. What is decided comes from find/todo.ts, as on a phone. */
import { Fragment, useContext, useEffect, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import type { Score, TitleCard, TitleView } from '@/api/types';
import { Bar, Button, Flow, Frames, Note, Poster, Press, toneOf } from '@/kit';
import { useBreath } from '@/kit/Bones';
import { DROID } from '@/kit/Droid';
import { FADES, leaving } from '@/kit/soft';
import { Stretch } from '@/kit/Stretch';
import { Icon, many, RIM_PAD, Side, T, useColours, useEdge, useLarge } from '@/look';
import { useActions } from '@/phone/find/actions';
import { held, real } from '@/phone/find/answer';
import { Cut } from '@/phone/find/Cut';
import { Acts } from '@/phone/find/face';
import { padHigh, useDown } from '@/phone/find/lead';
import { Name } from '@/phone/find/name';
import { out } from '@/phone/find/out';
import { OnPicture, Room, Soft, useWords } from '@/phone/find/room';
import { useTrailerPressed } from '@/phone/find/searches';
import { signsOf } from '@/phone/find/signs';
import { LARGE, SmallSigns } from '@/phone/find/SmallSigns';
import { useLine, useTodo, type Deed } from '@/phone/find/todo';
import { Aside, Dim, TubeHere } from '@/phone/find/tube/Tube';
import { useTube } from '@/phone/find/tube/useTube';
import type { Known } from '@/phone/find/top';
import { here as isHere, length, score, years } from '@/phone/find/words';

/** From the top of the screen to where the page goes on. */
export function usePadTop() { const { width } = useWindowDimensions(), down = useDown(); return padHigh(width, down); }
/** A line of text never gets longer than this. The buttons may. */
const LONG = 560;

/** known: what a list said about it already. whole: everything that decides how its words lie is known. onCame: its words were on their way, and now they stand there. */
export function PadTop({ of: t, known, card, whole, onCame }: { of: TitleView | undefined; known: Known; card?: TitleCard; whole: boolean; onCame: () => void }) {
  const all = useWindowDimensions().width, down = useDown(), words = useWords(), edge = useEdge(), high = usePadTop(), tube = useTube(), side = useContext(Side), [real, setReal] = useState(high), [late] = useState(!whole), plain = !known.hasBackdrop, cover = plain && all > 880, most = Math.min(LONG, !plain ? words.most : cover ? all * 0.79 - side - 2 * RIM_PAD - 28 : 520);
  return (
    <View onLayout={cover ? (e) => setReal(Math.round(e.nativeEvent.layout.height)) : undefined} style={{ minHeight: high, marginHorizontal: -edge, paddingHorizontal: edge, /* The name always stands at the same height */ paddingTop: 110 + down, paddingBottom: 54 }}>
      <Stretch high={high}><Room of={known} high={high} /><Dim of={known} /></Stretch>
      {cover && !tube?.on && (
        // Without a wide picture the cover stands in the room, beside the words
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', right: RIM_PAD + Math.min(all * 0.09, Math.max(0, all * 0.14 - 126)), top: 90 + down, bottom: 76, justifyContent: 'center' }}>
          <View style={{ height: Math.min(500, all * 0.33, real - 166 - down), aspectRatio: 2 / 3, borderRadius: 14, boxShadow: '0 2px 4px rgba(8,9,12,.22), 0 30px 54px -20px rgba(8,9,12,.6)' }}><Poster id={known.id} title="" quiet none={!known.hasPoster} round={14} style={{ width: '100%', height: '100%', aspectRatio: undefined, boxShadow: undefined }} /></View>
        </View>
      )}
      <OnPicture>
        <Aside style={{ alignItems: 'flex-start' }}>
          <Soft of={known} wide={most} />
          <Flow style={{ alignSelf: 'stretch', maxWidth: most - 6 }}><Name id={known.id} title={known.name} none={!known.hasLettering} width={words.name} height={Math.max(84, Math.min(136, all * 0.095))} left /></Flow>
          {t && whole ? /* The name goes to its place first */ <Flow comes={late} after={90} onCame={onCame} style={{ alignSelf: 'stretch' }}><Words of={t} most={most} /></Flow> : <Quiet of={card} most={most} />}
        </Aside>
        {t && <TubeHere of={t} high={high} />}
      </OnPicture>
    </View>
  );
}

function Words({ of: t, most }: { of: TitleView; most: number }) {
  const can = useTodo(t), more = useActions(t.id, true).all, pressed = useTrailerPressed(), menu = arranged(can.menu, held(t) ? more : []);
  return (
    <>
      <Flow style={{ alignSelf: 'stretch', maxWidth: most }}>
        <Facts of={t} />
        <Scores of={t.scores} />
        {!!t.overview && <Say id={t.id} text={t.overview} />}
        <Line of={t} />
      </Flow>
      <Flow style={{ alignSelf: 'stretch' }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 26, rowGap: 16, marginTop: 16 }}>
          {can.main ? (
            <View style={{ minWidth: 210 }}>
              <Button main big wide height={52} icon={can.main.icon} solid={can.main.icon === 'play'} busy={can.main.busy} disabled={can.main.off} label={can.main.say} onPress={can.main.onPress}>{can.main.label}</Button>
              {can.part > 0 && <View style={{ marginTop: 12 }}><Bar at={can.part} high={4} over /></View>}
            </View>
          ) : can.again && (
            /* Where the large button will stand, and as large, so nothing moves when it comes */
            <View style={{ minWidth: 210 }}><Button big wide height={52} icon="refresh" busy={can.trying} onPress={can.again}>Try again</Button></View>
          )}
          <Acts of={can.small} menu={menu} />
        </View>
        {can.main && can.again && <View style={{ marginTop: 12, alignItems: 'flex-start' }}><Button icon="refresh" busy={can.trying} onPress={can.again}>Try again</Button></View>}
        {can.wrong && <View style={{ marginTop: 12, maxWidth: most }}><Note tone="fail" title={can.wrong} /></View>}
        {can.why !== '' ? <T kind="small" tone="label2" style={{ marginTop: 14, maxWidth: most }}>{can.why}</T>
          : t.trailers.length > 0 && !pressed.on && <T kind="small" style={{ marginTop: 14, fontSize: 13, lineHeight: 18, color: 'rgba(255,255,255,.8)' }}>The trailer comes from YouTube, only when you press it.</T>}
      </Flow>
    </>
  );
}

const ORDER = ['open', 'back', 'too', 'more', 'gaps', 'subs', 'filed', 'better', 'wrong', 'elsewhere'];
/** On a tablet the menu also has what a phone says beside its episodes: a season to ask for, and the episodes that are missing. */
const arranged = (menu: Deed[][], more: Deed[]): Deed[][] => {
  const [often = [], ...rest] = menu.length > 1 || !menu[0]?.some((x) => x.danger) ? menu : [[], ...menu], all = [...often, ...more.filter((x) => ['too', 'more', 'gaps'].includes(x.key))];
  return [all.sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)), ...rest].filter((l) => l.length);
};

const FACT = { fontWeight: '500' } as const;
/** "2014, 2 h 49 min, Sci-fi, Drama", and the small signs behind it, or all of them in the next line. */
function Facts({ of: t }: { of: TitleView }) {
  const n = real(t).length, all = [years(t), t.kind === 'series' ? n && many(n, 'season') : t.minutes && length(t.minutes), t.genres.join(', ')].filter((x): x is string => !!x), signs = signsOf(t), ink = useColours().label2, lies = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' } as const;
  if (!all.length && !signs.length) return null;
  return (
    <View accessible accessibilityLabel={[...all, ...signs.map((x) => x.aloud)].join(', ')} style={[lies, { columnGap: 10, rowGap: 7, marginTop: 17 }]}>
      {all.length > 0 && <View style={[lies, { flexShrink: 1 }]}>{all.map((text, i) => <Fragment key={text}>{i > 0 && <T tone="label2" accessible={false} style={[FACT, { marginHorizontal: 7 }]}>·</T>}<T tone="label2" style={[FACT, { flexShrink: 1 }]}>{text}</T></Fragment>)}</View>}
      <SmallSigns of={signs} ink={ink} size={LARGE} />
    </View>
  );
}

/** "8.7 IMDb". The number and whose it is, the same on every device. Each leads to its own page. */
function Scores({ of: all }: { of: Score[] }) {
  if (!all.length) return <T kind="small" tone="label2" style={{ marginTop: 14, marginBottom: 6 }}>No scores yet</T>;
  return (
    <View accessibilityLabel="Scores" style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4, marginLeft: -10 }}>
      {all.map((s) => {
        const x = score(s), words = (on: boolean) => <View style={{ minHeight: DROID ? 48 : 44, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center', backgroundColor: on ? 'rgba(255,255,255,.1)' : undefined }}><T kind="small" tone="label2" num style={{ lineHeight: 20 }}><T kind="small" num style={{ lineHeight: 20, fontWeight: '700' }}>{x.value}</T>{` ${x.name}`}</T></View>;
        return s.url ? <Press key={s.from} role="link" label={x.aloud} hint="Opens its page" round={12} onPress={() => out(s.url!)}>{({ pressed }) => words(pressed)}</Press> : <View key={s.from} accessible accessibilityLabel={x.aloud}>{words(false)}</View>;
      })}
    </View>
  );
}

const TEXT = { fontSize: 17, lineHeight: 24 } as const;
/** What it is about: three lines, and the rest opens where it stands. */
function Say({ id, text }: { id: string; text: string }) {
  const [all, setAll] = useState(false);
  useEffect(() => { setAll(false); }, [id]);
  return (
    <View style={{ marginTop: 16, marginBottom: 2 }}>
      {all ? <Press label={text} hint="Shows less" state={{ expanded: true }} round={6} sink={1} onPress={() => setAll(false)}><T style={TEXT}>{text}</T></Press> : <Cut text={text} lines={3} grown={5} bright style={TEXT} hint="Shows all of it" onMore={() => setAll(true)} />}
    </View>
  );
}

/** One quiet line. It only has a colour and a sign when something is going on. */
function Line({ of: t }: { of: TitleView }) {
  const c = useColours(), l = useLine(t), ink = l.tone ? toneOf(c, l.tone) : c.label;
  return (
    <>
      <View accessible accessibilityLabel={`${l.head} ${l.rest}`.trim()} accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 18 }}>
        {l.icon && <View style={{ marginTop: 1 }}><Icon name={l.icon} size={20} color={ink} bold={2.2} grows /></View>}
        <T tone="label2" style={{ flex: 1, fontSize: 16, lineHeight: 22 }}><T style={{ fontSize: 16, lineHeight: 22, fontWeight: '600', color: ink }}>{l.head}</T>{l.rest !== '' && ` ${l.rest}`}</T>
      </View>
      {l.steps && t.request && <View style={{ marginTop: 12, maxWidth: 460 }}><Frames of={t.request} big /></View>}
    </>
  );
}

/** The words while they are on their way: the same lines and buttons without anything in them, each as high as what comes. They come after a moment, so a quick answer has no flash before it. */
function Quiet({ of: k, most }: { of?: TitleCard; most: number }) {
  const breath = useBreath(), on = useSharedValue(0), seen = useAnimatedStyle(() => ({ opacity: on.value })), here = !!k && isHere(k), steps = !here && !!k && k.standing.kind === 'onTheWay' && !!k.standing.state;
  useEffect(() => { on.value = withDelay(180, withTiming(1, { duration: 220, ...FADES })); }, []);
  const bar = (width: number | `${number}%`, high: number, top: number) => <View style={{ height: high, marginTop: top, justifyContent: 'center' }}><View style={{ width, maxWidth: '100%', height: 14, borderRadius: 6, backgroundColor: 'rgba(255,255,255,.14)' }} /></View>;
  return (
    <Animated.View exiting={leaving()} accessible accessibilityRole="progressbar" accessibilityLabel="Loading" style={{ alignSelf: 'stretch', maxWidth: most }}><Animated.View style={seen}><Animated.View style={breath}>
      {bar(250, 24, 17)}{bar(270, DROID ? 48 : 44, 4)}{bar('96%', 24, 16)}{bar('100%', 24, 0)}{bar('78%', 24, 0)}{bar(210, 22, 20)}
      {steps && <View style={{ maxWidth: 460 }}>{bar('100%', 44, 12)}</View>}
      <View style={{ flexDirection: 'row', gap: 26, marginTop: 16 }}>
        <View style={{ width: 210, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,.2)' }} />
        <View style={{ flexDirection: 'row', gap: 6 }}>{(here ? [1, 2, 3] : [1]).map((n) => <View key={n} style={{ width: 78, height: 76, alignItems: 'center' }}><View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,.14)' }} /><View style={{ width: 44, height: 11, marginTop: 10, borderRadius: 6, backgroundColor: 'rgba(255,255,255,.14)' }} /></View>)}</View>
      </View>
      {bar(280, 18, 14)}
    </Animated.View></Animated.View></Animated.View>
  );
}
