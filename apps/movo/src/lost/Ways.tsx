import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useWay } from '../api/reach';
import { useSession } from '../api/session';
import { useMe } from '../api/client';
import { ask } from '../kit/talk';
import { Button } from '../kit/Button';
import { Field } from '../kit/Field';
import { Group, Row } from '../kit/rows';
import { Note } from '../kit/pieces';
import { Sheet } from '../kit/Sheet';
import { coming } from '../kit/soft';
import { Icon, T, useColours } from '../look';
import { leaves } from '../phone/find/left';
import { NOUN, useNow } from './about';
import { SAYS, useAnswers, type Tell } from './answers';
import { useCheck, type Checked } from './check';
import { reading, type View as Page } from './flow';
import { goToHome, lookNow, sheetGone, shutWays } from './go';
import { useTry } from './try';
import { useWasHere } from './was';
import { whenSays } from './when';
import { homeOf, nameOf, place, reasonOf } from './words';

/** The sheet over the page that speaks, and over the note while somebody uses movo: other ways, another address, another movo. Nothing in it signs anybody out by accident. */
export function Ways({ view: first, alone, close = shutWays }: { view: Page; alone?: boolean; close?: () => void }) {
  const [view, go] = useState<Page>(first), { name, now } = useSession(), { lost } = useWay(), home = homeOf(name), /* It was away when this was opened, and answers now */ was = useRef(!!lost), back = was.current && !lost && !!now;
  if (lost) was.current = true;
  useEffect(reading, []);
  // Nothing is taken away from somebody who reads
  const note = back && <View style={{ marginBottom: 18 }}><Note tone="ready" title={`${home} answers again`} actions={<Button main onPress={close}>{`Open ${home}`}</Button>}>Everything is as you left it.</Note></View>;
  if (view === 'address' || view === 'new') return <Address key={view} own={view === 'address'} home={home} back={alone || first === view ? undefined : () => go('ways')} close={close}>{note}</Address>;
  return <Sheet title={view === 'lost' ? 'No connection' : 'Other ways'} cancel="Close" onCancel={close}>{note}{view === 'lost' ? <Lost onWays={() => go('ways')} close={close} /> : <List home={home} go={go} close={close} />}</Sheet>;
}

/** From the note while somebody uses movo. */
function Lost({ onWays, close }: { onWays: () => void; close: () => void }) {
  const x = useNow(), last = useRef(x), again = useTry((yes) => { if (yes) close(); });
  if (x) last.current = x;
  return (
    <>
      {last.current && <T style={{ marginHorizontal: 4, marginBottom: 10 }}>{reasonOf(last.current)}</T>}
      <T style={{ marginHorizontal: 4, marginBottom: 16 }}>What is on the screen stays. Changes have to wait.</T>
      <View style={{ gap: 10 }}>
        <Button main big wide busy={again.busy} onPress={again.go}>{again.busy ? 'Trying' : 'Try now'}</Button>
        <Button big wide onPress={onWays}>Other ways</Button>
      </View>
    </>
  );
}

function Says({ is }: { is: Tell }) {
  const c = useColours(), ink = is === 'yes' ? c.ready : c.label2;
  return <Animated.View key={is} entering={coming(200)} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>{is !== 'asks' && <Icon name={is === 'yes' ? 'check' : 'wifioff'} size={16} color={ink} bold={2.4} grows />}<T kind="smallStrong" style={{ color: ink }}>{SAYS[is]}</T></Animated.View>;
}

export async function askToLeave(home: string) {
  return ask({ title: `Sign out on this ${NOUN}?`, text: `To come back you need your name and password, and ${home} has to answer. Nothing there is deleted.`, ok: 'Sign out', cancel: 'Stay', danger: true });
}

/** In a sheet the headings are small: whoever opens it looks for a row and not for a chapter. */
function Part({ head, children }: { head?: string; children: ReactNode }) {
  return <View style={{ marginBottom: head ? -6 : -20 }}>{head && <T kind="smallStrong" tone="label2" accessibilityRole="header" style={{ marginHorizontal: 6, marginBottom: 8 }}>{head}</T>}<Group>{children}</Group></View>;
}
function List({ home, go, close }: { home: string; go: (v: Page) => void; close: () => void }) {
  const { homes, now } = useSession(), is = useAnswers(homes), at = useWasHere(), inside = !!useMe(false).data?.person;
  return (
    <>
      {!!now && <Part head={home}>
        {!inside && at !== null && <Row icon="library" title="Look at what was here" sub={`The library as it was ${whenSays(at)}`} onPress={() => void lookNow()} />}
        <Row icon="globe" title="Another address" sub="Like the one from outside. You stay signed in." onPress={() => go('address')} />
      </Part>}
      <Part head="Another movo">
        {homes.map((h) => <Row key={h.base} icon="home" title={nameOf(h)} sub={place(h.base)} trail={<Says is={is(h.base)} />} label={`${nameOf(h)}, ${place(h.base)}, ${SAYS[is(h.base)]}`} chevron={false} onPress={() => void goToHome(h.base, nameOf(h))} />)}
        <Row icon="plus" title="Enter an address" onPress={() => go('new')} />
      </Part>
      {!!now && <Part><Row icon="signout" title={`Sign out on this ${NOUN}`} chevron={false} onPress={() => void askToLeave(home).then((yes) => { if (!yes) return; close(); void sheetGone().then(leaves); })} /></Part>}
    </>
  );
}

/** Another address for the same home, or another movo. The sign-in is only sent to an address that has proven to be the same movo. */
function Address({ own, home, back, close, children }: { own: boolean; home: string; back?: () => void; close: () => void; children?: ReactNode }) {
  const c = useCheck(own, home, close), done = !!c.end;
  return (
    <Sheet title={own ? 'Another address' : 'Another movo'} cancel={back ? 'Back' : 'Close'} onCancel={back ?? close}>
      {children}
      {!c.steps ? <>
        <T style={{ marginHorizontal: 4, marginBottom: 16 }}>{own ? `Where else can this ${NOUN} find ${home}? You stay signed in.` : 'On a computer where that movo is open, look at the address bar.'}</T>
        <Field first label="Address" value={c.text} onChange={c.type} hint="home.example" help={own ? `movo first checks that it's really ${home}. Until then your sign-in stays here.` : undefined} error={c.error} auto="address" go="go" onGo={c.go} />
        <Button main big wide disabled={!c.text.trim()} onPress={c.go}>{own ? 'Check and connect' : 'Continue'}</Button>
      </> : <>
        <View accessibilityLiveRegion="polite" style={{ gap: 4, marginBottom: 16 }}>{c.steps.map((s) => <Step key={s.title} of={s} />)}</View>
        {c.end === 'other' ? <View style={{ gap: 10 }}><Button main big wide onPress={c.again}>Type another address</Button><Button big wide onPress={c.enter}>Sign in there instead</Button></View>
          : c.end === 'enter' ? <Button main big wide onPress={c.enter}>Sign in there</Button>
          : <Button big wide busy onPress={() => {}}>{done ? 'Opening' : 'Checking'}</Button>}
      </>}
    </Sheet>
  );
}
function Step({ of: s }: { of: Checked }) {
  const c = useColours();
  return (
    <View accessible accessibilityLabel={`${s.title}${s.sub ? `. ${s.sub}` : ''}. ${s.is === 'yes' ? 'Done' : s.is === 'no' ? 'No' : s.is === 'now' ? 'Checking' : 'Not yet'}`} style={{ flexDirection: 'row', gap: 12, paddingVertical: 8, paddingHorizontal: 4 }}>
      {s.is === 'yes' || s.is === 'no' ? <Icon name={s.is === 'yes' ? 'checkcircle' : 'warn'} size={24} tone={s.is === 'yes' ? 'ready' : 'need'} /> : <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: s.is === 'now' ? c.label2 : c.fill2 }} />}
      <View style={{ flex: 1 }}><T tone={s.is ? 'label' : 'label2'} style={{ fontWeight: '600' }}>{s.title}</T>{!!s.sub && <T kind="small" tone="label2">{s.sub}</T>}</View>
    </View>
  );
}
