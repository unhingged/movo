import { useQuery } from '@tanstack/react-query';
import { useRef, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { playTitle, useTakeOut } from '@/api/play';
import { titleQuery } from '@/api/titles';
import type { CarryOn, PlayTitle, RequestLine, TitleView } from '@/api/types';
import { failed, Poster, short } from '@/kit';
import { say } from '@/look';
import { fresh, part, rest } from '@/phone/find/watch';
import { ago, cap, length, res, seasons } from '@/phone/find/words';
import { inside } from './featured';
import { openPage, watch } from './go';
import { Art, stillOf, wideOf } from './stage/Art';
import { B } from './stage/B';
import { Far, Says } from './stage/Cover';
import { Five } from './stage/Five';
import { useCard } from './stage/Glow';
import { frame } from './stage/keep';
import { Line } from './stage/Line';
import { Group, Row } from './stage/lists';
import { C, EDGE, pt, ROUND } from './stage/pt';
import { Fold } from './stage/Quiet';
import { Calm } from './stage/Room';
import { openSheet, Sheet } from './stage/Sheet';
import { Sign } from './stage/Sign';
import { Spot } from './stage/Spot';
import { Title, W } from './stage/W';
import { GO } from './stage/sizes';
import { undo } from './stage/undo';
import { Undone, useUndo } from './stage/Undone';
import { Wide } from './stage/Wide';

/** A wide picture of a title or an episode: the still of the episode, else the picture of the title, else a part of its poster. Only the one that will stay is shown, so nothing turns into something else twice. */
export function Shot({ id, season, episode, still, width, round = 14, children }: { id: string; season?: number | null; episode?: number | null; still?: boolean; width: number; round?: number; children?: React.ReactNode }) {
  return (
    <View style={{ width: pt(width), aspectRatio: 16 / 9, borderRadius: pt(round), overflow: 'hidden', backgroundColor: C.fill2 }}>
      <Art id={id} top={24} paths={[...(still && season != null && episode != null ? [stillOf(id, season, episode)] : []), wideOf(id), `/art/${encodeURIComponent(id)}/poster`]} />
      {children}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: pt(round), borderWidth: pt(0.5), borderColor: 'rgba(255,255,255,.14)' }]} />
    </View>
  );
}

/** One of Carry on watching, for Undo */
export const carried = (id: string) => `carry ${id}`;
/** Half-watched, or the next episode. Everything about it stands in the picture. OK goes on with it, and holding it shows what else there is. Once it was taken off it says "Undo" for as long as somebody stays on it. */
export function Carry({ of: x }: { of: CarryOn }) {
  const says = rest(x), own = useRef<ComponentRef<typeof View>>(null), key = carried(x.titleId), off = useTakeOut(), { on: was, over, takes } = useUndo(key, `${x.name} is back`), go = () => { if (was) takes(); else watch(x.titleId, x); };
  const away = () => undo.offers({ key, view: own.current, leaves: () => off.mutateAsync(x.titleId).catch(() => failed(`movo couldn't take ${short(x.name)} off`)) });
  return (
    <Spot ref={own} look="shot" round={pt(10)} label={was ? `${x.name} is off this row. Undo` : `${x.at ? 'Carry on with' : 'Watch'} ${x.name}. ${says}`} onPress={go} onPlay={go} hold="More about it" onHold={was ? undefined : () => openSheet(() => <Held of={x} away={away} />)} style={{ width: pt(GO.wide) }}>
      {(on) => <><Wide id={x.titleId} name={x.name} on={on}>
        <Sign name="play" size={9} color="#fff" solid />
        {/* A next episode was never begun, so there is no line for it */}
        {x.at > 0 && <View style={{ width: pt(18) }}><Far at={Math.max(0.08, part(x))} high={3} ground="rgba(255,255,255,.38)" /></View>}
        <W size={11.5} high={16} weight="500" num numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{inside(x)}</W>
      </Wide><Undone on={over} round={pt(ROUND.wide)}>Off this row</Undone></>}
    </Spot>
  );
}
/** What else can be done with something that was begun. */
function Held({ of: x, away }: { of: CarryOn; away: () => void }) {
  const then = (does: () => void) => () => { frame.shut(); does(); };
  return (
    <Sheet title={x.name}>
      <Group>
        <Row first icon="play" title="Carry on" chevron={false} onPress={then(() => watch(x.titleId, x))} />
        <Row icon="undo" title="From the start" chevron={false} onPress={then(() => watch(x.titleId, { season: x.season, episode: x.episode, from: 0 }))} />
        <Row icon="info" title={`About this ${x.kind === 'series' ? 'series' : 'movie'}`} chevron={false} onPress={then(() => openPage(x.titleId))} />
        <Row icon="close" title="Take it off this row" sub="Your place in it is kept" chevron={false} onPress={then(away)} />
      </Group>
    </Sheet>
  );
}

/** Something on its way home, with its five frames. */
export function WayCard({ of: r, onPress }: { of: RequestLine; onPress: () => void }) {
  const s = say(r), sub = r.seasons.length ? cap(seasons(r.seasons)) : '', card = useCard();
  return (
    <Spot look="way" round={pt(10)} ground={card} edge={EDGE} label={[r.titleName, sub, s.text].filter(Boolean).join(', ')} onPress={onPress} style={{ width: pt(340) }} inner={{ minHeight: pt(120), flexDirection: 'row', alignItems: 'center', gap: pt(14), padding: pt(12) }}>
      <Poster id={r.titleId} title={r.titleName} quiet round={pt(8)} style={{ width: pt(64) }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <W size={14.5} high={19} weight="600" numberOfLines={1}>{r.titleName}</W>
        <Says of={s} icon={15} bold={2.5} gap={5} />
        <View style={{ marginTop: pt(7) }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Five of={r} /></View>
      </View>
    </Spot>
  );
}

/** The newest one that came because of this person, until they have begun with it. */
export function Came({ of: r }: { of: RequestLine | undefined }) {
  const p = useQuery({ ...playTitle(r?.titleId ?? ''), enabled: !!r }).data, t = useQuery({ ...titleQuery(r?.titleId ?? ''), enabled: !!r }).data;
  return <Fold open={!!r && !!t?.addedAt && !t.goneAt && !(p && !fresh(p))}>{r && t && <IsHere of={r} t={t} p={p} />}</Fold>;
}
function IsHere({ of: r, t, p }: { of: RequestLine; t: TitleView; p: PlayTitle | undefined }) {
  const card = useCard(), facts = [t.kind === 'movie' ? t.minutes && length(t.minutes) : r.seasons.length > 0 && cap(seasons(r.seasons)), t.copy?.resolution && `in ${res(t.copy.resolution)}`].filter(Boolean).join(', '), play = () => watch(r.titleId, p?.next ?? {});
  return (
    <Line block={false} style={{ marginBottom: pt(31) }}>
      <View style={{ width: pt(560), minHeight: pt(188), flexDirection: 'row', alignItems: 'center', gap: pt(16), padding: pt(16), borderRadius: pt(10), backgroundColor: card, boxShadow: EDGE }}>
        <Poster id={r.titleId} title={r.titleName} quiet round={pt(8)} style={{ width: pt(104) }} />
        <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start' }}>
          <Title size={19} high={23} tight={-0.03} accessibilityRole="header">{`${r.titleName} is here`}</Title>
          <W size={14.5} high={19} weight="500" tone="label2" style={{ marginTop: pt(4), marginBottom: pt(20) }}>{`You asked for it ${ago(r.askedAt)}.${facts && ` ${facts}.`}`}</W>
          <Calm><B icon="play" label={`Watch ${r.titleName}`} onPress={play} onPlay={play}>Watch</B></Calm>
        </View>
      </View>
    </Line>
  );
}
