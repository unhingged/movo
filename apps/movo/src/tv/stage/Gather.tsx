import { createContext, useContext, useMemo, type ReactNode } from 'react';
import Animated, { makeMutable, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import type { StyleProp, ViewStyle } from 'react-native';
import { Among, InAmong, type Line } from './among';
import type { RoomState } from './keep';
import type { Rect } from './large';
import { HIGH, pt } from './pt';

interface Seen { left: number; top: number; width: number; height: number }
const seen = (v: unknown) => (v as { getBoundingClientRect?: () => Seen } | null)?.getBoundingClientRect?.() ?? null;
/** So far down a line comes when the page has to move for it, and between these two it is seen well enough where it is. */
const COMES = pt(150), HIGHEST = pt(90), LOWEST = pt(HIGH - 40);

/** Covers in lines under each other. The page draws only what is near, so where a line far away stands is worked out from those that are there. */
class Lines implements Line {
  lines: string[][] = [];
  among!: Among;
  /** The line whose covers have become cards */
  readonly out: SharedValue<number> = makeMutable(-1);
  private lineOf = (id: string) => this.lines.findIndex((l) => l.includes(id));
  rect = (i: number): Rect | null => {
    const b = seen(this.among.at(this.among.ids[i]!));
    return b && b.width ? { x: b.left, y: b.top, w: b.width, h: b.width * 1.5 } : null;
  };
  beside = (i: number, k: number) => this.lineOf(this.among.ids[i] ?? '') === this.lineOf(this.among.ids[k] ?? '');
  opens = (i: number) => { this.out.value = this.lineOf(this.among.ids[i]!); };
  bring = (i: number, room: RoomState | null, then: (view: unknown) => void) => {
    const id = this.among.ids[i]!, to = this.lineOf(id);
    this.out.value = to;
    let left = 14;
    const look = () => {
      const r = this.rect(i);
      if (r && ((r.y > HIGHEST && r.y + r.h < LOWEST) || !room?.jump || left < 1)) { then(this.among.at(id)); return; }
      if (left-- < 1 || !room?.jump) { then(null); return; }
      const y = r ? r.y : this.guess(to), at = y === null ? null : Math.max(0, Math.min(room.most, room.far + y - COMES));
      // It is as near as the page can bring it, or nothing here says where it is
      if (r && (at === null || Math.abs(at - room.far) < 2)) { then(this.among.at(id)); return; }
      if (at !== null) { room.jump(at); room.far = at; }
      setTimeout(look, 40);
    };
    look();
  };
  /** Where a line would be that isn't drawn. */
  private guess(to: number): number | null {
    const here = this.lines.flatMap((l, n) => { const b = seen(this.among.at(l[0]!)); return b?.width ? [{ n, y: b.top }] : []; });
    if (!here.length) return null;
    const a = here[0]!, b = here.at(-1)!, step = b.n > a.n ? (b.y - a.y) / (b.n - a.n) : pt(220), near = Math.abs(to - a.n) < Math.abs(to - b.n) ? a : b;
    return near.y + (to - near.n) * step;
  }
}
const InLines = createContext<Lines | null>(null);

/** Around a grid of covers, so that they can be gone through as large cards. lines: the titles in each line. total, more: a long list that isn't all here yet. */
export function Gather({ lines, total, more, children }: { lines: string[][]; total?: number; more?: () => void; children: ReactNode }) {
  const own = useMemo(() => { const l = new Lines(), among = new Among(l); l.among = among; return l; }, []);
  own.lines = lines; own.among.ids = useMemo(() => lines.flat(), [lines]); own.among.total = total; own.among.more = more;
  return <InLines value={own}><InAmong value={own.among}>{children}</InAmong></InLines>;
}
/** One line of it. Its covers go while the cards grow out of them, and the other lines stay. */
export function Lined({ n, style, children }: { n: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const own = useContext(InLines), out = own?.out, on = own?.among.seen, goes = useAnimatedStyle(() => ({ opacity: out && on && out.value === n ? on.value : 1 }));
  return <Animated.View collapsable={false} style={[style, goes]}>{children}</Animated.View>;
}
