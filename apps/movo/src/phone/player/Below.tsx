import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, FlatList, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, withTiming, type SharedValue } from 'react-native-reanimated';
import { useAskFor } from '@/api/requests';
import { titleQuery } from '@/api/titles';
import type { PlayStart } from '@/api/types';
import { OVER_TIME, Press, wentWrong, Wide } from '@/kit';
import { clock, CORNER, Icon, T } from '@/look';
import { age, length, score, years } from '@/phone/find/words';
import { Shot, type Playing } from '@/player';
import { useKept } from './Grown';
import { Plate, QUIET } from './lines';
import { useSeason } from './season';
import type { Sizes } from './sizes';

/** Under the words: what this is, or its chapters or episodes. */
export type Low = 'info' | 'parts';
export const RISE = { duration: 340, easing: Easing.bezier(0.32, 0.72, 0, 1) };
const GAP = 14, ROUND = CORNER.wide(12), ON = { borderWidth: 2.5, borderColor: '#fff' } as const;

export interface BelowProps {
  open: Low | null;
  p: Playing;
  z: Sizes;
  /** How wide the screen is: the row goes from edge to edge */
  width: number;
  /** How far a finger has pulled it down. The bar and the words above it go along */
  pulled: SharedValue<number>;
  /** It says how high it is, because that comes from its words */
  onHigh: (high: number) => void;
  onJump: (to: number) => void;
  onEpisode: (n: number) => void;
  onTouch: () => void;
  onClose: () => void;
}

/** What comes from below while the film goes on. It hangs under the words, and the whole block goes up by its height. Pulled down it closes. */
export function Below({ open, p, z, width, pulled, onHigh, onJump, onEpisode, onTouch, onClose }: BelowProps) {
  const [what, seen] = useKept(open), f = p.film, me = useRef<ComponentRef<typeof View>>(null);
  // Down closes, across goes along the row
  const pull = useMemo(() => Gesture.Pan().activeOffsetY(9).failOffsetY(-9).failOffsetX([-9, 9])
    .onUpdate((e) => { pulled.value = Math.max(0, e.translationY); })
    .onEnd((e) => { if (e.translationY > 44 || e.velocityY > 700) runOnJS(onClose)(); })
    .onFinalize(() => { pulled.value = withTiming(0, RISE); }), [pulled, onClose]);
  useEffect(() => { if (!seen) return; const t = setTimeout(() => { if (me.current) AccessibilityInfo.sendAccessibilityEvent(me.current as never, 'focus'); }, 380); return () => clearTimeout(t); }, [seen, what]);
  if (!what || !f) return null;
  return (
    <GestureDetector gesture={pull}>
      <Animated.View ref={me} collapsable={false} pointerEvents={seen ? 'auto' : 'none'} onAccessibilityEscape={onClose} onLayout={(e) => onHigh(e.nativeEvent.layout.height)} style={{ width, minHeight: z.shelf, opacity: seen ? 1 : 0, transitionProperty: 'opacity', transitionDuration: OVER_TIME }}>
        {what === 'info' ? <About p={p} film={f} z={z} onFirst={() => { p.jump(0); p.play(); onClose(); }} />
          : f.episode != null ? <Episodes key={`${f.titleId}-${f.season}`} film={f} at={Math.floor(p.at / 15) * 15} z={z} width={width} onTouch={onTouch} onEpisode={onEpisode} />
            : <Chapters key={f.id} film={f} at={p.at} z={z} width={width} onTouch={onTouch} onJump={onJump} />}
      </Animated.View>
    </GestureDetector>
  );
}

// ---------- Info ----------

function About({ p, film: f, z, onFirst }: { p: Playing; film: PlayStart; z: Sizes; onFirst: () => void }) {
  const t = useQuery(titleQuery(f.titleId)).data, wide = Math.round(z.shelf * (z.menu > 300 ? 1.1 : z.card < 150 ? 1.16 : 1.42)), old = t?.age ? age(t.age) : null;
  const facts: [text: string, aloud?: string][] = t ? [[years(t) ?? ''], [length(Math.max(1, Math.round(p.length / 60)))], ...(old ? [old] : []), [t.genres.slice(0, 3).join(', ')]].filter((x): x is [string, string?] => !!x[0]) : [[length(Math.max(1, Math.round(p.length / 60)))]];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 18, paddingTop: 4, paddingLeft: z.left, paddingRight: z.right }}>
      <Wide id={f.titleId} season={f.season} episode={f.episode} style={{ width: wide, height: Math.round((wide * 9) / 16), borderRadius: ROUND }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 18 }}>
          <View style={{ flexShrink: 1, minWidth: 0, maxWidth: 620 }}>
            <T kind="small" num accessibilityLabel={facts.map(([a, b]) => b ?? a).join(', ')} maxFontSizeMultiplier={1.27} style={{ fontSize: 15, lineHeight: 20, fontWeight: '600', color: '#fff' }}>{facts.map(([x]) => x).join('\u00a0\u00a0·  ' /* A dot never begins a line */)}</T>
            {!!t?.overview && <T kind="small" numberOfLines={z.menu > 300 ? 2 : 3} maxFontSizeMultiplier={1.27} style={{ marginTop: 3, fontSize: 15, lineHeight: 20, color: QUIET }}>{t.overview}</T>}
          </View>
          <Plate icon="undo" onPress={onFirst}>From the beginning</Plate>
        </View>
        {/* Under the button there is room, so the scores may go on to the edge */}
        {!!t?.scores.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, marginTop: 8, maxHeight: 24 * (z.menu > 300 ? 1.2 : 1), overflow: 'hidden' }}>{t.scores.map((s) => { const x = score(s); return (
          <T key={s.from} kind="small" num accessibilityLabel={x.aloud} maxFontSizeMultiplier={1.27} style={{ fontSize: 13, lineHeight: 20, color: QUIET }}><T kind="small" num maxFontSizeMultiplier={1.27} style={{ fontSize: 15, lineHeight: 20, fontWeight: '700', color: '#fff' }}>{x.value}</T>{` ${x.of}  ${x.name}`}</T>
        ); })}</View>}
      </View>
    </View>
  );
}

// ---------- Chapters and episodes ----------

interface Card { key: string; picture: ReactNode; name: string; says: string; label: string; now: boolean; seen?: boolean; far?: number; onPress: () => void }

/** A row of pictures. It begins at the one that is on, with a piece of the one before it. */
function Row({ label, list, z, width, last, onTouch }: { label: string; list: Card[]; z: Sizes; width: number; /** After the last card, and how wide that is */ last?: { wide: number; card: ReactNode }; onTouch: () => void }) {
  const step = z.card + GAP, all = z.left + z.right + list.length * step - GAP + (last ? last.wide + GAP : 0), now = Math.max(0, list.findIndex((c) => c.now));
  const from = Math.max(0, Math.min(all - width, now * step - z.card * 0.42)), [ends, setEnds] = useState({ left: from > 2, right: from < all - width - 2 });
  return (
    <View>
      <FlatList
        horizontal data={list} keyExtractor={(c) => c.key} accessibilityLabel={label} showsHorizontalScrollIndicator={false} contentContainerStyle={{ /* for the ring round the one that is on */ paddingTop: 4, paddingLeft: z.left, paddingRight: z.right, gap: GAP }}
        contentOffset={{ x: from, y: 0 }} getItemLayout={(_, index) => ({ index, length: z.card, offset: z.left + index * step })} initialNumToRender={Math.max(8, now + 6)} onScrollBeginDrag={onTouch} scrollEventThrottle={32}
        onScroll={(e) => { const x = e.nativeEvent.contentOffset.x, left = x > 2, right = x < all - width - 2; setEnds((was) => (was.left === left && was.right === right ? was : { left, right })); }}
        renderItem={({ item }) => <Part card={item} z={z} />} ListFooterComponent={last ? <View style={{ width: last.wide }}>{last.card}</View> : undefined}
      />
      {/* It ends softly before the camera and the round corners, but only where a card goes on: over the bare film it would be a dark box */}
      <Soft side="left" wide={z.left} on={ends.left} /><Soft side="right" wide={z.right} on={ends.right} />
    </View>
  );
}
const Soft = ({ side, wide, on }: { side: 'left' | 'right'; wide: number; on: boolean }) => <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 4, bottom: 0, width: wide, [side]: 0, opacity: on ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 160 }}><LinearGradient colors={['rgba(0,0,0,.72)', 'rgba(0,0,0,0)']} start={{ x: side === 'left' ? 0.2 : 0.8, y: 0 }} end={{ x: side === 'left' ? 1 : 0, y: 0 }} style={{ flex: 1 }} /></Animated.View>;

function Part({ card: { picture, name, says, label, now, seen, far = 0, onPress }, z }: { card: Card; z: Sizes }) {
  const high = Math.round((z.card * 9) / 16);
  return (
    /* No wave on Android: its cut would take the ring around the one that is on */
    <Press style={{ width: z.card }} onPress={onPress} label={label} state={{ selected: now }} round={ROUND} sink={0.97}>
      {({ pressed }) => (
        <View collapsable={false} style={{ gap: 7 }}>
          <View style={{ width: z.card, height: high, borderRadius: ROUND, overflow: 'hidden' }}>
            {picture}
            {far > 0.01 && !seen && <View style={{ position: 'absolute', left: 8, right: 8, bottom: 8, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,.4)', overflow: 'hidden' }}><View style={{ width: `${Math.min(1, far) * 100}%`, height: 3, backgroundColor: '#fff' }} /></View>}
            {pressed && <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(255,255,255,.14)' }} />}
            {seen && <View style={{ position: 'absolute', right: 7, top: 7, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(12,13,15,.78)' }}><Icon name="check" size={14} color="#fff" bold={3} /></View>}
          </View>
          {now && <View pointerEvents="none" style={{ position: 'absolute', left: -2.5, top: -2.5, width: z.card + 5, height: high + 5, borderRadius: ROUND + 2.5, ...ON }} />}
          <View>
            <T kind="smallStrong" numberOfLines={1} maxFontSizeMultiplier={1.27} style={{ fontSize: 15, lineHeight: 19, color: '#fff' }}>{name}</T>
            <T kind="small" num numberOfLines={1} maxFontSizeMultiplier={1.31} style={{ marginTop: 1, fontSize: 13, lineHeight: 17, color: QUIET }}>{says}</T>
          </View>
        </View>
      )}
    </Press>
  );
}

interface List { film: PlayStart; at: number; z: Sizes; width: number; onTouch: () => void }

/** Their pictures are movo's small ones. A film that has none yet shows its wide picture in each, darker. */
function Chapters({ film: f, at, z, width, onTouch, onJump }: List & { onJump: (to: number) => void }) {
  // Drawn anew when another one begins, and not four times a second
  let here = 0;
  f.chapters.forEach((c, i) => { if (at + 0.5 >= c.at) here = i; });
  return <Scenes film={f} here={here} z={z} width={width} onTouch={onTouch} onJump={onJump} />;
}
const Scenes = memo(function Scenes({ film: f, here, z, width, onTouch, onJump }: Omit<List, 'at'> & { here: number; onJump: (to: number) => void }) {
  return <Row label="Chapters" z={z} width={width} onTouch={onTouch} list={f.chapters.map((c, i) => {
    const now = i === here, time = clock(c.at), until = f.chapters[i + 1]?.at ?? f.length;
    // A little after its start: the first picture is often black
    return { key: `${c.at}`, name: c.name, says: time, label: `${c.name}, at ${time}${now ? ', playing' : ''}`, now, onPress: () => onJump(c.at), picture: f.strip ? <Shot strip={f.strip} at={Math.min(c.at + 30, (c.at + until) / 2)} width={z.card} round={ROUND} /> : <Wide id={f.titleId} style={{ flex: 1, opacity: 0.55 }} /> };
  })} />;
}, (a, b) => a.film === b.film && a.here === b.here && a.z.card === b.z.card && a.z.left === b.z.left && a.width === b.width);

function Episodes({ film: f, at, z, width, onTouch, onEpisode }: List & { onEpisode: (n: number) => void }) {
  const { list, after } = useSeason(f, at);
  // Without them there is nothing to begin at yet
  if (!list.length) return null;
  return <Row label={`Episodes of season ${f.season}`} z={z} width={width} onTouch={onTouch} last={after ? { wide: 268, card: <Ask titleId={f.titleId} {...after} /> } : undefined}
    list={list.map((e) => ({ key: `${e.n}`, name: e.name, says: e.says, label: e.label, now: e.now, seen: e.seen, far: e.far, onPress: () => onEpisode(e.n), picture: <Wide id={f.titleId} season={f.season} episode={e.n} style={{ flex: 1 }} /> }))} />;
}

/** What is missing can be asked for right here. */
function Ask({ titleId, season, asked, may }: { titleId: string; season: number; asked: boolean; may: boolean }) {
  const ask = useAskFor(), sent = asked || ask.isSuccess, send = (): void => void ask.mutateAsync({ ask: { titleId, seasons: [season], episodes: null, qualityId: null }, done: () => {} }).catch((e) => wentWrong(e, "That didn't work", send));
  return (
    <View style={{ paddingVertical: 12, paddingHorizontal: 14, borderRadius: CORNER.card(16), backgroundColor: 'rgba(255,255,255,.12)', gap: 9, alignItems: 'flex-start' }}>
      <T kind="small" maxFontSizeMultiplier={1.2} style={{ fontSize: 14, lineHeight: 18, color: QUIET }}><T kind="small" maxFontSizeMultiplier={1.2} style={{ fontSize: 14, lineHeight: 18, fontWeight: '700', color: '#fff' }}>{`Season ${season} isn't here yet.`}</T>{sent ? ' You asked for it.' : ' Ask now, and it may be here when you get there.'}</T>
      {!sent && may && <Plate icon="plus" busy={ask.isPending} onPress={send}>{`Ask for season ${season}`}</Plate>}
    </View>
  );
}
