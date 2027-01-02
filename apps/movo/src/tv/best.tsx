/* A few titles that are here and that this person hasn't seen, as large pictures: three fill the screen. Which ones and for how long is said by phone/find/today.ts, the same on every device. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { makeMutable, withTiming } from 'react-native-reanimated';
import { useBest } from '@/api/play';
import type { TitleCard } from '@/api/types';
import { useCalm } from '@/look';
import { dayOf, forToday } from '@/phone/find/today';
import { kindOf } from '@/phone/find/words';
import { openPage } from './go';
import { usePlaying } from './play/now';
import { Art, wideOf } from './stage/Art';
import { Glimpse } from './stage/Glimpse';
import { useFrame } from './stage/keep';
import { FADES, FILM, MELTS } from './stage/move';
import { Name } from './stage/Name';
import { useAwake, usePreviews } from './stage/previews';
import { pt } from './stage/pt';
import { Shade } from './stage/Shade';
import { Shelf } from './stage/Shelf';
import { BEST } from './stage/sizes';
import { soundGoes } from './stage/sound';
import { Spot } from './stage/Spot';
import { W } from './stage/W';
import { Why } from './stage/Why';
import { reasonOf } from './who';

/** From the moment one is chosen: its piece is asked for, and it plays. Whoever goes past asks for nothing. */
const LOADS = 700, PLAYS = 2600;
const ROUND = pt(BEST.round);

/** not: what stands on the page already. */
export function Best({ not }: { not: { id: string }[] }) {
  const all = useBest().data, day = dayOf(), had = not.map((t) => t.id).join(' '), of = useMemo(() => forToday(all ?? [], day, new Set(had.split(' '))), [all, day, had]), cut = useMemo(() => ({ round: ROUND, more: pt(BEST.more), wide: pt(BEST.wide), words: (id: string) => { const t = of.find((x) => x.id === id); return t ? <Said of={t} /> : null; } }), [of]);
  return <Shelf moves head="Here, and you haven't seen them" items={of} of={(t) => t.id} width={BEST.wide} high={BEST.high} gap={BEST.gap} cut={cut}>{(t) => <Big of={t} />}</Shelf>;
}

/** Everything about it stands in the picture, on its dark end. */
function Big({ of: t }: { of: TitleCard }) {
  const [on, setOn] = useState(false), why = reasonOf(t), paths = [...(t.hasBackdrop ? [wideOf(t.id)] : []), `/art/${encodeURIComponent(t.id)}/poster` as const];
  return (
    <Spot look="best" round={ROUND} opens={t.id} label={[t.name, why?.aloud, whatOf(t)].filter(Boolean).join(', ')} onPress={() => openPage(t.id)} onFocus={() => setOn(true)} onBlur={() => { soundGoes(); setOn(false); }} style={{ width: pt(BEST.wide) }}>
      <View style={{ width: pt(BEST.wide), height: pt(BEST.high), borderRadius: ROUND, overflow: 'hidden' }}>
        <Art id={t.id} top={20} paths={paths} />
        {t.glimpse && <Piece of={t.id} on={on} />}
        <Said of={t} />
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: ROUND, borderWidth: pt(0.5), borderColor: 'rgba(255,255,255,.14)' }]} />
      </View>
    </Spot>
  );
}

const whatOf = (t: TitleCard) => t.genres.slice(0, 2).join(', ') || kindOf(t.kind);
/** What stands on one, and the dark under it. */
function Said({ of: t }: { of: TitleCard }) {
  const why = reasonOf(t);
  return (
    <>
      <Shade colour="#04060a" stops={BEST.below} style={StyleSheet.absoluteFill} />
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: pt(BEST.side), right: pt(BEST.side), bottom: pt(BEST.foot), alignItems: 'flex-start' }}>
        {why && <Why as={BEST.why} star={why.star} style={{ maxWidth: '100%', marginBottom: pt(BEST.why.after) }}>{why.text}</Why>}
        <Name id={t.id} title={t.name} width={BEST.name.wide} height={BEST.name.high} sizes={BEST.name.fonts} place={BEST.name.high} wide={BEST.wide - 2 * BEST.side} />
        <W size={BEST.size} high={BEST.line} weight="500" numberOfLines={1} style={{ marginTop: pt(BEST.name.over), color: '#fff' }}>{whatOf(t)}</W>
      </View>
    </>
  );
}

/** Its piece, while it is chosen and nothing else is going on. Once for each time it is chosen. The player is only there for that long: a row of six would keep six of them. */
function Piece({ of: id, on }: { of: string; on: boolean }) {
  const calm = useCalm(), previews = usePreviews(), awake = useAwake(), busy = useFrame((n) => n.over.length > 0 || n.menu), film = usePlaying() !== null, may = on && !calm && previews && awake && !busy && !film;
  const [at, setAt] = useState<'rests' | 'loads' | 'plays'>('rests'), [there, keep] = useState(false), [seen] = useState(() => makeMutable(0)), goes = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leaves = useCallback((long: number) => { seen.value = withTiming(0, { duration: long, easing: MELTS, reduceMotion: FADES }); setAt('rests'); clearTimeout(goes.current); goes.current = setTimeout(() => keep(false), long + 100); }, [seen]);
  useEffect(() => {
    if (!may) return;
    const loads = setTimeout(() => { clearTimeout(goes.current); keep(true); setAt('loads'); }, LOADS), plays = setTimeout(() => setAt('plays'), PLAYS);
    return () => { clearTimeout(loads); clearTimeout(plays); leaves(FILM.gone); };
  }, [may, leaves]);
  useEffect(() => () => clearTimeout(goes.current), []);
  return there ? <Glimpse of={at === 'rests' ? null : id} on={at === 'plays'} seen={seen} shape={BEST.wide / BEST.high} onComes={() => { seen.value = withTiming(1, { duration: FILM.comes, easing: MELTS, reduceMotion: FADES }); }} onEnds={() => leaves(FILM.ends)} /> : null;
}
