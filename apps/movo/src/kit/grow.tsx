import { useIsFocused, useNavigation, useRouter, type Href } from 'expo-router';
import { useRoute } from 'expo-router/react-navigation';
import { cloneElement, createContext, isValidElement, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated, { Easing, LayoutAnimationConfig, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useCalm, useColours } from '../look';
import { once, window } from './opening';
import { cornerOf, Poster, type PosterProps } from './pieces';
import { FADES } from './soft';

/* Android: a cover grows into its page, and the page goes back into its cover. It is Material's "container transform". Android gives it to its own pages only, so this draws it: over the pages lies one more view with a copy of the cover and the picture of the page, and the pages change under it while it covers them. Only transforms and opacity move, so nothing is laid out again on the way. */

interface Box { x: number; y: number; w: number; h: number }
/** A page that came out of a cover, until it is gone again. */
interface Trip { /** The page the cover is on */ list: string; cover: ReactNode; look: ReactNode; round: number; /** Where the cover is now, in the window. Nothing: it isn't there any more */ at: () => Box | null; /** Whether what lies on the cover, a label or a tick, is away */ hide: (yes: boolean) => void }
interface Showing { n: number; trip: Trip; way: 'in' | 'back'; from: Box | null; then: () => void }
const trips = new Map<number, Trip>();
let count = 0, show: ((s: Showing) => void) | null = null, stage: (() => Box | null) | null = null, leave: (() => void) | null = null;
const IN = 340, BACK = 300, /** The page is covered by then: what is left of the way is less than a point */ COVERED = 210, MOST = 2500;
const QUICK = Easing.bezier(0.2, 0, 0, 1);
export const LookOf = createContext<((to: Href) => ReactNode) | null>(null);
type Shown = ComponentRef<typeof View>;
const measured = (v: Shown | null): Box | null => { let b: Box | null = null; v?.measureInWindow((x, y, w, h) => { if (w > 0 && h > 0) b = { x, y, w, h }; }); return b; };

/** Around the pages. look: what a page shows first, its picture. */
export function Growth({ look, children }: { look: (to: Href) => ReactNode; children: ReactNode }) {
  const own = useRef<Shown>(null), [now, set] = useState<Showing | null>(null);
  useEffect(() => { show = set; stage = () => measured(own.current); return () => { show = null; stage = null; }; }, []);
  return <LookOf value={look}><View ref={own} collapsable={false} style={{ flex: 1 }}>{children}{now && <Moving key={`${now.n}${now.way}`} of={now} gone={() => set((s) => (s === now ? null : s))} />}</View></LookOf>;
}

function Moving({ of: { trip, way, from, then }, gone }: { of: Showing; gone: () => void }) {
  const c = useColours(), all = stage?.() ?? { x: 0, y: 0, w: 1, h: 1 }, { w: W, h: H } = all, at = from ?? { x: 0, y: 0, w: W, h: H }, small = at.w / W, tall = Math.max(H, at.h / small), x = at.x - all.x, y = at.y - all.y, r = trip.round / small;
  const t = useSharedValue(way === 'in' && from ? 0 : 1), seen = useSharedValue(0), lost = !from, [open, setOpen] = useState(false), off = useRef<(() => void) | null>(null);
  useEffect(() => {
    let over = false, soon = false; const timers: ReturnType<typeof setTimeout>[] = [], wait = (ms: number, go: () => void) => { timers.push(setTimeout(go, ms)); }, rest = () => { trip.hide(false); wait(60, () => { seen.value = 0; }); wait(120, end); }, end = () => { if (over) return; over = true; leave = null; gone(); };
    if (way === 'in') {
      // It lies on the cover first, unseen until its picture is drawn too
      off.current = () => {
        off.current = null;
        // A picture that is in its place already: only what stands on it changes
        if (lost) { seen.value = withTiming(1, { duration: 200, ...FADES }); wait(COVERED, then); return; }
        seen.value = 1; t.value = withTiming(1, { duration: IN, easing: QUICK }); wait(COVERED, () => { trip.hide(true); then(); });
      };
      wait(lost ? 0 : 90, () => off.current?.());
      // The page has its own pictures a moment after it stands
      leave = () => {
        leave = null; setOpen(true);
        if (soon && goes.back?.()) return;
        seen.value = withDelay(90, withTiming(0, { duration: 120, ...FADES }, (done) => { if (done) scheduleOnRN(end); }));
      };
    } else {
      seen.value = withTiming(1, { duration: 60, ...FADES });
      // It gives way at once, and goes on when the list is under it
      if (!lost) t.value = withTiming(0.94, { duration: 260, easing: QUICK });
      wait(50, then);
      leave = () => {
        leave = null; setOpen(true);
        if (lost) { trip.hide(false); seen.value = withTiming(0, { duration: 200, ...FADES }, (done) => { if (done) scheduleOnRN(end); }); return; }
        t.value = withTiming(0, { duration: BACK, easing: QUICK }, (done) => { if (done) scheduleOnRN(rest); });
      };
    }
    // Whatever goes wrong, it never stays in the way
    wait(MOST, () => leave?.()); wait(MOST * 2, () => { trip.hide(false); end(); });
    // The page isn't there yet, and the list would hear Back in its place. It goes back as soon as it stands
    const back = BackHandler.addEventListener('hardwareBackPress', () => { if (leave) soon = true; return !!leave; });
    return () => { back.remove(); timers.forEach(clearTimeout); if (way === 'back') trip.hide(false); };
  }, []);
  const whole = useAnimatedStyle(() => ({ opacity: seen.value })), dim = useAnimatedStyle(() => ({ opacity: 0.32 * t.value }));
  const outer = useAnimatedStyle(() => { const b = window(t.value, { x, y, w: at.w, h: at.h }, W, H, tall); return { borderRadius: r * (1 - t.value), transform: [{ translateX: b.x }, { translateY: b.y }, { scale: b.scale }, { translateY: -b.cut }] }; });
  const inner = useAnimatedStyle(() => { const b = window(t.value, { x, y, w: at.w, h: at.h }, W, H, tall); return { borderRadius: r * (1 - t.value), transform: [{ translateY: b.cut }] }; });
  const first = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, 1 - (t.value - 0.1) / 0.5)), transform: [{ scale: window(t.value, { x, y, w: at.w, h: at.h }, W, H, tall).fill }] }));
  return (
    <Animated.View pointerEvents={open ? 'none' : 'auto'} importantForAccessibility="no-hide-descendants" needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, whole]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, dim]} />
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: tall, overflow: 'hidden', transformOrigin: 'left top' }, outer]}>
        <Animated.View style={[{ width: W, height: tall, overflow: 'hidden', backgroundColor: c.ground }, inner]}>
          {/* What fades by itself on a page would hold all of this when it goes, without the cover in it */}
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, /* As long as it wants to be, like on its page */ minHeight: 1 }}><LayoutAnimationConfig skipEntering skipExiting>{trip.look}</LayoutAnimationConfig></View>
          {!lost && <Animated.View renderToHardwareTextureAndroid style={[StyleSheet.absoluteFill, { backgroundColor: c.ground, transformOrigin: 'top' }, first]}><View style={{ width: at.w, height: at.h, transformOrigin: 'left top', transform: [{ scale: 1 / small }] }}>{isValidElement<PosterProps>(trip.cover) && trip.cover.type === Poster ? cloneElement(trip.cover, { onShown: () => off.current?.() }) : trip.cover}</View></Animated.View>}
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

interface Moves { addListener: (what: 'transitionEnd', then: (e: { data: { closing: boolean } }) => void) => () => void }
interface Lift { cover: ReactNode; round: number; view: Shown | null }
const Lifting = createContext<{ current: Lift | null } | null>(null);
/** Its page is open or on its way back. The cover itself stays where it is, because what grows out of it covers it from the first moment to the last. */
export const Away = createContext(false);
/** Opens on Android. */
export function Grows({ to, before, children }: { to: Href; before?: () => void; children: (open: () => void) => ReactNode }) {
  const router = useRouter(), page = useNavigation(), key = useRoute().key, lift = useRef<Lift | null>(null), [away, hide] = useState(false), look = useContext(LookOf), calm = useCalm();
  // The page of this cover stands again, and what lies over it can go into it
  useEffect(() => (page as unknown as Moves).addListener('transitionEnd', (e) => { if (!e.data.closing && back === key) { back = null; leave?.(); } }), [page, key]);
  const open = () => {
    before?.();
    const l = lift.current, from = l && measured(l.view);
    if (typeof to !== 'object') return router.push(to);
    if (calm || !look || !show || !l || (l.view && !from)) return router.push(to);
    const n = ++count, there = { ...to, params: { ...(to.params as object), grew: String(n) } } as Href, trip: Trip = { list: key, cover: l.cover, look: look(to), round: l.round, at: () => measured(lift.current?.view ?? null), hide };
    trips.set(n, trip);
    show({ n, trip, way: 'in', from, then: () => router.push(there) });
    // The page is made while the cover grows, and only has to be put there then
    setTimeout(() => router.prefetch(there), 40);
  };
  return <Lifting value={lift}><Away value={away}>{children(once(open))}</Away></Lifting>;
}
/** The page that is about to stand again, with the cover on it. */
let back: string | null = null;
/** The cover itself. */
export function Grown({ children }: { children: ReactNode }) {
  const hold = useContext(Lifting), own = useRef<Shown>(null);
  useEffect(() => { if (!hold) return; const l: Lift = { cover: children, round: isValidElement<PosterProps>(children) && children.type === Poster ? cornerOf(children.props) : isValidElement<{ round?: number }>(children) ? children.props.round ?? 14 : 0, view: own.current }; hold.current = l; return () => { if (hold.current === l) hold.current = null; }; });
  return <View ref={own} collapsable={false}>{children}</View>;
}

/** A picture that is on the page in the same place, so nothing has to go anywhere. */
export function Stands({ children }: { children: ReactNode }) {
  const hold = useContext(Lifting);
  useEffect(() => { if (hold) hold.current = { cover: null, round: 0, view: null }; }, [hold]);
  return children;
}

/** On the page that grew: it takes what lies over it away once it stands, and goes back into its cover. Only the device's own Back and the arrow at the top do that; whatever else closes a page, closes it at once. */
export function GoesBack() {
  const page = useNavigation(), here = useIsFocused(), n = Number((useRoute().params as { grew?: string } | undefined)?.grew ?? 0);
  useEffect(() => {
    if (!n) return;
    // Closed in any other way, by a press on its tab for one, it goes as every page does
    const off = (page as unknown as Moves).addListener('transitionEnd', (e) => { if (!e.data.closing) { leave?.(); page.setOptions({ animation: 'default' }); } });
    return off;
  }, [n, page]);
  useEffect(() => () => { trips.delete(n); }, [n]);
  useEffect(() => {
    if (!n || !here) return;
    const go = () => {
      const trip = trips.get(n);
      if (!trip || !show) return false;
      trips.delete(n);
      show({ n, trip, way: 'back', from: seen(trip.at()), then: () => { back = trip.list; page.setOptions({ animation: 'none' }); page.goBack(); } });
      return true;
    };
    goes.back = go;
    const off = BackHandler.addEventListener('hardwareBackPress', go);
    return () => { off.remove(); if (goes.back === go) goes.back = null; };
  }, [n, here, page]);
  return null;
}
/** The arrow at the top asks this first (kit/Droid.tsx). */
export const goes: { back: (() => boolean) | null } = { back: null };
/** A cover that is scrolled away can't take the page back. */
const seen = (b: Box | null) => { const s = stage?.(); return b && s && b.x + b.w > s.x && b.x < s.x + s.w && b.y + b.h > s.y && b.y < s.y + s.h ? b : null; };
