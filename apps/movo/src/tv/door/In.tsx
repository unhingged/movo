import { useCallback, useEffect, useRef, useState } from 'react';
import { TVFocusGuideView, useTVEventHandler, View } from 'react-native';
import { useEnded } from '@/api/ended';
import { comeBack } from '@/api/move';
import { goTo, useSession } from '@/api/session';
import type { PersonView } from '@/api/types';
import { useBack } from '../back';
import { last } from '../stage/focus';
import { Overs } from '../stage/Frame';
import { frame, useFrame } from '../stage/keep';
import { C } from '../stage/pt';
import { fly, useHold } from './greet';
import { FACE, Hello } from './Hello';
import { useHomes } from './homes';
import { Step } from './parts';
import { Address } from './Address';
import { Code } from './Code';
import { Find } from './Find';
import { First } from './First';
import { Invite } from './Invite';
import { Password } from './Password';
import { Two } from './Two';
import type { StepName, Way } from './way';
import { Wall } from './Wall';

const STEPS = { first: First, find: Find, homes: Two, code: Code, name: Password, type: Address, invite: Invite }, HELLO = 1900;

/** The door of the TV: one room with covers behind it, and one step after the other in it. Back goes the same way home. */
export function In({ begin = 'first' }: { begin?: StepName }) {
  const homes = useHomes(), { base, from } = useSession(), over_ = useEnded(), [way, setWay] = useState<{ step: StepName; n: number }[]>([{ step: begin, n: 0 }]), [who, setWho] = useState<PersonView | null>(null), n = useRef(0), open = useHold(), over = useFrame((f) => f.over.length > 0), { step, n: key } = way.at(-1)!, Now = STEPS[step];
  useTVEventHandler((e) => { if (e.eventType !== 'focus' && e.eventType !== 'blur') last.pressed = Date.now(); });
  // At the first step of another home, Back leads to the one somebody came from. It has kept everybody who is signed in there
  useBack(over || !!who || way.length > 1 || !!from, () => { if (over) frame.shut(); else if (who) return; else if (way.length > 1) setWay((w) => w.slice(0, -1)); else void comeBack(); });
  const go = useCallback<Way['go']>((to, o) => setWay((w) => [...(o?.replace ? w.slice(0, -1) : w), { step: to, n: ++n.current }]), []);
  const pick = useCallback<Way['pick']>((h, o) => void goTo(h.base).then(() => go('code', o)), []);
  // Everything else opens after the greeting, and the face goes along
  useEffect(() => { if (!who) return; const t = setTimeout(() => { fly({ id: who.id, name: who.name, picture: who.picture, ...FACE }); open(); }, HELLO); return () => clearTimeout(t); }, [who]);
  return (
    <View style={{ flex: 1, backgroundColor: C.ground, overflow: 'hidden' }}>
      {!(over_ && step === 'first') && <Wall step={step === 'first' ? 'first' : 'other'} yes={!!who} />}
      <TVFocusGuideView style={{ flex: 1 }} importantForAccessibility={over ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={over}>
        {who ? <Hello of={who} home={homes.found.find((h) => h.base === base)?.name ?? 'movo at home'} /> : <Step key={key}><Now way={{ go, pick, homes, name: homes.found.find((h) => h.base === base)?.name ?? 'movo at home', yes: setWho }} /></Step>}
      </TVFocusGuideView>
      <Overs />
    </View>
  );
}
