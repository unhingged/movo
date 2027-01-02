import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useMe } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { useTitleAsk } from '@/api/requests';
import type { PlayStart } from '@/api/types';
import { clock } from '@/look';
import { Shot, useStrip } from '@/player';
import { useSeason } from '../api';
import { Art, stillOf, wideOf } from '../stage/Art';
import { pt, RIM, ROUND } from '../stage/pt';
import { Far } from '../stage/Cover';
import { Shade } from '../stage/Shade';
import { GO } from '../stage/sizes';
import { Title, W } from '../stage/W';
import { even, type Film } from './couch';
import { Btn, FILL2, GROUP, Ic, INK, Spot, useMoves } from './kit';
import { OPENS, SHOT, SIDE, WIDE as SCREEN } from './where';

export interface Card { id: string; name: string; says: string; label: string; now: boolean; seen: boolean; /** How far somebody is in it, 0 to 1 */ part: number; season?: number; episode?: number; at?: number }
export interface Later { season: number; asked: boolean }
export interface Shelf { kind: 'Episodes' | 'Chapters'; cards: Card[]; later: Later | null; spots: NonNullable<Film['shelf']> }
const mins = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;

/** What Down leads to: the episodes of this season that are here, or the chapters of a film. null: there is nothing. */
export function useShelf(f: PlayStart | null, now: number): Shelf | null {
  const series = f?.episode != null, id = f?.titleId ?? '', season = f?.season ?? 0, names = useSeason(id, season, series).data, mine = usePlayTitle(id, series).data, ask = useTitleAsk(id).data, may = !!useMe().data, slow = Math.floor(now / 15) * 15, part = f && !series ? f.chapters.filter((c) => c.at <= now).at(-1)?.at : undefined;
  return useMemo(() => {
    if (!f) return null;
    const whole = (cards: Card[], later: Later | null, kind: Shelf['kind']): Shelf => ({ kind, cards, later, spots: { all: even([...cards.map((c) => c.id), ...(later && !later.asked ? ['later'] : [])]), now: cards.find((c) => c.now)?.id ?? cards[0]!.id } });
    if (!series) {
      if (f.chapters.length < 2) return null;
      return whole(f.chapters.map((c, i) => { const on = c.at === part || (part === undefined && i === 0); return { id: `part:${c.at}`, name: c.name, says: clock(c.at), label: `${c.name}, at ${clock(c.at)}${on ? ', playing' : ''}`, now: on, seen: false, part: 0, at: c.at }; }), null, 'Chapters');
    }
    const list = (mine?.episodes ?? []).filter((e) => e.season === season && e.here), all = list.some((e) => e.episode === f.episode) ? list : [{ season, episode: f.episode!, here: true, at: null, length: f.length, watched: false }];
    const cards = all.map((e): Card => {
      const on = e.episode === f.episode, known = names?.find((x) => x.number === e.episode), name = known?.name || (on && f.episodeName) || `Episode ${e.episode}`, length = on ? f.length : e.length ?? (known?.minutes ?? 0) * 60, at = on ? slow : e.at ?? 0, seen = e.watched && !on, says = `Episode ${e.episode}${!length ? '' : at ? `, ${mins(length - at)} left` : `, ${mins(length)}`}`;
      return { id: `ep:${e.episode}`, name, says, label: `${name}, ${says}${on ? ', playing' : seen ? ', watched' : ''}`, now: on, seen, part: at && length && !seen ? Math.min(1, at / length) : 0, season, episode: e.episode };
    });
    const after = ask?.seasons.find((s) => s.number === season + 1), later = after && after.here === 0 && after.out > 0 && (after.asked || (may && ask!.mayAsk)) ? { season: after.number, asked: after.asked } : null;
    return whole(cards, later, 'Episodes');
  }, [f, series, season, names, mine, ask, may, slow, part]);
}

const WIDE = SHOT.wide, GAP = SHOT.between, LAST = 330;

/** The row under the words. It begins at the one that is on, and there is always one more to see on both sides of the one that is chosen. */
export const Row = memo(function Row({ shelf: s, film: f, open, on }: { shelf: Shelf; film: PlayStart; open: boolean; on: string | null }) {
  const moves = useMoves(), i = s.cards.findIndex((c) => c.id === on), last = s.cards.length, at = on === 'later' ? last : i >= 0 ? i : Math.max(0, s.cards.findIndex((c) => c.now)), left = (n: number) => SIDE + n * (WIDE + GAP), to = useRef(0), was = useRef(false);
  const w = at === last ? LAST : WIDE, x = left(at), next = w + SIDE, end = left(last) + (s.later ? LAST : -GAP) + SIDE, now = open && !was.current ? 0 : to.current;
  if (open) to.current = Math.max(0, Math.min(x < now + next ? x - next : x + w > now + SCREEN - next ? x + w - SCREEN + next : now, end - SCREEN));
  was.current = open;
  // It stands at its place when it opens, and only moves from then on. The rule has to be there before the first step: one that comes along with it does nothing yet
  const [glides, set] = useState(false);
  useEffect(() => set(open), [open]);
  useStrip(f.strip, open && s.kind === 'Chapters' ? s.cards[at]?.at ?? 0 : null);
  return (
    <Animated.View accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', left: 0, width: pt(SCREEN), top: pt(OPENS.from), height: pt(SHOT.high + 24), opacity: open ? 1 : 0 }, moves({ opacity: [220, 'ease'] })]}>
      {/* As large as what lies in it: a screen reader leaves out what lies outside of its parent */}
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: pt(end), height: pt(SHOT.high), transform: [{ translateX: pt(-to.current) }] }, glides && open && moves({ transform: [420, 'glide'] })]}>
        {/* A series can have hundreds in one season */}
        {s.cards.map((c, n) => Math.abs(n - at) < 9 && <One key={c.id} card={c} n={n} left={left(n)} on={open && on === c.id} film={f} />)}
        {s.later && <View style={{ position: 'absolute', left: pt(left(last)), width: pt(LAST), height: pt(SHOT.high), borderRadius: pt(ROUND.wide), backgroundColor: GROUP, paddingHorizontal: pt(18), justifyContent: 'center', alignItems: 'flex-start' }}>
          <W size={15} high={20} style={{ color: INK.grey }}><W size={15} high={20} weight="700">{`Season ${s.later.season} isn't here yet.`}</W>{s.later.asked ? ' You asked for it.' : ' Ask now, and it may be here when you get there.'}</W>
          {!s.later.asked && <View style={{ marginTop: pt(10) }}><Btn on={open && on === 'later'} icon="plus" high={33} side={15} size={14.5}>{`Ask for season ${s.later.season}`}</Btn></View>}
        </View>}
      </Animated.View>
    </Animated.View>
  );
});

/** Everything about it stands in the picture: its name, and in the line below that, where an Apple TV has it, how far it is and how long it runs. */
function One({ card: c, n, left, on, film: f }: { card: Card; n: number; left: number; on: boolean; film: PlayStart }) {
  const moves = useMoves();
  return (
    <Spot on={on} label={c.label} state={{ selected: c.now }} style={{ position: 'absolute', left: pt(left), width: pt(WIDE), zIndex: on ? 2 : 0 }}>
      <Animated.View style={[{ width: pt(WIDE), height: pt(SHOT.high), borderRadius: pt(ROUND.wide), backgroundColor: FILL2, boxShadow: on ? RIM : undefined, transform: [{ scale: on ? 1.07 : 1 }] }, moves({ transform: [340, 'snap'] })]}>
        <View style={{ flex: 1, borderRadius: pt(ROUND.wide), overflow: 'hidden' }}>
          <Picture card={c} n={n} film={f} />
          <Shade colour="#04060a" stops={[[0, 0], [0.4, 0.3], [0.74, 0.62], [0.86, 1]]} style={{ position: 'absolute', left: 0, right: 0, top: pt(SHOT.high - 74), bottom: 0 }} />
          <View style={{ position: 'absolute', left: pt(GO.side), right: pt(8), bottom: pt(SHOT.foot) }}>
            <W accessible={false} size={12.5} high={16} weight="600" numberOfLines={1}>{c.name}</W>
            <View style={{ minHeight: pt(SHOT.line), flexDirection: 'row', alignItems: 'center', gap: pt(5) }}>
              {c.part > 0 && <View style={{ width: pt(18) }}><Far at={Math.max(0.08, c.part)} high={3} ground="rgba(255,255,255,.38)" /></View>}
              <W accessible={false} size={11.5} high={SHOT.line} weight="500" num numberOfLines={1} style={{ color: INK.quiet, flexShrink: 1 }}>{c.says}</W>
            </View>
          </View>
        </View>
        {c.now && <Badge>{c.episode === undefined ? 'Now' : 'Playing'}</Badge>}
        {c.seen && <View style={{ position: 'absolute', right: pt(7), top: pt(7), width: pt(21), height: pt(21), borderRadius: pt(10.5), backgroundColor: 'rgba(12,13,16,.72)', alignItems: 'center', justifyContent: 'center' }}><Ic name="check" size={13} bold={3} color={INK.grey} /></View>}
      </Animated.View>
    </Spot>
  );
}
const Badge = ({ children }: { children: ReactNode }) => <View style={{ position: 'absolute', left: pt(7), top: pt(7), paddingVertical: pt(2), paddingHorizontal: pt(8), borderRadius: pt(10), backgroundColor: 'rgba(12,13,16,.78)' }}><W accessible={false} size={11.5} high={16} weight="600">{children}</W></View>;

/** So wide the film's own small picture is when it fills the whole height. */
const FILLS = Math.ceil((SHOT.high * 16) / 9);
/** A still of the episode, or what the film shows half a minute into the chapter. Before movo has made those a chapter has its number. */
const Picture = memo(function Picture({ card: c, n, film: f }: { card: Card; n: number; film: PlayStart }) {
  if (c.episode !== undefined) return <Art id={f.titleId} paths={[stillOf(f.titleId, c.season!, c.episode), wideOf(f.titleId)]} />;
  if (f.strip) return <Shot strip={f.strip} at={c.at! + 30} width={pt(FILLS)} round={0} style={{ position: 'absolute', left: pt((WIDE - FILLS) / 2), top: 0 }} />;
  return <View style={{ height: pt(SHOT.high - 30), alignItems: 'center', justifyContent: 'center' }}><Title accessible={false} size={38} high={44} style={{ color: 'rgba(255,255,255,.85)' }}>{`${n + 1}`}</Title></View>;
});
