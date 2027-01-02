import { LinearGradient } from 'expo-linear-gradient';
import { useContext, useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { runs, usePerson } from '@/api/client';
import { useSeenTitles } from '@/api/play';
import type { TitleCard } from '@/api/types';
import { Poster } from '@/kit';
import { useCalm, type Said } from '@/look';
import { comes, kindOf, short, way } from '@/phone/find/words';
import { openPage } from '../go';
import { InAmong } from './among';
import { asks } from './asks';
import { LIFTS } from './Lift';
import { Long } from './Long';
import { C, pt, ROUND, type Ink } from './pt';
import { Shade } from './Shade';
import { BEST, COVER, GENRE, LISTED } from './sizes';
import { Sign } from './Sign';
import { useFirst } from './Quiet';
import { Lower, Spot, type SpotProps } from './Spot';
import { Title, W } from './W';

export const inkOf = (tone: Said['tone']): Ink => (tone === 'off' ? 'label2' : tone);
/** How far somebody is in it. */
export const Far = ({ at, high = 4, ground = 'rgba(255,255,255,.42)', ink = '#fff' }: { at: number; high?: number; ground?: string; ink?: string }) => <View style={{ height: pt(high), borderRadius: pt(2), overflow: 'hidden', backgroundColor: ground }}><View style={{ height: '100%', width: `${Math.max(0, Math.min(1, at)) * 100}%`, borderRadius: pt(2), backgroundColor: ink }} /></View>;
/** A state with its icon, in its colour. */
export function Says({ of: s, size = 11.5, high = 15, icon = 10, bold = 2.8, gap = 4 }: { of: Said; size?: number; high?: number; icon?: number; bold?: number; gap?: number }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(gap) }}><Sign name={s.icon as never} size={icon} tone={inkOf(s.tone)} bold={bold} /><W size={size} high={high} weight="600" num numberOfLines={1} tone={inkOf(s.tone)} style={{ flexShrink: 1 }}>{s.text}</W></View>;
}

/** What lies on a cover: how far one is, or that one has seen it. lit: the cover is chosen and brings its own dark (Long.tsx). */
export function Seen({ id, lit, over = 0 }: { id: string; lit?: boolean; /** So much higher, because a line stands under it */ over?: number }) {
  const s = useSeenTitles().data?.find((x) => x.titleId === id);
  if (!s) return null;
  if (s.watched) return <View style={{ position: 'absolute', right: pt(7), bottom: pt(7 + over), width: pt(24), height: pt(24), borderRadius: pt(12), alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(8,9,11,.82)' }}><Sign name="check" size={13} color="#fff" bold={3.2} /></View>;
  return s.part ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: pt(over), paddingTop: pt(26), paddingHorizontal: pt(8), paddingBottom: pt(8) }}><Animated.View style={[StyleSheet.absoluteFill, { opacity: lit ? 0 : 1, transitionProperty: 'opacity', transitionDuration: lit ? 100 : 300 }]}><LinearGradient colors={['rgba(6,7,9,0)', 'rgba(6,7,9,.78)']} style={StyleSheet.absoluteFill} /></Animated.View><Far at={s.part} /></View> : null;
}

/** So many of a list whose order means something have their number on the cover. */
export const FIRST_TEN = 10;
/** The dark under it keeps white on it at more than 4.5 to 1, also when the cover is white there. The same as on the phone */
const DARK = 'radial-gradient(ellipse 82% 74% at 0% 0%, rgba(8,9,11,.68) 48%, rgba(8,9,11,.56) 62%, rgba(8,9,11,.32) 76%, rgba(8,9,11,.1) 90%, rgba(8,9,11,0) 100%)';
/** The place of a title in such a list. It lies on the cover and is lifted with it. */
const Place = ({ n }: { n: number }) => <View style={[{ position: 'absolute', left: 0, right: 0, top: 0, aspectRatio: 1, borderTopLeftRadius: pt(ROUND.cover), overflow: 'hidden', paddingLeft: pt(BEST.place.left), paddingTop: pt(BEST.place.top) }, { experimental_backgroundImage: DARK } as object]}><Title size={BEST.place.size} high={BEST.place.line} tight={-0.03} style={{ color: '#fff' }}>{String(n)}</Title></View>;

/** Somebody has to answer, so that is seen on the cover also while it isn't chosen. The words for it stand in the chosen one. */
export const Asks = ({ of: s }: { of: Said }) => <View style={{ position: 'absolute', right: pt(COVER.sign.in), top: pt(COVER.sign.in), width: pt(COVER.sign.size), height: pt(COVER.sign.size), borderRadius: pt(COVER.sign.size / 2), alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(8,9,11,.82)' }}><Sign name={s.icon as never} size={COVER.sign.icon} tone={inkOf(s.tone)} bold={3} /></View>;

/** What the line in a chosen cover says: what it is, and its first genre, or where it stands. A day in the future stands alone. */
export const lineOf = (t: Pick<TitleCard, 'kind' | 'genres'>, state?: string | null, day?: string | null) => (state || !day ? [kindOf(t.kind), state ?? t.genres[0]].filter(Boolean).join(' · ') : day);

/** What a cover and everything like it does when it is chosen: it gets longer, and its line stands in that. With what goes through a row as large cards it agrees on how long (large.tsx). */
export function LongSpot({ of: t, line, picture, children, ...rest }: Omit<SpotProps, 'look' | 'round' | 'inner' | 'children' | 'under'> & { of: Pick<TitleCard, 'id' | 'hasPoster'>; line: string; picture: (round: number, past: number) => ReactNode; children?: (on: boolean) => ReactNode }) {
  const among = useContext(InAmong), says = useRef(line);
  says.current = line;
  useEffect(() => { among?.own.set(t.id, { grow: COVER.grow, more: COVER.more, line: () => says.current }); }, [among, t.id]);
  return <Spot {...rest} look="long" round={pt(ROUND.cover)} style={[{ width: pt(COVER.wide), height: pt(COVER.high) }, rest.style]} inner={{ width: pt(COVER.wide), height: pt(COVER.high + COVER.more), marginTop: pt(-COVER.more / 2) }}>{(on) => <Long id={t.id} on={on} bare={!t.hasPoster} round={pt(ROUND.cover)} line={line} picture={picture}>{children?.(on)}</Long>}</Spot>;
}

export interface CoverProps { of: TitleCard; /** Its place in a list whose order means something */ place?: number; /** It is known to be here, so that isn't said */ plain?: boolean; /** All of them are films for the cinema */ soon?: boolean; /** It stands in a list whose order means something */ listed?: boolean; first?: boolean; onPress?: () => void; onFocus?: () => void; ref?: SpotProps['ref'] }
const stateOf = (t: TitleCard, plain?: boolean) => way(t.standing) ?? (!plain && t.standing.kind !== 'none' && t.standing.kind !== 'onTheWay' ? short(t.standing) : null);
/** The cover of a title in a row or a wall: only its picture, and one line while it is chosen. OK opens its page. */
export function Cover({ of: t, place, plain, soon, listed, first, onPress, onFocus, ref }: CoverProps) {
  const s = stateOf(t, plain), day = t.comes ? comes(t.comes, soon && t.kind === 'movie') : null, shown = useFirst(t.hasPoster), me = usePerson(), line = lineOf(t, s?.text, day);
  const spot = { ref, opens: t.id, first, onFocus, label: [place && `Number ${place}`, t.name, kindOf(t.kind), t.genres[0], s?.text ?? day].filter(Boolean).join(', '), onPress: onPress ?? (() => openPage(t.id)) };
  const on = <>{!!place && <Place n={place} />}{s && asks(t.standing, runs(me)) && <Asks of={s} />}</>;
  if (listed) return <Spot {...spot} look="genre" round={pt(ROUND.cover)} style={{ width: pt(COVER.wide), height: pt(COVER.high) }}>{(lit) => <Listed of={t} on={lit} line={line} shown={shown}>{on}</Listed>}</Spot>;
  return <LongSpot {...spot} of={t} line={line} picture={(round, past) => <Poster id={t.id} title={t.name} quiet none={!t.hasPoster} onShown={shown} onMissing={shown} round={round} style={{ width: pt(COVER.wide) + 2 * past }} />}>{(lit) => <>{on}<Seen id={t.id} lit={lit} /></>}</LongSpot>;
}
/** In a list whose order means something the line stands in every cover, and the chosen one gets no longer. What lies on the cover comes a little nearer than the cover, as on an Apple TV. Without a picture its name stands over the line. */
function Listed({ of: t, on, line, shown, children }: { of: TitleCard; on: boolean; line: string; shown: () => void; children: ReactNode }) {
  const among = useContext(InAmong), calm = useCalm(), bare = !t.hasPoster, L = LISTED;
  useEffect(() => { among?.own.set(t.id, { grow: GENRE.grow, more: 0 }); }, [among, t.id]);
  return (
    <View style={{ width: pt(COVER.wide), height: pt(COVER.high), borderRadius: pt(ROUND.cover), overflow: 'hidden' }}>
      <Poster id={t.id} title={bare ? '' : t.name} quiet none={bare} onShown={shown} onMissing={shown} round={pt(ROUND.cover)} style={{ width: pt(COVER.wide) }} />
      <Shade colour="#000000" stops={L.below} style={StyleSheet.absoluteFill} />
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: on && LIFTS && !calm ? L.near : 1 }] }, !calm && { transitionProperty: 'transform', transitionDuration: 300, transitionTimingFunction: 'ease-out' }]}>
        {children}
        {bare && <Title size={L.name.size} high={L.name.line} numberOfLines={4} style={{ position: 'absolute', left: '8%', right: '8%', bottom: pt(L.over + 8), color: '#fff' }}>{t.name}</Title>}
        <Seen id={t.id} lit over={L.over} />
        <View style={{ position: 'absolute', left: pt(COVER.side), right: pt(COVER.side), bottom: 0, height: pt(2 * L.foot), justifyContent: 'center' }}>
          <W size={L.size} high={L.line} weight="500" center num numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: `rgba(255,255,255,${on ? 1 : L.ink})` }}>{line}</W>
        </View>
      </Animated.View>
    </View>
  );
}
/** The same with its name under it, for what somebody looks for. */
export function NamedCover({ of: t, width, plain, soon, first, onPress, onFocus, sub, bare, ref }: Omit<CoverProps, 'place'> & { /** In points of the drawing */ width: number; /** A word in place of the year */ sub?: string; /** Only its name */ bare?: boolean }) {
  const s = stateOf(t, plain), text = sub ?? (t.comes ? comes(t.comes, soon && t.kind === 'movie') : t.year ? String(t.year) : ''), shown = useFirst(t.hasPoster);
  return (
    <Spot ref={ref} look="cover" round={pt(ROUND.cover)} opens={t.id} first={first} onFocus={onFocus} label={[t.name, s?.text ?? text].filter(Boolean).join(', ')} onPress={onPress ?? (() => openPage(t.id))} style={{ width: pt(width) }}
      under={(on) => (
        <Lower on={on} by={9}>
          <W size={12.5} high={16} weight={on ? '700' : '600'} numberOfLines={1} style={{ marginTop: pt(8), color: on ? '#fff' : C.label }}>{t.name}</W>
          {bare ? null : s ? <Says of={s} /> : <W size={11.5} high={15} weight="500" tone="label2" numberOfLines={1}>{text}</W>}
        </Lower>
      )}>
      <Poster id={t.id} title={t.name} quiet none={!t.hasPoster} onShown={shown} onMissing={shown} round={pt(ROUND.cover)} style={{ width: pt(width) }}><Seen id={t.id} /></Poster>
    </Spot>
  );
}
