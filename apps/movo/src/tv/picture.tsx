import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { usePerson } from '@/api/client';
import { useChoosing } from '@/faces/choosing';
import { called, hasIt, regular, REGULARS, saysOf } from '@/faces/regulars';
import { Letter } from '@/faces/Letter';
import { Picture } from '@/faces/Picture';
import { useCalm } from '@/look';
import { Face } from './stage/Face';
import { Lift } from './stage/Lift';
import { Line } from './stage/Line';
import { PAGE } from './stage/move';
import { pt } from './stage/pt';
import { Room } from './stage/Room';
import { Sign } from './stage/Sign';
import { SNAP, Spot } from './stage/Spot';
import { Title, W } from './stage/W';

const EACH = 92, GROW = 1.16, RIM = `0 0 0 ${pt(3)}px #0b0c0e, 0 0 0 ${pt(6)}px #fff, 0 ${pt(18)}px ${pt(34)}px ${pt(-12)}px rgba(0,0,0,.75)`, IDS = REGULARS.map((r) => r.id), LINES = [[null, ...IDS.slice(0, 6)], IDS.slice(6)];
const wait = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });

/** Your picture. The one in focus is large, with its name and who has it, and OK chooses it. Then the TV goes back to the account, and the old picture closes there. */
export function YourPicture() {
  const calm = useCalm(), person = usePerson(), open = useRef(true), pressed = useRef(0);
  useEffect(() => () => { open.current = false; }, []);
  const c = useChoosing(async () => { if (calm) { if (open.current) router.back(); return; } await wait(Math.max(0, pressed.current + 320 - Date.now())); if (open.current) router.back(); await wait(PAGE); });
  const [on, setOn] = useState(regular(person.picture)?.id ?? null), chosen = c.save.isPending ? (c.save.variables ?? null) : c.now, who = on ? c.held.get(on) : undefined;
  const wrong = c.wrong && c.save.variables === on ? c.wrong : undefined, word = wrong ?? (who ? hasIt(who) : chosen === on ? 'This is yours now' : 'Press OK to choose it');
  const choose = (id: string | null) => {
    const has = id && c.held.get(id);
    // It stands under the name already
    if (has) { AccessibilityInfo.announceForAccessibility(hasIt(has)); return; }
    if (c.save.isPending) return;
    if (id === c.now && (id || c.bare)) { router.back(); return; }
    pressed.current = Date.now(); c.save.mutate(id);
  };
  return (
    <Room deep full>
      <View style={{ flex: 1 }}>
        <View pointerEvents="none" style={{ position: 'absolute', left: pt(60), right: pt(60), top: pt(36), flexDirection: 'row', alignItems: 'center', gap: pt(36) }}>
          <View style={{ borderRadius: pt(103), boxShadow: `0 ${pt(24)}px ${pt(60)}px ${pt(-18)}px rgba(0,0,0,.8)` }}><Face of={c.me} as={on} size={206} quick /></View>
          <View style={{ flex: 1 }}>
            <W size={14.5} high={19} weight="500" tone="label2">Your picture</W>
            <Title size={46} high={50} tight={-0.045} numberOfLines={1} adjustsFontSizeToFit style={{ marginTop: pt(4), marginBottom: pt(8) }}>{called(on, c.me.name)}</Title>
            <W size={14.5} high={19} weight="500" tone={wrong ? 'fail' : 'label2'}>{word}</W>
            <W size={11.5} high={15} weight="500" tone="label2" style={{ marginTop: pt(12) }}>Everybody in this movo sees it.</W>
          </View>
        </View>
        <View style={{ position: 'absolute', left: pt(60), right: pt(60), top: pt(284) }}>
          {LINES.map((ids, i) => <Line key={i} block={false} gap={pt(26)} style={{ marginBottom: pt(26) }}>{ids.map((id) => <One key={id ?? 'letter'} id={id} me={c.me} who={id ? c.held.get(id) : undefined} chosen={chosen === id} first={(regular(person.picture)?.id ?? null) === id} onFocus={() => setOn(id)} onPress={() => choose(id)} />)}</Line>)}
        </View>
      </View>
    </Room>
  );
}

function One({ id, me, who, chosen, first, onFocus, onPress }: { id: string | null; me: ReturnType<typeof usePerson>; who?: string; chosen: boolean; first: boolean; onFocus: () => void; onPress: () => void }) {
  const calm = useCalm(), r = regular(id), [on, setOn] = useState(false), moves = !calm && { transitionProperty: ['transform', 'opacity'] as ('transform' | 'opacity')[], transitionDuration: 320, transitionTimingFunction: SNAP };
  return (
    <Spot look="own" round={pt(EACH / 2)} role="radio" first={first} label={r ? saysOf(r, who) : 'Only the letter'} state={{ checked: chosen }} hint={who ? undefined : 'Chooses it'} onPress={onPress} onFocus={() => { setOn(true); onFocus(); }} onBlur={() => setOn(false)} style={{ width: pt(EACH), height: pt(EACH) }}
      above={() => <Animated.View pointerEvents="none" style={[{ position: 'absolute', right: pt(-3), top: pt(-3), width: pt(30), height: pt(30), borderRadius: pt(15), alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', boxShadow: `0 0 0 ${pt(3)}px #0b0c0e`, opacity: chosen ? 1 : 0, transform: [{ scale: chosen ? 1 : 0.4 }] }, moves]}><Sign name="check" size={17} bold={3} color="#111316" /></Animated.View>}>
      <Lift on={on} grow={GROW} round={pt(EACH / 2)} ring={RIM} ms={320} style={{ width: pt(EACH), height: pt(EACH) }}>
        <Animated.View needsOffscreenAlphaCompositing style={[{ opacity: who ? (on ? 0.5 : 0.28) : 1 }, moves]}>{r ? <Picture of={r} size={pt(EACH)} grows={GROW} pale={!!who} /> : <Letter of={me} size={pt(EACH)} />}</Animated.View>
      </Lift>
    </Spot>
  );
}
