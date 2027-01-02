import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { clock } from '@/look';
import { pt } from '../stage/pt';
import { W } from '../stage/W';
import { Spot, useMoves } from './kit';
import { BAR, broad, KNOB, SIDE, under, WIDE } from './where';

/** The bar, from edge to edge: where the film is, what of it is there already, and the marks of its chapters. Below it the time at that place, and at the right end what is left. Left and right go ten seconds, OK pauses. */
export function Line({ on, runs, at, length, ahead, marks }: { on: boolean; runs: boolean; at: number; length: number; ahead: number; /** Seconds at which a chapter begins */ marks: number[] }) {
  const moves = useMoves(), share = length ? Math.max(0, Math.min(1, at / length)) : 0, part = (n: number) => `${length ? Math.max(0, Math.min(1, n / length)) * 100 : 0}%` as const, /* Before movo has answered nobody knows the place, and an empty bar says less than a wrong one */ known = length > 0, white = known && (on || runs), now = clock(at), left = `-${clock(Math.max(0, length - at))}`;
  return (
    <View style={{ height: pt(BAR.times - BAR.middle + (BAR.high + BAR.line) / 2) }}>
      <View style={{ height: pt(BAR.high), borderRadius: pt(BAR.high / 2), overflow: 'hidden', backgroundColor: 'rgba(255,255,255,.22)' }}>
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: part(ahead), backgroundColor: 'rgba(255,255,255,.14)' }} />
        {/* Chosen it is white as far as the film is. Otherwise it is paler, and only the mark at its end is white */}
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, width: part(at), backgroundColor: '#ffffff', opacity: white ? 1 : 0.32 }, moves({ opacity: [160, 'ease'] })]} />
        {marks.map((m) => <View key={m} style={{ position: 'absolute', left: part(m), top: 0, bottom: 0, width: pt(1.5), marginLeft: pt(-0.75), backgroundColor: 'rgba(8,9,11,.88)' }} />)}
        {known && <View style={{ position: 'absolute', left: part(at), top: 0, bottom: 0, width: pt(BAR.mark + 1.5), marginLeft: pt(-Math.min(BAR.mark + 1, share * (WIDE - 2 * SIDE))), paddingLeft: pt(1), paddingRight: pt(0.5), backgroundColor: 'rgba(8,9,11,.5)' }}><View style={{ flex: 1, backgroundColor: '#ffffff' }} /></View>}
      </View>
      {KNOB > 0 && <Knob at={part(at)} large={white} />}
      {known && <>
        <W accessible={false} size={BAR.size} high={BAR.line} weight="600" num numberOfLines={1} style={[TIMES, { left: pt(under(share, now, left) - LOOSE), width: pt(broad(now) + 2 * LOOSE), textAlign: 'center' }]}>{now}</W>
        <W accessible={false} size={BAR.size} high={BAR.line} weight="600" num numberOfLines={1} style={[TIMES, { right: 0 }]}>{left}</W>
      </>}
      <Spot on={on} label="Pause or play. Left and right go ten seconds" value={{ text: `${now} of ${clock(length)}` }} style={StyleSheet.absoluteFill} />
    </View>
  );
}
/** The place of the film, while the line is chosen: white, with a dark and a white ring. Its middle is the middle of the line. */
function Knob({ at, large }: { at: `${number}%`; large: boolean }) {
  const moves = useMoves(), size = 24 * KNOB;
  return (
    <View style={{ position: 'absolute', left: at, top: pt(BAR.high / 2) }}>
      <Animated.View style={[{ position: 'absolute', left: pt(-size / 2), top: pt(-size / 2), width: pt(size), height: pt(size), borderRadius: pt(size / 2), backgroundColor: '#ffffff', boxShadow: `0 0 0 ${pt(5 * KNOB)}px rgba(0,0,0,.55), 0 0 0 ${pt(8 * KNOB)}px #fff`, transform: [{ scale: large ? 1 : 0 }] }, moves({ transform: [160, 'snap'] })]} />
    </View>
  );
}
/** The letters of an Android TV are a little narrower. In a box that is wide enough for both, the time stands under its mark with either. */
const LOOSE = 6;
const TIMES = { position: 'absolute', top: pt(BAR.times - BAR.middle + (BAR.high - BAR.line) / 2) } as const;
