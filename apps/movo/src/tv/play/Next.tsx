import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTitleAsk } from '@/api/requests';
import type { PlayStart } from '@/api/types';
import { Art, stillOf, wideOf } from '../stage/Art';
import { pt } from '../stage/pt';
import { W } from '../stage/W';
import { useComes } from './comes';
import { COUNT } from './couch';
import { Btn, FILL2, INK, useMoves, useShown } from './kit';
import { Pane } from './Pane';
import { CORNER, SIDE } from './where';

/** It lies at the right, above whatever is there. The card and what is in it fade by themselves, or the glass would lose its blur. */
function Card({ up, leaves, style, children }: { up: boolean; leaves?: boolean; style: ViewStyle; children: ReactNode }) {
  const moves = useMoves(), here = useComes() && !leaves;
  return (
    <Animated.View style={[{ position: 'absolute', right: pt(SIDE), bottom: pt(CORNER.foot), transform: [{ translateY: pt(up ? -CORNER.up : 0) }] }, moves({ transform: [400, 'glide'] })]}>
      <Pane thick round={26} seen={!leaves} ms={leaves ? 160 : 320} />
      <Animated.View style={[style, { opacity: here ? 1 : 0.02 }, moves({ opacity: [leaves ? 140 : 320, 'ease'] })]}>{children}</Animated.View>
    </Animated.View>
  );
}

/** The next episode begins by itself, and says so ten seconds before. The button fills up meanwhile. Whoever would rather see the credits says "Wait". */
export function Next({ film: f, left, stays, on, up, leaves }: { film: PlayStart; left: number; stays: boolean; on: string | null; up: boolean; leaves?: boolean }) {
  const e = f.next!, moves = useMoves(), white = useShown(on === 'on'), says = stays ? 'Next episode' : `Next episode in ${left} second${left === 1 ? '' : 's'}`, gone = stays ? 0 : (COUNT - left) / COUNT;
  return (
    <Card up={up} leaves={leaves} style={{ width: pt(stays ? 372 : 452), padding: pt(14), flexDirection: 'row', alignItems: 'center', gap: pt(18) }}>
      <View style={{ width: pt(172), height: pt(96.75), borderRadius: pt(14), overflow: 'hidden', backgroundColor: FILL2 }}><Art id={f.titleId} paths={[...(e.hasStill ? [stillOf(f.titleId, e.season, e.episode)] : []), wideOf(f.titleId)]} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <W size={16} high={21} num numberOfLines={1} style={{ color: INK.grey }}>{says}</W>
        <W size={20} high={25} weight="700" numberOfLines={2}>{e.name ?? `Episode ${e.episode}`}</W>
        <View style={{ flexDirection: 'row', gap: pt(18), marginTop: pt(14) }}>
          <Btn on={on === 'on'} main icon="play" high={46} side={18} size={16} label={`Watch now. ${says}. ${e.name ?? `Episode ${e.episode}`}`}
            under={<View style={[StyleSheet.absoluteFill, { borderRadius: pt(23), overflow: 'hidden' }]}><Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '100%', transformOrigin: 'left', transform: [{ scaleX: gone }], backgroundColor: white ? 'rgba(14,15,18,.18)' : 'rgba(255,255,255,.22)' }, !stays && moves({ transform: [1000, 'line'] })]} /></View>}>Watch now</Btn>
          {!stays && <Btn on={on === 'stay'} high={46} side={18} size={16} label="Wait. Don't start the next episode by itself">Wait</Btn>}
        </View>
      </View>
    </Card>
  );
}

/** Whether the next one can be asked for, and what became of it when somebody did. */
export function useWaits(f: PlayStart | null, sent: boolean) {
  const w = f && !f.next ? f.waits : null, data = useTitleAsk(f?.titleId ?? '').data, asked = sent || !!data?.seasons.find((s) => s.number === w?.season)?.asked, whole = w?.season !== f?.season;
  // Not before movo said whether it can be asked for: the first button that comes keeps what somebody is about to press
  return w && data && { ...w, whole, asked, mayAsk: !asked && !!data?.mayAsk, coming: !!data?.request && data.request.state !== 'asked' };
}

/** The next one isn't here. It can be asked for from the sofa, right after the end. */
export function Later({ waits: w, on, up, leaves }: { waits: NonNullable<ReturnType<typeof useWaits>>; on: string | null; up: boolean; leaves?: boolean }) {
  return (
    <Card up={up} leaves={leaves} style={{ minWidth: pt(380), paddingTop: pt(20), paddingHorizontal: pt(26), paddingBottom: pt(22) }}>
      <W size={16} high={21} num style={{ color: INK.grey }}>{`Season ${w.season}, episode ${w.number}`}</W>
      <W size={20} high={25} weight="700">{!w.asked ? "The next one isn't here yet" : w.coming ? 'It is on its way' : 'You asked for it'}</W>
      <View style={{ flexDirection: 'row', gap: pt(18), marginTop: pt(14) }}>
        {w.mayAsk ? <><Btn on={on === 'ask'} main icon="plus" high={46} side={18} size={16}>{w.whole ? `Ask for season ${w.season}` : 'Ask for it'}</Btn><Btn on={on === 'stay'} high={46} side={18} size={16}>Not now</Btn></> : <Btn on={on === 'stay'} main high={46} side={18} size={16}>All right</Btn>}
      </View>
    </Card>
  );
}
