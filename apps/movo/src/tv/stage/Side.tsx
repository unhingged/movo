import { usePathname, useRouter } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AppState, Platform, Pressable, StyleSheet, TVFocusGuideView, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { runs, useMe } from '@/api/client';
import { useNotes } from '@/api/notes';
import { switchTo } from '@/api/session';
import { useWaits } from '@/api/waits';
import { useCalm } from '@/look';
import { useShown } from '@/phone/parts/shown';
import { Couch } from '../../../modules/couch';
import { useBack } from '../back';
import { useFlight } from '../door/greet';
import { usePlaying } from '../play/now';
import { time } from '../words';
import { placesReady } from './ahead';
import { Face } from './Face';
import { focusOn, last, menu } from './focus';
import { FAINT, useHushed } from './hush';
import { frame, useFrame } from './keep';
import { FADES, MENU, PATIENCE } from './move';
import { pt } from './pt';
import { Pane, useMade } from './Pane';
import { INK } from './panes';
import { backDoes, countSays, entriesOf, entrySays, opensBy, placeOf, signSays, type Entry } from './places';
import { Sign } from './Sign';
import { SIDE_MENU as M } from './sizes';
import { Spot } from './Spot';
import { useOn, W } from './W';

const DROID = Platform.OS === 'android', E = M.entry, S = M.sign;
/** What it is made of. It is solid: a bright cover behind it would disturb the words */
const GROUND = '#121418', LINE = 'rgba(255,255,255,.2)', /** The place one is in */ HERE = 'rgba(255,255,255,.13)', REST = `rgba(255,255,255,${INK.rest})`, WAITS = '#ffb765', ON_WAITS = '#241503';
type Held = ComponentRef<typeof View>;

/** The menu at the side of the TV, over all pages. Closed it is a small sign in the corner, and only at the very top of a page. Left from the beginning of a row opens it at any height, and so do Back and Up from the top. The page behind it stays as it is. */
export function Side() {
  const path = usePathname(), router = useRouter(), me = useMe().data?.person, boss = runs(me), waits = useWaits(), unread = useNotes().data?.unread ?? 0, how = useFrame((n) => n.menu), goes = useFrame((n) => n.goes), deep = useFrame((n) => n.deep);
  const all = useMemo(() => entriesOf({ boss, asked: waits.asked, downloads: waits.downloads, unread }), [boss, waits.asked, waits.downloads, unread]), place = placeOf(all, path), /* On a page over another one the sign goes with the word it had */ was = useRef(place), here = place ?? was.current, open = !!how, /* An Android TV takes the focus from what can't be chosen any more, and gives it to the next entry, and so on down to the last. So they can be chosen until the page has it */ hidden = useFrame((n) => !n.menu && !(DROID && n.inside));
  if (place) was.current = place;
  useWayBack(path);
  const views = useRef(new Map<string, Held>()).current, now = useRef(path); now.current = path;
  const keep = useMemo(() => { const made = new Map<string, (v: Held | null) => void>(); return (id: string) => { let f = made.get(id); if (!f) made.set(id, f = (v) => { if (v) views.set(id, v); else views.delete(id); }); return f; }; }, [views]);
  useEffect(() => {
    // Where one is comes first, and whoever is already in it stays there
    frame.side = { has: (v) => [...views.values()].includes(v as Held), to: () => ([...views.values()].includes(last.view as Held) ? last.view : views.get(now.current) ?? views.get('/')) };
    const way = (x: number, y: number, slides: boolean) => { if (frame.now.menu) { if (x > 0) { if (slides) frame.slides(); else frame.closes(); } return true; } if (x < 0 && menu.turns?.()) return false; const by = opensBy(x, y, now.current); /* Further to the left there is nothing in it, further up there is */ return !!by && frame.opens(by, slides && by === 'up'); };
    menu.way = (x, y) => way(x, y, false); menu.slides = (x, y) => way(x, y, true); menu.lets = frame.lets;
    return () => { frame.side = null; menu.way = menu.slides = menu.lets = null; frame.drops(); };
  }, [views]);
  // Where the finger is on the remote's glass (focus.ts, modules/couch). Asked for only where the menu can open: everywhere else the TV goes on telling of its own swipes
  const slides = useFrame((n) => !n.deep && !n.over.length), film = !!usePlaying();
  useEffect(() => { if (!slides || film) return; Couch?.finger?.(true); return () => Couch?.finger?.(false); }, [slides, film]);
  const by = useShown();
  useEffect(() => (open ? placesReady(by, boss) : undefined), [open]);
  // Whoever leaves movo from the menu finds the page when they come back
  useEffect(() => { let left = false; const s = AppState.addEventListener('change', (to) => { if (to === 'background') left = !!frame.now.menu; else if (to === 'active' && left) { left = false; frame.closes(); } }); return () => s.remove(); }, []);
  const go = (to: string) => {
    if (goes) return;
    if (to === 'who') { frame.leaves(); void switchTo(null); return; }
    if (to === path) { frame.closes(); return; }
    frame.leaves();
    if (to === '/inbox' || to === '/account') { router.push(to as never); return; }
    // Whoever comes back to a page by the menu begins at its start
    frame.anew();
    if (to === '/') router.dismissTo('/'); else if (path === '/') router.push(to as never); else router.replace(to as never);
  };
  // The finger that opened it with a slide up still goes on, and would run up to the account: nothing over the place one is in can be chosen until it has stopped
  const slid = useFrame((n) => n.slips === 'in'), from = all.findIndex((e) => e.id === path);
  const press = useRef(go); press.current = go;
  const took = useMemo(() => (id: string) => press.current(id), []), lost = useMemo(() => (id: string) => frame.blurs(views.get(id)), [views]);
  if (!me) return null;
  return (
    <>
      {here && <Closed at={here} waits={all.some((e) => e.count > 0)} />}
      <Panel open={open}>
        <Who of={me} hidden={hidden} shut={slid && from >= 0} keep={keep('/account')} onPress={took} onLost={lost} />
        {all.map((e, i) => <Place key={e.id} of={e} top={E.first + E.every * i} here={!deep && e.id === path} hidden={hidden} shut={slid && i < from} keep={keep(e.id)} onPress={took} onLost={lost} />)}
      </Panel>
      <Slips />
    </>
  );
}

/** Has the focus while the finger that closed the menu still goes on. Nobody sees it, and nothing leads out of it. */
function Slips() {
  const on = useFrame((n) => n.slips === 'out'), own = useRef<Held>(null);
  useEffect(() => {
    if (!on) return;
    const ts = [0, 20, 50, 100].map((ms) => setTimeout(() => { if (frame.now.slips === 'out' && last.view !== own.current) focusOn(own.current); }, ms));
    return () => ts.forEach(clearTimeout);
  }, [on]);
  return on && <TVFocusGuideView trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={StyleSheet.absoluteFill}><Pressable ref={own} accessibilityElementsHidden onFocus={() => { last.view = own.current; frame.slipped(); }} onPress={frame.lets} style={{ flex: 1 }} /></TVFocusGuideView>;
}

/** What Back does. First what lies on top closes, then a scrolled page goes to its start, and from there the menu opens. From Home the TV closes movo after that. A page that lies over another one closes by the TV's own way of doing that. */
function useWayBack(path: string) {
  const router = useRouter(), over = useFrame((n) => n.over.length), how = useFrame((n) => n.menu), deep = useFrame((n) => n.deep), away = useFrame((n) => n.away), tops = useFrame((n) => n.tops), does = backDoes({ over, menu: how, deep, away, tops, home: path === '/', android: DROID });
  // On an Apple TV a page that was pushed gets the key itself while the focus is on it (BackHere in Room.tsx), the TV would close it otherwise
  useBack(does !== 'tv', () => {
    if (does === 'shut') frame.shut();
    else if (does === 'close') frame.closes();
    else if (does === 'home') { frame.leaves(); frame.anew(); router.dismissTo('/'); }
    // What stands at its start may be gone
    else if (does === 'start' && frame.start()) return;
    else if (deep) router.back();
    else frame.opens('back');
  });
}

/** The small sign in the corner: an arrow to where the menu is, and the place one is in. It goes at once with the first step down and comes last on the way up. While the menu is closed no number is seen, only that something waits. It has the focus only as long as there is nothing else to choose, on a page that still waits for the server. */
function Closed({ at, waits }: { at: Entry; waits: boolean }) {
  const calm = useCalm(), hushed = useHushed(), seen = useFrame((n) => !n.away && !n.deep && !n.menu), alone = useFrame((n) => !n.deep && !n.menu && !n.back && !n.over.length), own = useRef<Held>(null), [on, setOn] = useState(false), [lit, setLit] = useState(false), ink = lit ? '#000' : '#fff', /* Whoever came in: their face is on its way into the circle (door/Fly.tsx) */ flying = !!useFlight(), says = signSays(at.title, waits);
  useEffect(() => { if (!alone) return; const ts = [60, 260].map((ms) => setTimeout(() => { if (!frame.now.back && !frame.taken() && last.view !== own.current) focusOn(own.current); }, ms)); return () => ts.forEach(clearTimeout); }, [alone]);
  // A page is there in a moment, so nothing changes for that. If it takes longer, one sees that the sign is what is chosen
  useEffect(() => { if (!on || !alone) { setLit(false); setOn(false); return; } const t = setTimeout(() => setLit(true), PATIENCE); return () => clearTimeout(t); }, [on, alone]);
  const light = (after: number) => ({ opacity: seen ? 1 : 0, transitionProperty: 'opacity' as const, transitionDuration: seen ? 220 : 60, transitionDelay: seen ? after : 0 });
  return (
    <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: pt(S.arrow.left), top: pt(S.top), height: pt(S.high) }, hushed]}>
      <Animated.View pointerEvents="none" accessible={seen && !alone} accessibilityRole="text" accessibilityLabel={says} accessibilityElementsHidden={!seen} importantForAccessibility={seen && !alone ? 'yes' : 'no-hide-descendants'}
        style={[{ flexDirection: 'row', alignItems: 'center', height: pt(S.high) }, !calm && { transform: [{ scale: seen ? 1 : 0.86 }], transitionProperty: 'transform', transitionDuration: seen ? 430 : 60, transitionTimingFunction: 'ease-out' }]}>
        {/* What it lies on comes a moment after what stands on it */}
        <Animated.View style={[{ position: 'absolute', left: pt(S.left - S.arrow.left), right: 0, top: 0, bottom: 0, borderRadius: pt(S.high / 2), backgroundColor: lit ? '#ececec' : 'rgba(14,16,20,.86)', boxShadow: `inset 0 0 0 ${pt(1)}px ${LINE}` }, light(100)]} />
        <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', height: pt(S.high) }, light(0)]}>
          <Svg width={pt(S.arrow.wide)} height={pt(S.arrow.high)} viewBox="0 0 4 13.5" fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><Path d="M3.2 1 1 6.75l2.2 5.75" /></Svg>
          <View style={{ width: pt(S.circle), height: pt(S.circle), marginLeft: pt(S.left - S.arrow.left - S.arrow.wide + S.in), borderRadius: pt(S.circle / 2), alignItems: 'center', justifyContent: 'center', backgroundColor: lit ? 'rgba(0,0,0,.1)' : 'rgba(255,255,255,.16)' }}>
            <Animated.View style={{ opacity: flying ? 0 : 1, transitionProperty: 'opacity', transitionDuration: 220 }}><Sign name={at.icon} size={S.icon} color={ink} bold={2.2} faint /></Animated.View>
            {waits && <View style={{ position: 'absolute', right: pt(-3), top: pt(-3), width: pt(S.dot + 3), height: pt(S.dot + 3), borderRadius: pt(S.dot), borderWidth: pt(1.5), borderColor: lit ? '#ececec' : '#14161a', backgroundColor: WAITS }} />}
          </View>
          <W size={S.size} high={S.line} weight="700" numberOfLines={1} style={{ marginLeft: pt(S.word), marginRight: pt(S.right), color: ink }}>{at.title}</W>
        </Animated.View>
      </Animated.View>
      {/* An Apple TV finds a button that is switched off all the same, so it is only made when it is needed */}
      {alone && <Spot ref={own} look="own" round={pt(S.high / 2)} label={says} hint="Opens the menu" onFocus={() => setOn(true)} onBlur={() => setOn(false)} onPress={() => frame.opens('up')} style={StyleSheet.absoluteFill}>{null}</Spot>}
    </Animated.View>
  );
}

/** What the menu stands on. Everything in it is made once and stays, so opening it only moves it, and nothing of that is counted anew: it gets larger around the corner, and its lower edge goes down as two that lie in each other go against each other. */
function Panel({ open, children }: { open: boolean; children: React.ReactNode }) {
  const calm = useCalm(), k = useWider(), size = useSharedValue(0), light = useSharedValue(0), before = useRef(false);
  useEffect(() => {
    const fades = (to: number, long: number, after = 0) => { light.value = withDelay(after, withTiming(to, { duration: long, reduceMotion: FADES }), FADES); };
    if (open === before.current) return;
    before.current = open;
    // What nobody sees can't have the focus on an Apple TV. So it is there a little in the moment of the press
    if (calm) { size.value = 1; if (open) light.value = FAINT; fades(open ? 1 : 0, MENU.calm); }
    else if (open) { light.value = FAINT; size.value = withDelay(MENU.after, withSpring(1, MENU.opens), FADES); fades(1, MENU.light[1], MENU.light[0]); }
    else { fades(0, MENU.shuts[1], MENU.shuts[0]); size.value = withDelay(MENU.shuts[0], withTiming(0, { duration: MENU.shuts[1], reduceMotion: FADES }), FADES); }
  }, [open, calm]);
  const F = M.from, gap = pt(M.high - F.high), seen = useAnimatedStyle(() => ({ opacity: light.value })), whole = useAnimatedStyle(() => ({ transform: [{ scale: F.size + (1 - F.size) * size.value }] })), up = useAnimatedStyle(() => ({ transform: [{ translateY: (size.value - 1) * gap }] })), down = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - size.value) * gap }] }));
  const wide = pt(M.wide + E.wide * (k - 1)), high = pt(M.high), round = pt(M.round), of = useMade();
  return (
    <Animated.View pointerEvents={open ? 'auto' : 'none'} accessibilityViewIsModal={open} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'yes' : 'no-hide-descendants'} accessibilityLabel="Menu"
      style={[{ position: 'absolute', left: pt(M.left), top: pt(M.top), width: wide, height: high, transformOrigin: [pt(F.x), pt(F.y), 0] }, whole]}>
      <Pane of={of} open={open} size={size} light={light} wide={wide} high={high} low={pt(F.high)} round={round} />
      {/* Only the words fade. The glass is never in anything that does, or the TV would leave it away */}
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: round, overflow: 'hidden' }, seen]}>
      <Animated.View style={[{ width: wide, height: high, borderRadius: round, overflow: 'hidden', backgroundColor: of === 'solid' ? GROUND : undefined }, up]}>
        <Animated.View style={[{ width: wide, height: high }, down]}>
          <TVFocusGuideView trapFocusUp={open} trapFocusDown={open} trapFocusLeft={open} trapFocusRight={open} style={StyleSheet.absoluteFill}>{children}</TVFocusGuideView>
        </Animated.View>
        {of === 'solid' && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: round, boxShadow: `inset 0 0 0 ${pt(0.75)}px ${LINE}` }]} />}
      </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}
/** With larger text it gets wider, so every word still fits. The words stop at 1.3 themselves (W.tsx). */
const useWider = () => Math.max(1, Math.min(1.3, useWindowDimensions().fontScale));

const lies = (top: number) => ({ position: 'absolute' as const, left: pt(E.left), top: pt(top) }), entry = (k: number) => ({ width: pt(E.wide * k), height: pt(E.high), flexDirection: 'row' as const, alignItems: 'center' as const });

/** One place, or one thing to do. Nothing in it moves: the white jumps to the next one. */
const Place = memo(function Place({ of: e, top, here, hidden, shut, keep, onPress, onLost }: { of: Entry; top: number; here: boolean; hidden: boolean; shut: boolean; keep: (v: Held | null) => void; onPress: (id: string) => void; onLost: (id: string) => void }) {
  const k = useWider();
  return <Spot ref={keep} look="place" round={pt(E.high / 2)} role="menuitem" state={{ selected: here }} label={entrySays(e)} hidden={hidden} reach={!shut} onBlur={() => onLost(e.id)} soon onPress={() => onPress(e.id)} ground={here ? HERE : undefined} style={lies(top)} inner={entry(k)}><Says of={e} here={here} /></Spot>;
});
function Says({ of: e, here }: { of: Entry; here: boolean }) {
  const ink = useOn() ? '#000' : here ? '#fff' : REST, round = pt(E.count * useWider());
  return (
    <>
      <View style={{ width: pt(2 * E.middle), alignItems: 'center' }}><Sign name={e.icon} size={E.icon} color={ink} bold={2.3} /></View>
      <W size={E.size} high={E.line} weight="500" numberOfLines={1} style={{ flex: 1, marginLeft: pt(E.word - 2 * E.middle), color: ink }}>{e.title}</W>
      {e.count > 0 ? <View style={{ marginLeft: pt(6), marginRight: pt(E.right), minWidth: round, height: round, borderRadius: round / 2, paddingHorizontal: pt(4), alignItems: 'center', justifyContent: 'center', backgroundColor: WAITS }}><W size={11} weight="700" num style={{ color: ON_WAITS, /* An Android TV makes a line higher than its letters when the text is large, and the number would slip down in it */ lineHeight: undefined }}>{countSays(e.count)}</W></View> : <View style={{ width: pt(E.right) }} />}
    </>
  );
}

/** Who is watching, and what time it is. It leads to their account, and says so as soon as it is chosen. */
const Who = memo(function Who({ of: me, hidden, shut, keep, onPress, onLost }: { of: { id: string; name: string; picture?: string | null }; hidden: boolean; shut: boolean; keep: (v: Held | null) => void; onPress: (id: string) => void; onLost: (id: string) => void }) {
  const k = useWider(), now = useTime(!hidden), white = INK.time[useMade() === 'solid' ? 'solid' : 'clear'];
  return <Spot ref={keep} look="place" round={pt(E.high / 2)} role="menuitem" label={`${me.name}. Your account`} hidden={hidden} reach={!shut} onBlur={() => onLost('/account')} soon onPress={() => onPress('/account')} style={lies(E.head)} inner={entry(k)}>{(on) => (
    <>
      <View style={{ width: pt(2 * E.middle), alignItems: 'center' }}><Face of={me as never} size={E.face} /></View>
      <W size={E.size} high={E.line} weight="500" numberOfLines={1} style={{ flex: 1, marginLeft: pt(E.word - 2 * E.middle), color: on ? '#000' : REST }}>{me.name}</W>
      <W size={E.small} high={E.line} weight={on ? '500' : '400'} num numberOfLines={1} style={{ /* As wide as the longer of the two, so the name keeps its letters */ minWidth: pt(E.said * k), textAlign: 'right', marginLeft: pt(6), marginRight: pt(E.right + 1), color: on ? 'rgba(0,0,0,.6)' : `rgba(255,255,255,${white})` }}>{on ? 'Account' : now}</W>
    </>
  )}</Spot>;
});
/** The time, as long as somebody sees it. */
function useTime(on: boolean) {
  const [now, set] = useState(() => time(new Date()));
  useEffect(() => { if (!on) return; let t: ReturnType<typeof setTimeout>; const next = () => { set(time(new Date())); t = setTimeout(next, 60_050 - (Date.now() % 60_000)); }; next(); return () => clearTimeout(t); }, [on]);
  return now;
}
