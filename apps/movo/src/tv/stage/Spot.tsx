import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { findNodeHandle, Platform, Pressable, View, type AccessibilityRole, type AccessibilityState, type AccessibilityValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cubicBezier, FadeIn, FadeOut } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { isPlaying } from '../play/now';
import { ClearHere } from './Clear';
import { from, InAmong, InHost } from './among';
import { GLIDE, SNAP } from './curves';
import { gone, heard, last, LIFT_WAITS, moved, waitsFor } from './focus';
import { frame, InRoom, useSheet } from './keep';
import { Goes, Lift, LIFTS, Under } from './Lift';
import { useLine } from './Line';
import { pt, RIM } from './pt';
import { BEST, COVER, GENRE } from './sizes';
import { useGoing } from './Quiet';
import { notNow, pageReady } from './ready';
import { Chosen } from './W';

export { GLIDE, SNAP };

/** white: it turns white. on: what it lies on when it is chosen and doesn't turn white. rim: the two lines around it. quick: it lifts a little faster. lifts: a picture. An Apple TV lifts it itself (Lift.tsx). */
interface Look { grow: number; white: boolean; on?: string; rim: string | undefined; quick?: boolean; /** A button: quicker still, and it passes its size a little */ snap?: boolean; lifts?: boolean; /** Another white, and how long it takes to come and to go */ pale?: string; turns?: [number, number]; /** By `grow`, and not by the same step as every other picture */ much?: boolean; /** So much shorter it is at rest, in points of the drawing */ less?: number; /** So much wider it gets, whatever its width is, in points of the drawing: a wide button would come too close to the next one */ by?: number }
const DROID = Platform.OS === 'android', LIGHT = '#4b4f58', HIGH = `0 ${pt(16)}px ${pt(28)}px ${pt(-8)}px rgba(0,0,0,.6), 0 ${pt(3)}px ${pt(8)}px rgba(0,0,0,.3)`, FRAME = `0 0 0 ${pt(3)}px #0b0c0e, 0 0 0 ${pt(6)}px #fff`;
/** Around a button. An Apple TV only turns it white, with a soft shadow. */
const AROUND = DROID ? RIM : HIGH;
const own = (apple: number, android: number): Look => (DROID ? { grow: android, white: false, on: LIGHT, rim: FRAME, quick: true } : { grow: apple, white: true, rim: HIGH, quick: true });
/** The white of a chosen button with words: an Apple TV lets a little of the picture through. A round one is all white. */
export const PALE = DROID ? '#ffffff' : 'rgba(255,255,255,.9)';
/** A button turns white. On an Apple TV that is all of it, and an Android TV draws its frame around it. */
export const THIN = DROID ? `0 0 0 ${pt(2)}px #0b0c0e, 0 0 0 ${pt(4)}px #fff, 0 ${pt(16)}px ${pt(30)}px ${pt(-12)}px rgba(0,0,0,.7)` : undefined;
/** row: the white line of a list. */
const LOOKS = {
  button: { grow: 1.05, by: DROID ? 3 : 4.5, white: true, rim: THIN, snap: true }, round: { grow: DROID ? 1.08 : 1.15, white: true, rim: THIN, snap: true }, way: { grow: 1.04, white: true, rim: AROUND }, field: { grow: 1.02, white: true, rim: AROUND },
  row: { grow: 1.02, white: true, rim: `0 ${pt(20)}px ${pt(36)}px ${pt(-12)}px rgba(0,0,0,.7)` },
  /** The same around a picture and words, with a button of its own next to it */
  hit: { grow: 1.015, white: true, rim: `0 ${pt(20)}px ${pt(36)}px ${pt(-12)}px rgba(0,0,0,.7)` },
  /** In the menu at the side. Nothing grows there, and the white jumps from one to the next */
  place: { grow: 1, white: true, pale: '#ececec', rim: undefined, turns: [50, 90] },
  key: { grow: 1.18, white: true, rim: `0 ${pt(12)}px ${pt(24)}px ${pt(-8)}px rgba(0,0,0,.8)` }, wide: { grow: 1.08, white: true, rim: `0 ${pt(12)}px ${pt(24)}px ${pt(-8)}px rgba(0,0,0,.8)` },
  /** The name of a row that goes on as a page. Its words turn white, and it lies on a pale plate */
  head: { grow: 1, white: false, on: DROID ? LIGHT : 'rgba(255,255,255,.3)', rim: DROID ? `inset 0 0 0 ${pt(3)}px #fff` : undefined, quick: true },
  name: { grow: 1, white: true, rim: `0 ${pt(10)}px ${pt(20)}px ${pt(-8)}px rgba(0,0,0,.7)` }, season: { grow: 1.05, white: true, rim: AROUND }, still: { grow: 1.07, white: false, rim: RIM, lifts: true }, letter: { grow: 1.25, white: true, rim: `0 ${pt(12)}px ${pt(24)}px ${pt(-8)}px rgba(0,0,0,.8)` },
  cover: { grow: 1.09, white: false, rim: RIM, lifts: true }, shot: { grow: 1.06, white: false, rim: RIM, lifts: true },
  /** A cover that gets longer while it is chosen (Long.tsx) */
  long: { grow: COVER.grow, white: false, rim: RIM, lifts: true, much: true, less: COVER.more },
  genre: { grow: GENRE.grow, white: false, rim: RIM, lifts: true, much: true },
  /** A large picture of a row (best.tsx). It gets longer by BEST.more */
  best: { grow: 1 + BEST.more / BEST.high, white: false, rim: RIM, lifts: true, much: true },
  // The page of a title (prototype/title/tv.css). Each TV has its own way to show what is chosen: an Apple TV lifts it and turns it white, an Android TV makes it lighter and draws a frame around it. Pictures lift on both
  act: { ...own(1.04, 1.02), by: DROID ? 4 : 6 }, knob: own(1.14, 1.06), pick: own(1.06, 1.03), card: own(1.04, 1.02),
  item: DROID ? { grow: 1, white: false, on: LIGHT, rim: `inset 0 0 0 ${pt(3)}px #fff`, quick: true } : { grow: 1, white: true, rim: `0 ${pt(8)}px ${pt(18)}px ${pt(-8)}px rgba(0,0,0,.55)`, quick: true },
  say: { grow: 1, white: false, on: 'rgba(255,255,255,.16)', rim: `0 0 0 ${pt(3)}px #fff`, quick: true },
  still2: { grow: 1.07, white: false, rim: RIM, quick: true, lifts: true }, face: { grow: /* The ring comes on top of that, and the name stands right under it */ DROID ? 1.08 : 1.154, white: false, rim: RIM, quick: true, lifts: true, much: true }, every: { grow: DROID ? 1.08 : 1.154, white: !DROID, on: DROID ? LIGHT : undefined, rim: AROUND, quick: true }, work: { grow: 1.09, white: false, rim: RIM, quick: true, lifts: true },
  /** A picture that grows by an eighth, whatever its size is */
  scene: { grow: DROID ? 1.06 : 1.125, white: false, rim: RIM, quick: true, lifts: true, much: true },
  /** They lie on a pale plate (Plate.tsx), and that says what is chosen */
  plate: { grow: 1.05, white: false, rim: undefined, quick: true }, /** The story at the end of a title's page, a little more, as Apple has it */ story: { grow: 1.07, white: false, rim: undefined, quick: true },
  /** Draws what is chosen itself */
  own: { grow: 1, white: false, rim: undefined },
} satisfies Record<string, Look>;

export interface SpotProps {
  look: keyof typeof LOOKS;
  round: number;
  onPress: () => void;
  /** It answers when the key goes down, not when it comes up again: for what one presses several times in a row */
  soon?: boolean;
  /** Press and hold: more for the same thing. `hold` says what, for a screen reader */
  onHold?: () => void;
  hold?: string;
  label: string;
  hint?: string;
  role?: AccessibilityRole;
  state?: AccessibilityState;
  value?: AccessibilityValue;
  /** The page or the sheet begins here */
  first?: boolean;
  disabled?: boolean;
  /** Nobody can see it now, so it can't be chosen. An Apple TV knows that by itself, an Android TV would put the focus on it */
  hidden?: boolean;
  /** Whether the focus can find it now. Without a word it always can */
  reach?: boolean;
  /** Down from it is this. Only for an Android TV */
  down?: unknown;
  /** What it lies on while it isn't chosen, and the soft edge of that */
  ground?: string;
  edge?: string;
  /** It lies on a picture and is made of glass, until it is chosen. Only where there is glass: useGlass() in Clear.tsx */
  glass?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  /** What the key with play and pause on it does here */
  onPlay?: () => void;
  /** Left or right was pressed and nothing is there */
  onEdge?: (way: number) => void;
  /** Of the place it takes. It never changes, so nothing around it moves */
  style?: StyleProp<ViewStyle>;
  /** Of what is in it and grows */
  inner?: StyleProp<ViewStyle>;
  /** It belongs to what has the focus, but doesn't grow: the name under a cover */
  under?: ReactNode | ((on: boolean) => ReactNode);
  /** It lies on it, but doesn't grow with it */
  above?: (on: boolean) => ReactNode;
  /** The title whose page OK leads to. While the focus rests here, that page gets ready */
  opens?: string;
  /** The focus rests here, so what OK leads to can get ready */
  near?: () => void;
  children: ReactNode | ((on: boolean) => ReactNode);
  ref?: Ref<ComponentRef<typeof View>>;
}

/** How long something takes to be chosen: its size, its rim, and what moves with it. */
const LIFT = 320, QUICK = 240, SNAPS = DROID ? 180 : 100, /** A button lets go more slowly than it is taken */ SLACK = DROID ? 180 : 300, OVER = cubicBezier(0.2, 0.9, 0.25, 1.12);
/** Its white goes quicker than it comes: the words on it are white again at once. */
const PALES = 70;
/** Most of it at once and the rest slowly: the words on a button are white again before its white has quite gone. */
const FALLS = cubicBezier(0.1, 0.8, 0.2, 1);
/** What belongs to something that can be chosen but doesn't grow, like the name under a cover: it makes room, in the same time and on the same way. by: in points of the drawing. */
export function Lower({ on, by, x = 0, quick, style, children }: { on: boolean; by: number; /** And so far to the right */ x?: number; quick?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const calm = useCalm(), here = !(calm && quick);
  return <Goes on={on} x={here ? pt(x) : 0} y={here ? pt(by) : 0} ms={quick ? QUICK : LIFT} style={style}>{children}</Goes>;
}
/** So long the focus rests on something before its page gets ready. Who only passes by asks for nothing. */
const RESTS = 250;

/** Up from everything in it is this. Only for an Android TV: there somebody would get to whatever lies nearest over them. */
export const Upward = createContext<unknown>(null);
/**
 * Everything on the TV that can be chosen. One thing is at any time: it is lifted, and white or with a white rim, and nothing else on the screen is.
 * The TV's own focus engine moves it, so every remote, every keyboard and VoiceOver work alike.
 */
export function Spot({ look, round, onPress, soon, onHold, hold, label, hint, role = 'button', state, value, first, hidden, reach = true, down: below, disabled = hidden, ground, edge, glass, onFocus, onBlur, onPlay, onEdge, style, inner, under, above, opens, near, children, ref }: SpotProps) {
  const calm = useCalm(), going = useGoing(), { grow: grows, white, rim, on: lit, quick, snap, lifts = false, much, less = 0, by, pale, turns } = LOOKS[look] as Look, wide = useRef(0), /* Less motion: what is chosen only changes its colour */ grow = (quick || snap) && calm ? 1 : by && wide.current ? 1 + pt(by) / wide.current : grows, /* Its white is a little larger than itself */ sheeted = look === 'row' || look === 'hit', [on, setOn] = useState(false), [down, setDown] = useState(false), sheet = useSheet(), room = useContext(InRoom), own = useRef<ComponentRef<typeof View>>(null), line = useLine(own), plays = useRef(onPlay), edges = useRef(onEdge);
  plays.current = onPlay; edges.current = onEdge;
  // The same function for as long as the ref is the same. A new one every time says "gone" and "here" with each drawing, and who keeps the place in a state never comes to rest
  const hand = useCallback((v: ComponentRef<typeof View> | null) => { own.current = v; if (typeof ref === 'function') ref(v); else if (ref) ref.current = v; }, [ref]);
  // The mark takes the focus back every time the view is laid out again, from whatever has it by then. So it goes as soon as it did its work
  const [marked, mark] = useState(!!first && !isPlaying() && !room?.held && !frame.taken()), before = useRef(first);
  useEffect(() => { if (first && !before.current) frame.begin(own.current, room, sheet); before.current = first; }, [first]);
  useEffect(() => { if (first) frame.begin(own.current, room, sheet); else frame.stands(own.current, room, sheet); const v = own.current; return () => { if (v) { gone.add(v); frame.left(v, room); } }; }, []);
  const upTo = useContext(Upward);
  // A title in a row opens out of it, so what opens it has to know the row (large.tsx)
  const among = useContext(InAmong), host = useContext(InHost);
  useEffect(() => { const v = own.current; if (!among || !opens) return; among.put(opens, v); return () => among.drop(opens, v); }, [among, opens]);
  const does = (f: (() => void) | undefined) => (f && among && host && opens ? () => { from.now = { id: opens, among, host, room }; try { f(); } finally { from.now = null; } } : f), press = does(onPress)!, held = does(onHold), /* It has already answered this press */ did = useRef(false);
  const /* It has nothing to draw, so the focus costs nothing */ bare = look === 'own' && children === null && !under && !above && !opens && !near, /* It has the focus, but shows it only then */ shows = useRef<ReturnType<typeof setTimeout>>(undefined), calms = () => { clearTimeout(shows.current); shows.current = undefined; }, focus = () => { const later = waitsFor(own.current), /* In an app that was built before modules/lift could wait, what the TV lifts itself is up at once, and its words go with it */ wait = bare || (lifted && !LIFT_WAITS) ? 0 : later; calms(); if (wait) shows.current = setTimeout(() => { shows.current = undefined; setOn(true); }, wait); else if (!bare) setOn(true); moved(own.current, marked); if (marked) mark(false); last.kick = (x) => { if (x) edges.current?.(x); }; last.view = own.current; last.play = () => plays.current?.(); if (!plays.current) last.play = null; frame.at(own.current, room, sheet); line.at(); onFocus?.(); };
  useEffect(() => {
    if (!on || !opens) return;
    const n = setTimeout(() => { void pageReady(opens); }, RESTS);
    return () => { clearTimeout(n); notNow(opens); };
  }, [on, opens]);
  useEffect(() => { if (!on || !near) return; const n = setTimeout(near, RESTS); return () => clearTimeout(n); }, [on]);
  useEffect(() => calms, []);
  const blur = () => { calms(); if (!bare) setOn(false); setDown(false); did.current = false; onBlur?.(); };
  const draw = (x: ReactNode | ((on: boolean) => ReactNode)) => (typeof x === 'function' ? x(on) : x);
  const lifted = LIFTS && lifts;
  return (
    <Pressable
      ref={hand} onPress={going ? undefined : soon ? () => { if (!did.current) press(); did.current = false; } : press} onLongPress={going ? undefined : held} delayLongPress={450} disabled={disabled} focusable={reach && !(hidden && DROID)} isTVSelectable={reach} nextFocusDown={below ? findNodeHandle(below as never) ?? undefined : undefined} nextFocusUp={upTo ? findNodeHandle(upTo as never) ?? undefined : undefined} hasTVPreferredFocus={marked} onFocus={focus} onBlur={blur} onPressIn={() => { heard(); if (shows.current) { calms(); setOn(true); } setDown(true); if (soon && !going) { did.current = true; press(); } }} onPressOut={() => setDown(false)}
      tvParallaxProperties={{ enabled: false }} accessible accessibilityRole={role} accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled: !!disabled, ...state }} accessibilityValue={value}
      accessibilityActions={[{ name: 'activate' }, ...(onHold ? [{ name: 'longpress' as const, label: hold ?? 'More' }] : [])]} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'longpress') held?.(); else if (!disabled) press(); }}
      // No zIndex for what is chosen: a new order takes the view out and puts it back, and that ends the way of a key that is held down
      style={style} onLayout={by ? (e) => { wide.current = e.nativeEvent.layout.width; } : undefined}
    >
      {lifted ? <Lift on={on} even={!much} less={pt(less)} grow={grow} round={round} ring={rim ?? ''} pressed={down} ms={LIFT} style={inner}><Chosen value={false}>{draw(children)}</Chosen>{above?.(on)}</Lift> : <Animated.View collapsable={false} style={[inner, {
        borderRadius: round, backgroundColor: on && white ? (pale ?? (look === 'button' ? PALE : '#ffffff')) : (on && lit) || (ground ?? 'transparent'), boxShadow: on ? undefined : edge, transform: [{ scale: down ? (on ? grow : 1) * 0.96 : on ? grow : 1 }],
        ...(calm ? {} : { transitionProperty: ['transform', 'backgroundColor'], transitionDuration: turns ? turns[on ? 0 : 1] : [down ? 90 : snap ? (on ? SNAPS : SLACK) : quick ? QUICK : LIFT, snap && !DROID ? (on ? 50 : SLACK) : on ? 140 : PALES], transitionTimingFunction: [snap ? (DROID ? OVER : FALLS) : SNAP, snap && !DROID ? FALLS : 'ease'] }),
      }]}>
        {glass && <ClearHere bare round={round / pt(1)} seen={!(on && white)} ms={140} />}
        {/* The rim and the shadow come and go with the white, and grow with the thing itself. They are only drawn for the one that is chosen */}
        {on && rim && <Animated.View pointerEvents="none" entering={calm ? undefined : FadeIn.duration(140)} exiting={calm ? undefined : FadeOut.duration(white ? PALES : 140)} style={sheeted ? { position: 'absolute', left: pt(-3), right: pt(-3), top: pt(-3), bottom: pt(-3), borderRadius: round + pt(3), backgroundColor: '#fff', boxShadow: rim } : { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: round, boxShadow: rim }} />}
        <Chosen value={on && white}>{draw(children)}</Chosen>
      </Animated.View>}
      {!lifted && above?.(on)}
      {under !== undefined && (lifted ? <Under>{draw(under)}</Under> : draw(under))}
    </Pressable>
  );
}
