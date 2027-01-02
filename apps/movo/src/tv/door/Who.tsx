import { useRouter } from 'expo-router';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useTVEventHandler, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { queries } from '@/api/client';
import { signOutOf } from '@/api/door';
import { forget } from '../opened';
import { switchTo, useSession } from '@/api/session';
import { useCalm } from '@/look';
import { useBack } from '../back';
import { Face } from '../stage/Face';
import { last } from '../stage/focus';
import { Overs } from '../stage/Frame';
import { frame, useFrame } from '../stage/keep';
import { Lift } from '../stage/Lift';
import { C, pt } from '../stage/pt';
import { question } from '../stage/Sheet';
import { Sign } from '../stage/Sign';
import { SNAP, Spot } from '../stage/Spot';
import { W } from '../stage/W';
import { fly } from './greet';
import { Come, Head, Step } from './parts';
import { recent } from './recent';

const EACH = 140, GAP = 44, SIZE = 128, GROW = 1.12, RIM = `0 0 0 ${pt(4)}px #0b0c0e, 0 0 0 ${pt(8)}px #fff, 0 ${pt(22)}px ${pt(40)}px ${pt(-12)}px rgba(0,0,0,.75)`;

/** Everybody who signed in on this TV, each with their own place in every film. Whoever was here last is chosen. Holding OK signs one of them out. */
export function Who() {
  const { seats } = useSession(), router = useRouter(), over = useFrame((f) => f.over.length > 0), begin = useMemo(() => Math.max(0, seats.findIndex((s) => s.id === recent())), []), n = seats.length + 1, busy = useRef(false), calm = useCalm(), [away, setAway] = useState<string | null>(null);
  useTVEventHandler((e) => { if (e.eventType !== 'focus' && e.eventType !== 'blur') last.pressed = Date.now(); });
  useBack(over, () => frame.shut());
  // The face leaves its place first, and a moment later this page goes: in the same moment nobody would see it leave
  const enter = (i: number) => { if (away) return; const s = seats[i]!, x = 480 - (n * EACH + (n - 1) * GAP) / 2 + i * (EACH + GAP) + EACH / 2, w = SIZE * GROW; setAway(s.id); fly({ id: s.id, name: s.name, picture: s.picture, x: x - w / 2, y: 264 - w / 2, w }); requestAnimationFrame(() => { queries.clear(); void switchTo(s.id); }); };
  const off = async (id: string, name: string) => { if (busy.current) return; busy.current = true; if (await question({ title: `Sign ${name} out on this TV?`, text: 'Everything they watched and asked for stays. To come back they need their phone, or their password.', ok: 'Sign out' })) { forget(id); await signOutOf(id); } busy.current = false; };
  return (
    <View style={{ flex: 1, backgroundColor: C.ground, experimental_backgroundImage: 'radial-gradient(80% 90% at 50% 0%, #23262d, #0b0c0e)' }}>
      <View style={{ flex: 1 }} importantForAccessibility={over ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={over}><Step>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Head center>Who is watching?</Head>
          <View style={{ flexDirection: 'row', gap: pt(GAP), marginTop: pt(46), marginBottom: pt(40) }}>
            {seats.map((s, i) => <Come key={s.id} i={i * 1.2}><One name={s.name} away={away === s.id && !calm} first={i === begin} onPress={() => enter(i)} onHold={() => void off(s.id, s.name)}><Face of={s} size={SIZE} grows={GROW} /></One></Come>)}
            <Come i={seats.length * 1.2}><One name="Somebody else" onPress={() => router.push({ pathname: '/pair', params: { at: 'code' } })}><View style={{ flex: 1, borderRadius: pt(SIZE / 2), alignItems: 'center', justifyContent: 'center', backgroundColor: C.fill, borderWidth: pt(2), borderColor: 'rgba(255,255,255,.2)' }}><Sign name="plus" size={46} /></View></One></Come>
          </View>
          <W size={16} high={22} tone="label2" center>Only people who have signed in on this TV are shown.</W>
        </View>
      </Step></View>
      <Overs />
    </View>
  );
}

function One({ name, first, away, onPress, onHold, children }: { name: string; first?: boolean; /** Their face is on its way into the corner (Fly.tsx), so it isn't here any more */ away?: boolean; onPress: () => void; onHold?: () => void; children: ReactNode }) {
  const calm = useCalm(), [on, setOn] = useState(false), moves = !calm && { transitionProperty: 'transform' as const, transitionDuration: 340, transitionTimingFunction: SNAP };
  return (
    <Spot look="own" round={pt(SIZE / 2)} first={first} label={name} hold={onHold ? 'Sign out on this TV' : undefined} onPress={onPress} onHold={onHold} onFocus={() => setOn(true)} onBlur={() => setOn(false)} style={{ width: pt(EACH), alignItems: 'center' }}
      under={<Animated.View style={[{ marginTop: pt(16), transform: [{ translateY: on ? pt(10) : 0 }] }, moves]}><W size={20} high={25} weight={on ? '700' : '600'} center numberOfLines={1} style={{ width: pt(EACH), color: on ? '#fff' : C.label2 }}>{name}</W></Animated.View>}>
      <Lift on={on} grow={GROW} round={pt(SIZE / 2)} ring={RIM} ms={340} style={{ width: pt(SIZE), height: pt(SIZE), opacity: away ? 0 : 1 }}>{children}</Lift>
    </Spot>
  );
}
