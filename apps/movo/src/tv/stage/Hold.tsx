import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ApiProblem, problem, runs, usePerson, useReach } from '@/api/client';
import { useSoon } from '@/kit/Load';
import { useNow } from '@/lost/about';
import { dated } from '@/lost/flow';
import { openWays } from '@/lost/open';
import { useTry } from '@/lost/try';
import { noteOf, reasonOf } from '@/lost/words';
import { B } from './B';
import { Told } from './Nothing';
import { pt } from './pt';
import type { SignName } from './Sign';
import { Sign } from './Sign';
import { useCard } from './Glow';
import { Title, W } from './W';

/** Something is on its way, and nobody can know what it will look like. It shows only when that takes a moment. A page whose shape is known has quiet places instead (Quiet.tsx). */
export function Hold() {
  const [on, show] = useState(false);
  useEffect(() => { const t = setTimeout(() => show(true), 500); return () => clearTimeout(t); }, []);
  return <View accessible accessibilityLabel="One moment" style={{ height: pt(400), alignItems: 'center', justifyContent: 'center' }}>{on && <ActivityIndicator size="large" color="#b6bac3" />}</View>;
}
/** Nothing to show, and why. */
export function Bare({ icon, title, children, action }: { icon: SignName; title: string; children: string; action?: ReactNode }) {
  const card = useCard();
  return (
    <View style={{ minHeight: pt(360), alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: pt(64), height: pt(64), borderRadius: pt(20), alignItems: 'center', justifyContent: 'center', backgroundColor: card, marginBottom: pt(18) }}><Sign name={icon} size={30} /></View>
      <Title size={19} high={23} accessibilityRole="header" style={{ textAlign: 'center' }}>{title}</Title>
      <W size={14.5} high={19} weight="500" tone="label2" center style={{ maxWidth: pt(440), marginTop: pt(8), marginBottom: pt(22) }}>{children}</W>
      {action}
    </View>
  );
}
/** It didn't come. Says why, and what helps, in the words of the phone (kit/Load.tsx, lost/words.ts). */
export function Broken({ error, again }: { error: unknown; again: () => unknown }) {
  const me = usePerson(), code = error instanceof ApiProblem ? error.code : '', gone = useReach() === 'gone', now = useNow(), last = useRef(gone ? now : null), asks = useTry((yes) => { if (yes) again(); }), [tried, setTried] = useState<'busy' | 'again' | null>(null), soon = useSoon(code === 'offline' && !gone);
  if (gone && now) last.current = now;
  // Then the small note over the pages needn't say it too
  const says = code === 'offline' && gone;
  useFocusEffect(useCallback(() => (says ? dated() : undefined), [says]));
  if (code === 'no-key' || code === 'key-refused') return <Bare icon="film" title={code === 'no-key' ? 'No key for the movie database' : "The movie database doesn't accept the key"}>{`movo gets titles, posters and episodes from there. ${runs(me) ? `${code === 'no-key' ? 'The key is free. ' : ''}Put it in with a browser, in Settings.` : 'The person who runs movo can add a key.'}`}</Bare>;
  // movo is away. The words also stay for the moment in which it is back and the page is still on its way, so the button keeps the focus
  const x = code === 'offline' && (gone || soon) ? last.current : null;
  if (x) return <Told title={noteOf(x)} action={<><B main first busy={asks.busy} onPress={asks.go}>{asks.busy ? 'Trying' : 'Try now'}</B><B onPress={() => openWays('ways')}>Other ways</B></>}>{reasonOf(x)}</Told>;
  // Most breaks are over before anybody has to hear about them
  if (soon) return <Hold />;
  const broke = !(error instanceof ApiProblem) || code === 'unknown' || code === 'broke' || code === 'offline', go = () => { setTried('busy'); void Promise.resolve(again()).finally(() => setTried('again')); };
  return <Told title="This didn't load" action={<B main first busy={tried === 'busy'} onPress={go}>{tried === 'busy' ? 'Trying' : 'Try again'}</B>}>{!broke ? problem(error) ?? error.message : tried ? "movo answered, but not with this page. It still doesn't. Try again in a minute." : 'movo answered, but not with this page. Nothing you did is lost.'}</Told>;
}
