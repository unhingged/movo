import * as Network from 'expo-network';
import { useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TitleView } from '@/api/types';
import { Button, Press } from '@/kit';
import { padBar } from '@/kit/bar';
import { Blend } from '@/kit/Blend';
import { DROID } from '@/kit/Droid';
import { coming, leaving, SOFTLY } from '@/kit/soft';
import { Scrolled } from '@/kit/Stretch';
import { Icon, RIM_PAD, Side, T, useCalm, useEdge, useLarge, usePane, veil, type IconName } from '@/look';
import { turnsOf, type Video } from '../extras';
import { out } from '../out';
import { useDeep, useFlat, type Pictured } from '../room';
import type { Stops } from './Film';
import { outside } from './outside';
import { after, DONE, filling, large as fits, lying, upright, type Said, type Turn } from './says';
import { goTo, useTube, type Tube } from './useTube';

/* The trailer on the page of a title, after prototype/demo/title.js: it stands where the wide picture was, and nothing of movo's lies over it. What movo says stands below it, on a phone that lies down beside it. */

const SAYS = {
  gone: { icon: 'film', head: "YouTube doesn't play this one here", text: 'It may have been taken down, or not be allowed in this country.' },
  off: { icon: 'wifioff', head: 'No way to YouTube right now', text: 'The trailer is on the internet. What is in your library still plays.' },
} as const satisfies Record<string, { icon: IconName; head: string; text: string }>;
/** How much the words and buttons need: under the picture, and beside it on a phone that lies down. */
const UNDER = 80, BESIDE = 236;
/** With very large text the picture begins right below the bar, and what is said about it grows only so far. So nothing of movo's gets onto the picture, and Close stays on the screen. */
const MOST = 1.7;
/** The picture comes softly first. Making a web view would hold that up for a moment. */
const STARTS = 320;
/** Only now, never when movo starts: see HAS in useTube.ts. */
const player = () => (require('./Film') as typeof import('./Film')).Film;

/** Goes into the top of the page, after its words. high: how high the top is that somebody sees. */
export function TubeHere({ of: t, high }: { of: TitleView; high: number }) {
  const tube = useTube(), all = tube?.on ? turnsOf(t, tube.key) : [];
  return tube && all.length ? <Open key={tube.n} tube={tube} of={all} name={t.name} high={high} /> : null;
}
/** "Trailer", and an extra by its own name. */
const called = (v: Video) => (!v.kind || v.kind === 'trailer' || v.kind === 'teaser' ? 'Trailer' : v.name);

function Open({ tube, of: all, name, high }: { tube: Tube; of: Video[]; name: string; high: number }) {
  const calm = useCalm(), lies = useFlat(), wide = useLarge(), pad = useContext(Side) > 0, edge = useEdge(), pane = usePane(), window = useWindowDimensions(), { top } = useSafeAreaInsets(), at = useContext(Scrolled);
  const [t, setTurn] = useState<Turn>({ at: 0, is: 'load' }), /* How often somebody tried */ [round, setRound] = useState(0), [ready, setReady] = useState(false), film = useRef<Stops>(null), shut = useRef<ComponentRef<typeof View>>(null), now = useRef(t), { close, fill, full } = tube, on = t.is === 'play', note = t.is === 'gone' || t.is === 'off' ? SAYS[t.is] : null;
  const said = useCallback((what: Said) => { const next = after(now.current, what, all.length); if (next) { now.current = next; setTurn(next); } else close(); }, [all.length, close]), again = () => { now.current = { at: 0, is: 'load' }; setTurn(now.current); setRound((n) => n + 1); };
  // It begins once all of it can be seen: the page may still be on its way to its top
  useEffect(() => { const far = (at?.value ?? 0) > 4, n = setTimeout(() => setReady(true), calm ? 0 : far ? STARTS + 120 : STARTS); return () => clearTimeout(n); }, []);
  useEffect(() => { let live = true; void Network.getNetworkStateAsync().then((n) => { if (live && now.current.is === 'load' && (n.isConnected === false || n.type === Network.NetworkStateType.NONE)) said('silent'); }, () => {}); return () => { live = false; }; }, [said, round]);
  useEffect(() => { if (note) AccessibilityInfo.announceForAccessibility(`${note.head}. ${note.text}`); }, [note]);
  useEffect(() => { if (full && !on) fill(false); }, [full, on, fill]);

  const Film = ready ? player() : null, what = called(all[t.at]!);

  /**
   * Turning takes the device less time than it takes us to hear of the new size, so nothing here may wait for that. In full screen the picture has the size of a phone that lies down from the start, and hangs on the middle of the window.
   * On the way back it goes to where it stood before, with black behind it until the page stands upright again.
   */
  const long = Math.max(window.width, window.height), across = window.width > window.height, stood = useRef<ViewStyle | null>(null), [back, setBack] = useState(false), was = useRef(full), turns = !full && (back || (was.current && !!stood.current)) && across, flat = lies && !turns, over = full || turns;
  useEffect(() => { const left = was.current && !full; was.current = full; if (!left || !stood.current || !across) return; setBack(true); const n = setTimeout(() => setBack(false), 1200); return () => clearTimeout(n); }, [full]);
  useEffect(() => { if (!across) setBack(false); }, [across]);
  useEffect(() => (turns ? undefined : goTo(shut)), [full, turns]);
  /** Android gives the picture its new size first and turns the phone afterwards. Until then it would hang there cut off, so only the black is seen. We hear late that it has turned, and beside another app nothing turns at all, so it isn't waited for long. */
  const [late, setLate] = useState(false), askew = DROID && !late && (full ? !across : turns);
  useEffect(() => { setLate(false); if (full === across) return; const n = setTimeout(() => setLate(true), full ? 1200 : 800); return () => clearTimeout(n); }, [full, across]);

  // The numbers of the drawing. The words and buttons have their place from the start, so the picture stands still when they come
  const /* Android puts the arrow back lower than the iPhone, and nothing may lie on the picture. So it stands beside it, like the words of the page */ arrow = DROID ? 48 : 0;
  const place: ViewStyle = over ? { left: 0, top: 0, width: across ? long : '100%', height: long, zIndex: 9 } : pad ? { left: RIM_PAD, right: RIM_PAD, top: padBar(top) - 8, height: high - padBar(top) + 8 - 72 } : flat ? { left: edge + arrow, right: edge, top: 56, height: high - 56 - 78, flexDirection: 'row', alignItems: 'center', gap: 20 } : { left: 10, right: 10, top: 104, height: high - 200 };
  const whole = filling(long, Math.min(window.width, window.height)), size = full ? whole : turns ? (stood.current as { width: number; height: number }) : pad ? fits(pane.width - 2 * RIM_PAD, place.height as number, UNDER) : flat ? lying(pane.width - 2 * edge - arrow, place.height as number, BESIDE) : upright(pane.width - 20), stands = !over && !flat;
  return (
    <Animated.View entering={calm ? coming() : OPENS} exiting={leaving()} accessibilityLabel={what === 'Trailer' ? `Trailer of ${name}` : what} onAccessibilityEscape={full ? () => fill(false) : close} style={[{ position: 'absolute', zIndex: 2 }, stands && { justifyContent: wide && !pad ? 'flex-start' : 'center', alignItems: 'center', gap: 12, paddingTop: wide && !pad ? 8 : 0 }, !stands && !over && { justifyContent: 'center' }, place]}>
      {over && <Animated.View entering={coming(120)} exiting={leaving(240)} style={[StyleSheet.absoluteFill, /* The lines of the system go a moment later, and the screen gets larger then */ { right: -160, bottom: -160, backgroundColor: '#000' }]} />}
      {/* The same views in every shape, or the player would begin anew */}
      <View onLayout={(e) => { if (over) return; const { x, y, width, height } = e.nativeEvent.layout; stood.current = across ? null : { left: x + (place.left as number), top: y + (place.top as number), width, height }; }} style={[{ width: size.width, borderRadius: full ? 0 : 14, justifyContent: 'center', backgroundColor: on ? '#000' : 'rgba(0,0,0,.42)' }, note ? { minHeight: size.height } : { height: size.height }, full ? { position: 'absolute', left: '50%', marginLeft: whole.left - long / 2, top: whole.top + long / 2, marginTop: '-50%' } : turns ? { position: 'absolute', left: stood.current!.left, top: stood.current!.top } : { boxShadow: '0 0 0 0.5px rgba(255,255,255,.16), 0 30px 60px -24px #000' }]}>
        {Film && !note && <Animated.View key={`${round} ${t.at}`} pointerEvents={on ? 'auto' : 'none'} accessibilityElementsHidden={!on} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, { borderRadius: full ? 0 : 14, overflow: 'hidden', opacity: on && !askew ? 1 : 0 }, DROID && on && { transitionProperty: 'opacity', transitionDuration: askew ? 0 : 200 }]}><Film ref={film} of={all[t.at]!.key} name={name} whole={pad} onSaid={said} /></Animated.View>}
        {t.is === 'load' && <View accessible accessibilityLiveRegion="polite" accessibilityRole="progressbar" accessibilityLabel="Asking YouTube" style={{ alignItems: 'center', gap: 6 }}><ActivityIndicator color="#ffffff" /><T tone="label2" center maxFontSizeMultiplier={MOST}>Asking YouTube</T></View>}
        {note && (
          <View accessibilityLiveRegion="assertive" style={{ alignItems: 'center', alignSelf: 'center', maxWidth: 460, paddingHorizontal: 16, paddingVertical: 16, gap: 6 }}>
            <View style={{ marginBottom: 4 }}><Icon name={note.icon} size={34} tone="label2" /></View>
            <T kind="name" center accessibilityRole="header" maxFontSizeMultiplier={MOST} style={{ fontSize: 20, lineHeight: 25, letterSpacing: -0.52 }}>{note.head}</T>
            <T tone="label2" center maxFontSizeMultiplier={MOST} style={{ paddingHorizontal: 8 }}>{note.text}</T>
            <View style={{ marginTop: 10 }}>{t.is === 'gone' ? <Button icon="open" height={48} words={16} hint="Leaves movo" onPress={() => outside(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} ${what.toLowerCase()}`)}`)}>Open YouTube</Button> : <Button icon="refresh" height={48} words={16} onPress={again}>Try again</Button>}</View>
          </View>
        )}
      </View>
      {full ? (
        <View style={{ position: 'absolute', right: DONE.edge, top: DONE.top, width: DONE.width, alignItems: 'center', opacity: askew ? 0 : 1 }}>
          {/* There is only so much room beside the picture. Larger words don't fit there, a sign does */}
          {window.fontScale > 1.05 ? <Button ref={shut} round icon="close" height={DONE.height} style={{ alignSelf: 'center' }} label="Leave full screen" onPress={() => fill(false)} /> : <View style={{ alignSelf: 'stretch' }}><Button ref={shut} wide height={DONE.height} words={15} label="Leave full screen" onPress={() => fill(false)}>Done</Button></View>}
        </View>
      ) : turns ? null : (
        <Animated.View entering={coming(200)} style={stands ? { width: size.width, ...(pad ? { flexDirection: 'row', alignItems: 'center', gap: 10 } : { gap: 10 }) } : { width: BESIDE - 20, gap: 10 }}>
          <View style={{ minHeight: 68, ...(pad ? { flex: 1 } : {}) }}>{on && <Animated.View entering={coming()}>
            <T kind="strong" maxFontSizeMultiplier={MOST}>{`${what}, from YouTube`}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14 }}><Terms stop={() => film.current?.stop()} url="https://www.youtube.com/t/terms">YouTube's terms</Terms><Terms stop={() => film.current?.stop()} url="https://policies.google.com/privacy">Google's privacy policy</Terms></View>
          </Animated.View>}</View>
          <View style={{ gap: 10, ...(pad || flat || wide ? {} : { flexDirection: 'row' }) }}>
            {on && !pad && <Half grows={!flat && !wide}><Button wide height={48} words={16} onPress={() => { film.current?.turns(); fill(true); }}>Full screen</Button></Half>}
            <Half grows={!pad && !flat && !wide}><Button ref={shut} wide={!pad} height={DROID || !pad ? 48 : 44} words={16} icon="close" label={what === 'Trailer' ? 'Close the trailer' : 'Close the video'} onPress={close}>Close</Button></Half>
          </View>
        </Animated.View>
      )}
    </Animated.View>
  );
}
/** Two buttons beside each other are equally wide. */
const Half = ({ grows, children }: { grows: boolean; children: ReactNode }) => <View style={grows ? { flex: 1 } : undefined}>{children}</View>;
const OPENS = new Keyframe({ 0: { opacity: 0, transform: [{ scale: 0.965 }] }, 100: { opacity: 1, transform: [{ scale: 1 }], easing: SOFTLY } }).duration(300);

/** A page of somebody else comes over movo, and the trailer waits under it. */
const Terms = ({ url, stop, children }: { url: string; stop: () => void; children: string }) => <Press role="link" label={children} hint="Opens its page" round={4} sink={1} onPress={() => { stop(); out(url); }}><View style={{ minHeight: DROID ? 48 : 46, justifyContent: 'center' }}><T kind="tiny" tone="label2" maxFontSizeMultiplier={MOST} style={{ textDecorationLine: 'underline', textDecorationColor: 'rgba(255,255,255,.6)' }}>{children}</T></View></Press>;

/** The words on the picture. While a trailer is there they are gone, for a finger and for a screen reader too. */
export function Aside({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const off = !!useTube()?.on, calm = useCalm();
  return <Animated.View pointerEvents={off ? 'none' : 'auto'} accessibilityElementsHidden={off} importantForAccessibility={off ? 'no-hide-descendants' : 'auto'} style={[style, { opacity: off ? 0 : 1, transform: [{ translateX: off && !calm ? -14 : 0 }], transitionProperty: ['opacity', 'transform'], transitionDuration: off ? 180 : 260 }]}>{children}</Animated.View>;
}
/** Dark over the picture while the trailer plays, so that is the only thing to look at. It ends as softly as the picture does. Goes after the Room, into the same Stretch. */
export function Dim({ of }: { of: Pictured }) {
  const on = !!useTube()?.on, deep = useDeep(of), d = (much: number) => veil(deep, 0.86 * much);
  return on ? <Animated.View pointerEvents="none" entering={coming(340)} exiting={leaving(240)} style={StyleSheet.absoluteFill}><View style={{ flex: 1, backgroundColor: d(1) }} /><Blend colors={[d(1), d(0.78), d(0.3), d(0)]} locations={[0, 0.32, 0.69, 1]} style={{ height: 76 }} /></Animated.View> : null;
}
