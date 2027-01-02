import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Linking, Platform, View } from 'react-native';
import { short } from '@/api/address';
import { homesAnswer, isOne, type Found } from '@/api/found';
import { lookAround } from '@/api/look-around';
import { goTo } from '@/api/move';
import { session } from '@/api/session';
import { Button, Group, Row } from '@/kit';
import { CORNER, haptic, Icon, useCalm, useColours, useLarge, type IconName } from '@/look';
import { NOUN } from '@/lost/about';
import { useBesideCovers } from '../../door/Covers';
import { homeName } from '../../door/home';
import { Door, useDoor } from '../../door/parts';

/** An iPhone asks about the network once, the first time an app looks around in it. movo says before what it is for, and only once too. */
let told = Platform.OS !== 'ios';
/** After the first answer, so long for others near by. Then the words and the rows stay where they are, whoever else lives on this Wi-Fi. */
const OTHERS = 700;

export default function Find() {
  const { to, scan } = useDoor(), large = useLarge(), half = large ? undefined : { flex: 1 }, [state, setState] = useState<'ask' | 'look' | 'done' | 'no-wifi' | 'kept-off'>(told || session().base ? 'look' : 'ask'), [found, setFound] = useState<Found[]>([]);
  useEffect(() => {
    if (state !== 'look') return;
    const stop = new AbortController(), heard: Found[] = [];
    let t: ReturnType<typeof setTimeout> | undefined, shown = false;
    const show = () => { clearTimeout(t); if (!shown && heard.some((f) => f.ready)) { shown = true; haptic.done(); } setFound([...heard]); };
    setFound([]);
    void lookAround((f) => { if (heard.some((h) => isOne(h, f))) return; heard.push(f); if (shown) show(); else t ??= setTimeout(show, OTHERS); }, stop.signal).then((how) => { if (stop.signal.aborted) return; show(); setState(how); });
    return () => { stop.abort(); clearTimeout(t); };
  }, [state === 'look']);
  // Whoever comes back from the settings may have turned it on, so movo looks again by itself
  useEffect(() => {
    if (state !== 'kept-off') return;
    const s = AppState.addEventListener('change', (to) => { if (to === 'active') setState('look'); });
    return () => s.remove();
  }, [state]);
  if (state === 'ask') return <Door sign="wifi" title="movo is on the Wi-Fi at home" text={`To find it, movo looks around on the Wi-Fi this ${NOUN} is on. The ${NOUN} asks you about that first. movo talks to the one computer it runs on, and to nothing else.`} foot={<Button main big wide onPress={() => { told = true; setState('look'); }}>Continue</Button>} />;
  // Nobody can sign in where nobody has an account yet
  const homes = found.filter((f) => f.ready), empty = found.find((f) => !f.ready), here = homes.length > 0, two = homes.length > 1, none = !here && state !== 'look';
  if (none && state === 'kept-off') return <Door sign="wifi" title={`The ${NOUN} keeps movo off your network`} text={`Turn on Local Network for movo in the ${NOUN}'s settings, then come back here.`} foot={<Button main big wide onPress={() => void Linking.openSettings()}>Open Settings</Button>} />;
  return (
    <Door rows above={<Radar on={state === 'look' && !here} icon={here ? 'check' : none ? 'wifioff' : 'wifi'} />} title={two ? homesAnswer(homes.length) : here ? 'Found it' : none ? 'Nothing here yet' : 'Looking for movo'}
      text={two ? 'Each home has its own library, requests and account. You can add the other one later.' : here ? 'Pick it to sign in.' : none && empty ? `movo is at ${short(empty.base)}, but nobody has set it up yet. Do that first, in a browser at this address.` : state === 'no-wifi' ? `This ${NOUN} isn't on a Wi-Fi. movo mostly answers only at home.` : none ? 'No movo answers on this Wi-Fi. Some routers keep devices apart, so try one of the other two ways.' : `On the Wi-Fi this ${NOUN} is on. It takes a moment.`}
      foot={none ? <Button main big wide onPress={() => setState('look')}>Look again</Button> : undefined}
      more={<View style={{ flexDirection: large ? 'column' : 'row', gap: 10 }}><Button big icon="qr" style={half} onPress={() => void scan()}>Scan a code</Button><Button big icon="edit" style={half} onPress={() => to('type')}>Type it</Button></View>}>
      {/* A name only when whoever runs movo gave it one. Whose home it is, nobody hears before they are in */}
      {here && <Rise><Group>{homes.map((f) => <Row key={f.base} icon={two ? 'home' : 'server'} title={homeName(f.name, null, two ? 'movo at home' : 'movo')} sub={`At ${short(f.base)}`} onPress={() => { void goTo(f.base).then(() => to('sign-in')); }} />)}</Group></Rise>}
    </Door>
  );
}

/** What was found comes up from below. It only fades with less movement. */
function Rise({ children }: { children: React.ReactNode }) {
  const at = useRef(new Animated.Value(0)).current, calm = useCalm();
  useEffect(() => { Animated.timing(at, { toValue: 1, duration: 360, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }).start(); }, []);
  return <Animated.View style={{ opacity: at, transform: calm ? [] : [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) }, { scale: at.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>{children}</Animated.View>;
}

const SIDE = 190, STILL = [1, 0.74, 0.48];
/** Rings that go out while it looks. They stand still with less movement, and turn green around what was found. */
function Radar({ on, icon }: { on: boolean; icon: IconName }) {
  const c = useColours(), calm = useCalm(), beside = useBesideCovers(), at = useRef(new Animated.Value(0)).current, land = useRef(new Animated.Value(1)).current, move = on && !calm, hit = icon === 'check';
  useEffect(() => {
    if (!move) return;
    const go = Animated.loop(Animated.timing(at, { toValue: 1, duration: 1500, easing: Easing.linear, useNativeDriver: true }));
    go.start();
    return () => { go.stop(); at.setValue(0); };
  }, [move]);
  useEffect(() => { if (!hit || calm) return; land.setValue(0.6); Animated.spring(land, { toValue: 1, speed: 16, bounciness: 9, useNativeDriver: true }).start(); }, [hit]);
  return (
    <View accessible={false} style={{ width: SIDE, height: SIDE, alignItems: 'center', justifyContent: 'center', ...(beside ? { marginBottom: 22 } : { alignSelf: 'center', marginTop: 4, marginBottom: 26 }) }}>
      {STILL.map((size, i) => {
        // Each ring starts a third of the round later
        const part = Animated.modulo(Animated.add(at, i / 3), 1);
        // A ring that stood in for a moving one kept its last size, so it is another one
        return <Animated.View key={`${i}${move}`} style={{ position: 'absolute', width: SIDE, height: SIDE, borderRadius: SIDE / 2, borderWidth: 2, borderColor: hit ? c.ready : c.label3, opacity: move ? part.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }) : 0.5, transform: [{ scale: move ? part.interpolate({ inputRange: [0, 1], outputRange: [0.36, 1] }) : size }] }} />;
      })}
      <Animated.View style={{ width: 72, height: 72, borderRadius: CORNER.sign(72, 22), alignItems: 'center', justifyContent: 'center', backgroundColor: hit ? c.ready : c.card, transform: [{ scale: land }], shadowColor: '#0e0f12', shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}><Icon name={icon} size={34} color={hit ? c.card : icon === 'wifioff' ? c.need : c.label} /></Animated.View>
    </View>
  );
}
