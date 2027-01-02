import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTakeOut, putBack } from '@/api/play';
import type { CarryOn, RequestLine, TitleCard } from '@/api/types';
import { Bar, Card, Frames, Lifts, Opens, Poster, Press, Shelf, short as brief, Stays, toast, toneOf, wentWrong, Wide } from '@/kit';
import { Blend } from '@/kit/Blend';
import { CORNER, Icon, LIFT, say, T, useColours, useDark, useLarge, usePad, useWide, type Said } from '@/look';
import { prepare } from './ahead';
import { part, rest } from './watch';
import { comes, short, way, where } from './words';

/** The page of a title. */
export const page = (id: string, season?: number | null) => ({ pathname: '/title/[id]' as const, params: { id, ...(season ? { season: String(season) } : {}) } });
export const usePlay = () => { const router = useRouter(); return (titleId: string, p: { season?: number | null; episode?: number | null; from?: number } = {}) => router.push({ pathname: '/player', params: { titleId, ...(p.season != null && p.episode != null ? { season: String(p.season), episode: String(p.episode) } : {}), ...(p.from != null ? { from: String(p.from) } : {}) } }); };

/** A state in one line: its icon, its words, its colour. */
export function Says({ of: s, kind = 'smallStrong' }: { of: Said; kind?: 'smallStrong' | 'tinyStrong' }) {
  const c = useColours(), ink = toneOf(c, s.tone), pad = usePad(), low = kind === 'tinyStrong';
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: low && !pad ? 4 : 5 }}><Icon name={s.icon} size={low ? (pad ? 13 : 12) : 15} color={ink} bold={2.6} grows /><T kind={low && pad ? 'tiny' : kind} num style={{ color: ink, flexShrink: 1 }}>{s.text}</T></View>;
}

/** What stands under a cover: where it is on its way, else when it comes, else its year. plain: it is known to be here, so that isn't said. whole: there is room for "In the library", and not only for "Here". */
export function under(t: TitleCard, { soon, plain, whole }: { soon?: boolean; plain?: boolean; whole?: boolean } = {}): { sub: ReactNode; says: string } {
  const s = way(t.standing) ?? (!plain && t.standing.kind !== 'none' && t.standing.kind !== 'onTheWay' ? (whole ? where : short)(t.standing) : null);
  if (s) return { sub: <Says of={s} kind="tinyStrong" />, says: s.text };
  const text = t.comes ? comes(t.comes, soon && t.kind === 'movie') : t.year ? String(t.year) : '';
  return { sub: text, says: text };
}
/** A cover that opens its page. */
export function Title({ of: t, soon, plain, place }: { of: TitleCard; soon?: boolean; plain?: boolean; place?: number }) {
  const whole = usePad();
  return <Card id={t.id} place={place} to={page(t.id)} title={t.name} none={!t.hasPoster} {...under(t, { soon, plain, whole })} onNear={() => prepare(t.id)} onPress={() => prepare(t.id)} />;
}
/** Only in a list whose order means something. */
export const FIRST_TEN = 10;
/** more: it goes on as a page. places: the first ten have their number on the cover. */
export function Titles({ head, more, of, soon, plain, places, width }: { width?: number; places?: boolean; head?: string; more?: { label: string; onPress: () => void }; of: TitleCard[]; soon?: boolean; plain?: boolean }) {
  const large = useLarge();
  return <Shelf head={head} more={more} items={of} of={(t) => t.id} width={large ? undefined : width}>{(t, i) => <Title of={t} soon={soon} plain={plain} place={places && i < FIRST_TEN ? i + 1 : undefined} />}</Shelf>;
}

export const Disc = ({ size = 32 }: { size?: number }) => <View style={{ width: size, height: size, borderRadius: size, backgroundColor: 'rgba(8,9,11,.62)', alignItems: 'center', justifyContent: 'center' }}><Icon name="play" solid size={size * 0.44} color="#fff" /></View>;
const Edge = ({ round }: { round: number }) => <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: round, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,.2)' }]} />;

/** A wide picture of a title or an episode, with whatever lies on it. */
export function Shot({ id, name, season, episode, still, width, round = 14, children }: { id: string; name: string; season?: number | null; episode?: number | null; still?: boolean; width?: number | `${number}%`; round?: number; children?: ReactNode }) {
  // Each lies over the one before it, and that one goes when nobody sees it any more: as long as a picture grows into its page it is clear, and what is under it would shine through
  const c = useColours(), of = `${id} ${season} ${episode}`, [top, setTop] = useState({ of, n: 0 }), n = top.of === of ? top.n : 0, gone = useRef<ReturnType<typeof setTimeout>>(undefined), covers = (k: number) => () => { clearTimeout(gone.current); gone.current = setTimeout(() => setTop((o) => ({ of, n: o.of === of ? Math.max(o.n, k) : k })), 400); };
  useEffect(() => () => clearTimeout(gone.current), []);
  return (
    <View style={{ width: width ?? '100%', aspectRatio: 16 / 9, borderRadius: round, overflow: 'hidden', backgroundColor: c.fill2 }}>
      {/* Under it the poster, for a title without a wide picture */}
      {n < 1 && <Poster id={id} title={name} quiet size="l" round={0} from="24%" style={{ width: '100%', aspectRatio: 16 / 9 }} />}
      {n < 2 && <Wide id={id} onShown={covers(1)} style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]} />}
      {still && <Wide id={id} season={season} episode={episode} onShown={covers(2)} style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]} />}
      {children}<Edge round={round} />
    </View>
  );
}

/** Half-watched, or the next episode. The picture plays it, its name opens its page, and then the picture grows into that. */
export function Carry({ of: x, width }: { of: CarryOn; width: number }) {
  const c = useColours(), play = usePlay(), wide = useWide(), large = useLarge(), off = useTakeOut(), pad = usePad(), says = rest(x, pad);
  /* By the promise: the card is gone before the answer comes, and an answer to a card that is gone isn't heard */
  const away = (): void => void off.mutateAsync(x.titleId).then(() => toast(`${brief(x.name)} is off this row`, () => putBack(x.titleId)), (e) => wentWrong(e, "movo couldn't save that", away));
  return (
    <Opens to={page(x.titleId)} before={() => prepare(x.titleId)}>{(open) => <View style={{ width }}>
      <Press label={`${x.at ? 'Carry on with' : 'Watch'} ${x.name}. ${says}`} round={14} onPress={() => play(x.titleId, x)} onLongPress={away} atOnce hold="Take it off this row">
        <Lifts shape={16 / 9}><Shot id={x.titleId} name={x.name} season={x.season} episode={x.episode} still={!wide && x.episode !== null}>
          <Blend colors={['rgba(6,7,9,0)', 'rgba(6,7,9,.66)']} locations={[0.5, 1]} style={StyleSheet.absoluteFill} />
        </Shot></Lifts><Stays>
          <View style={{ position: 'absolute', left: 10, bottom: 13 }}><Disc size={34} /></View>
          {x.at > 0 && <View style={{ position: 'absolute', left: 54, right: 12, bottom: 28 }}><Bar at={part(x)} high={4} over /></View>}
        </Stays>
      </Press>
      {/* A tablet shows the way out that a phone has under a long press */}
      {pad && <Press label={`Take ${x.name} off this row`} round={14} onPress={away} style={{ position: 'absolute', right: 0, top: 0 }}><View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(12,13,16,.6)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={15} color="#fff" bold={2.6} /></View></View></Press>}
      <Press label={`About ${x.name}`} round={8} onNear={() => prepare(x.titleId)} onPress={open}>
        <View style={{ minHeight: 48, paddingTop: 8, paddingHorizontal: 2, paddingBottom: 2 }}>
          <T kind={wide ? 'strong' : 'smallStrong'} numberOfLines={large ? 3 : 1}>{x.name}</T>
          <T kind={wide && !pad ? 'small' : 'tiny'} num style={{ color: c.label2 }} numberOfLines={large ? 3 : 1}>{says}</T>
        </View>
      </Press>
    </View>}</Opens>
  );
}

/** One that somebody asked for and doesn't have yet. */
export function Way({ of: r, sub, onPress }: { of: RequestLine; sub?: string; onPress: () => void }) {
  const c = useColours(), dark = useDark(), s = say(r), large = useLarge(), pad = usePad(), /* At the very largest sizes one word needs the whole card */ huge = useWindowDimensions().fontScale > 2.2;
  if (pad) return (
    <Press label={[r.titleName, sub, s.text].filter(Boolean).join(', ')} round={CORNER.cover(18, 12)} onPress={onPress}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 12, borderRadius: CORNER.cover(18, 12), backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>
        <Lifts><Poster id={r.titleId} title={r.titleName} size="m" quiet /></Lifts>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T kind="strong" numberOfLines={large ? 3 : 1}>{r.titleName}</T>
          {sub && <T kind="tiny" tone="label2" numberOfLines={1}>{sub}</T>}
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ marginTop: 10, marginBottom: 7 }}><Frames of={r} /></View>
          <Says of={s} kind="tinyStrong" />
        </View>
      </View>
    </Press>
  );
  return (
    <Press label={[r.titleName, sub, s.text].filter(Boolean).join(', ')} round={CORNER.cover(20, 10)} onPress={onPress} style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: large ? 'flex-start' : 'center', gap: 14, padding: 10, borderRadius: CORNER.cover(20, 10), backgroundColor: c.card, minHeight: 116, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>
        {!huge && <Lifts><Poster id={r.titleId} title={r.titleName} size="m" quiet /></Lifts>}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T kind="strong" numberOfLines={large ? 3 : 1}>{r.titleName}</T>
          {sub && <T kind="small" tone="label2" numberOfLines={large ? 3 : 1}>{sub}</T>}
          <Says of={s} />
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ marginTop: 6, marginLeft: -2 }}><Frames of={r} /></View>
        </View>
      </View>
    </Press>
  );
}
