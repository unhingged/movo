import { useEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useMe } from '../api/client';
import { signOut } from '../api/door';
import { useWay } from '../api/reach';
import { useSession } from '../api/session';
import { coming } from '../kit/soft';
import { forget } from '../tv/opened';
import { B } from '../tv/stage/B';
import { Group, Row } from '../tv/stage/lists';
import { Note } from '../tv/stage/Note';
import { C, INSET, pt } from '../tv/stage/pt';
import { openSheet, question, Sheet } from '../tv/stage/Sheet';
import { Sign } from '../tv/stage/Sign';
import { Spot } from '../tv/stage/Spot';
import { useKeyboard } from '../tv/stage/Typing';
import { useInk, W } from '../tv/stage/W';
import { useAnswers, SAYS, type Tell } from './answers';
import { useCheck, type Checked } from './check';
import { reading } from './flow';
import { goToHome, shutWays } from './go';
import { homeOf, nameOf, place } from './words';

/** movo was away when this was opened, and answers now. Nothing is taken away from somebody who reads. */
function Back({ home }: { home: string }) {
  const { now } = useSession(), inside = !!useMe(false).data?.person, { lost } = useWay(), was = useRef(!!lost);
  if (lost) was.current = true;
  if (!was.current || lost || !now || !inside) return null;
  return <View style={{ marginBottom: pt(16) }}><Note tone="ready" title={`${home} answers again`}>Everything is as you left it.</Note><View style={{ alignItems: 'flex-start' }}><B main first onPress={shutWays}>{`Open ${home}`}</B></View></View>;
}
function Says({ is }: { is: Tell }) {
  const c = useInk(), ink = is === 'yes' ? c.ready : c.label2;
  return <Animated.View key={is} entering={coming(200)} style={{ flexDirection: 'row', alignItems: 'center', gap: pt(6) }}>{is !== 'asks' && <Sign name={is === 'yes' ? 'check' : 'wifioff'} size={16} color={ink} bold={2.4} />}<W size={15} high={20} weight="600" style={{ color: ink }}>{SAYS[is]}</W></Animated.View>;
}

/** As in the drawing: the headings are small, and Back closes the list, so it has no button for that and all of it is seen at once. */
function Part({ head, children }: { head?: string; children: ReactNode }) {
  return <View style={{ marginBottom: pt(4) }}>{head && <W size={15} high={20} weight="600" tone="label2" accessibilityRole="header" style={{ marginHorizontal: pt(6), marginBottom: pt(8) }}>{head}</W>}<Group>{children}</Group></View>;
}
/** Other ways, on a TV. */
export function Ways(_: { view?: unknown; alone?: boolean; close?: () => void }) {
  const { homes, now, name } = useSession(), is = useAnswers(homes), home = homeOf(name), /* With several homes it still fits without moving */ high = homes.length > 1 ? 50 : 54;
  useEffect(reading, []);
  const leave = async () => { if (await question({ title: 'Sign out on this TV?', text: `To come back you need your phone or your password, and ${home} has to answer. Nothing there is deleted.`, ok: 'Sign out', cancel: 'Stay', danger: true })) { shutWays(); setTimeout(() => { if (now) forget(now); void signOut(); }, 60); } };
  return (
    <Sheet title="Other ways" close={null} width={560}>
      <Back home={home} />
      {!!now && <Part head={home}><Row first icon="globe" title="Another address" sub="You stay signed in" high={high} onPress={() => void openSheet(() => <Address own />)} /></Part>}
      <Part head="Another movo">
        {homes.map((h, i) => <Row key={h.base} first={!now && !i} icon="home" title={nameOf(h)} sub={place(h.base)} high={high} trail={<Says is={is(h.base)} />} label={`${nameOf(h)}, ${place(h.base)}, ${SAYS[is(h.base)]}`} chevron={false} onPress={() => void goToHome(h.base, nameOf(h))} />)}
        <Row first={!now && !homes.length} icon="plus" title="Enter an address" high={high} onPress={() => void openSheet(() => <Address own={false} />)} />
      </Part>
      {!!now && <Part><Row icon="signout" title="Sign out on this TV" high={high} chevron={false} onPress={() => void leave()} /></Part>}
      <View style={{ height: pt(8) }} />
    </Sheet>
  );
}

/** Another address for the same home, or another movo. The words are typed with the TV's own keyboard, which also takes the voice and the phone. */
export function Address({ own }: { own: boolean }) {
  const { name } = useSession(), home = homeOf(name), c = useCheck(own, home, shutWays), k = useKeyboard({ text: c.text, onText: c.type, label: 'Address', above: 'home.example', keyboardType: 'url', autoCapitalize: 'none', returnKeyType: 'done', onDone: c.go });
  useEffect(reading, []);
  return (
    <Sheet title={own ? 'Another address' : 'Another movo'} close={null} width={560}>
      <Back home={home} />
      {!c.steps ? <>
        <W size={17} high={23} style={{ marginBottom: pt(16) }}>{own ? `Where else can this TV find ${home}? You stay signed in.` : 'On a computer where that movo is open, look at the address bar.'}</W>
        <Spot ref={k.frame} look="field" first round={pt(14)} label={c.text ? `Address, ${c.text}` : 'Address'} hint="Opens the keyboard" onPress={k.open} edge={INSET} ground={C.fill} inner={{ minHeight: pt(52), justifyContent: 'center', paddingHorizontal: pt(18) }}><Typed text={c.text} /></Spot>
        {k.field}
        {!!c.error && <View style={{ marginTop: pt(12), flexDirection: 'row', alignItems: 'flex-start', gap: pt(8) }}><Sign name="warn" size={18} tone="fail" /><W size={15} high={20} tone="fail" accessibilityLiveRegion="assertive" style={{ flex: 1 }}>{c.error}</W></View>}
        <View style={WIDE}><B main disabled={!c.text.trim()} onPress={c.go}>{own ? 'Check and connect' : 'Continue'}</B></View>
      </> : <>
        <View accessibilityLiveRegion="polite" style={{ gap: pt(4) }}>{c.steps.map((s) => <Step key={s.title} of={s} />)}</View>
        {c.end === 'other' ? <View style={WIDE}><B main first onPress={c.again}>Type another address</B><B onPress={c.enter}>Sign in there instead</B></View>
          : c.end === 'enter' ? <View style={WIDE}><B main first onPress={c.enter}>Sign in there</B></View>
          : <View style={WIDE}><B first busy onPress={() => {}}>{c.end ? 'Opening' : 'Checking'}</B></View>}
      </>}
    </Sheet>
  );
}
/** As wide as the sheet and one below the other. Back on the remote closes it, so no button says so. */
const WIDE = { gap: pt(14), marginTop: pt(16), marginBottom: pt(16) };
function Typed({ text }: { text: string }) { return <W size={18} high={24} weight={text ? '600' : '400'} tone={text ? 'label' : 'label3'} numberOfLines={1}>{text || 'home.example'}</W>; }
function Step({ of: s }: { of: Checked }) {
  return (
    <View accessible accessibilityLabel={`${s.title}${s.sub ? `. ${s.sub}` : ''}. ${s.is === 'yes' ? 'Done' : s.is === 'no' ? 'No' : s.is === 'now' ? 'Checking' : 'Not yet'}`} style={{ flexDirection: 'row', gap: pt(12), paddingVertical: pt(7), paddingHorizontal: pt(4) }}>
      {s.is === 'yes' || s.is === 'no' ? <Sign name={s.is === 'yes' ? 'checkcircle' : 'warn'} size={24} tone={s.is === 'yes' ? 'ready' : 'need'} /> : <View style={{ width: pt(24), height: pt(24), borderRadius: pt(12), borderWidth: pt(2), borderColor: s.is === 'now' ? C.label2 : C.fill2 }} />}
      <View style={{ flex: 1 }}><W size={17} high={23} weight="600" tone={s.is ? 'label' : 'label2'}>{s.title}</W>{!!s.sub && <W size={15} high={20} tone="label2">{s.sub}</W>}</View>
    </View>
  );
}
