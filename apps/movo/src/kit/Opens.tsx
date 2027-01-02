import { Link, useNavigation, usePreventZoomTransitionDismissal, useRouter, type Href } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEVICE } from '../api/device';
import { Side, usePad } from '../look';
import { padBar } from './bar';
import { Away, GoesBack, Grown, Grows, Stands } from './grow';
import { cover, once } from './opening';

/** The device lets a page grow out of what was pressed, and back into it: iPhones and iPads from iOS 18 on. Below that, and on Android, a page comes as every other does. */
export const GROWS = Platform.OS === 'ios' && !DEVICE.tv && parseInt(String(Platform.Version), 10) >= 18;
/** Where the picture is: in its place, on its way into the page, or its page is open and the next way is the one back. Null: nothing here can grow. */
type Way = 'rests' | 'in' | 'back';
const DROID = Platform.OS === 'android' && !DEVICE.tv;
const Growing = createContext<Way | null>(null);
/** What the pile of pages says about its movements. */
interface Moves { addListener: (what: 'transitionEnd', then: (e: { data: { closing: boolean } }) => void) => () => void }
/** The page stands by then. */
const STANDS = 700;

/**
 * Something that opens a page, and has a picture of what is on it: the picture grows into the page, and coming back the page goes into the picture again (the iPhone's own zoom, through expo-router).
 * With "Reduce Motion" the device only fades, by itself.
 * What is pressed calls `open`, and <Lifts> goes around the picture, once. before: what else happens with the press.
 */
export function Opens({ to, before, children }: { to: Href; before?: () => void; children: (open: () => void) => ReactNode }) {
  return GROWS ? <Link asChild push href={to}><Pressed before={before}>{children}</Pressed></Link> : DROID ? <Grows to={to} before={before}>{children}</Grows> : <Plain to={to} before={before}>{children}</Plain>;
}
/** The link gives it onPress, and nothing else of what it gives is wanted: a cover stays a button for a screen reader. */
function Pressed({ onPress, before, children }: { onPress?: () => void; before?: () => void; children: (open: () => void) => ReactNode }) {
  const page = useNavigation(), [went, go] = useState(0), [way, turn] = useState<Way>('rests');
  useEffect(() => {
    if (!went) return;
    // A press that led nowhere, because another page was already coming, leaves everything as it is
    const n = setTimeout(() => turn(page.isFocused() ? 'rests' : 'back'), STANDS);
    // Our own Back button makes the list the page again before anything moves, the device's own only afterwards. So it is the end of the movement that counts, and the picture is in its place
    const off = (page as unknown as Moves).addListener('transitionEnd', (e) => { if (!e.data.closing) { clearTimeout(n); turn('rests'); } });
    return () => { clearTimeout(n); off(); };
  }, [went, page]);
  return <Growing value={way}>{children(once(() => { before?.(); turn('in'); go((n) => n + 1); onPress?.(); }))}</Growing>;
}
function Plain({ to, before, children }: { to: Href; before?: () => void; children: (open: () => void) => ReactNode }) {
  const router = useRouter();
  return children(once(() => { before?.(); router.push(to); }));
}

/**
 * The picture that grows into the page, inside an <Opens>: one Poster, or one view with its own colour and corners, so the device can carry both over.
 * shape: its width by its height, for a cover 2 to 3, for a round face 1. On the way back it covers the whole page, so nothing of its ground shows below it. { high }: it lies at the top of the page already, as wide as that is beside the side list and so high, and stays where it is.
 */
export function Lifts({ shape = 2 / 3, children }: { shape?: number | { high: number }; children: ReactNode }) { return useContext(Growing) ? <Lifted shape={shape}>{children}</Lifted> : !DROID ? children : typeof shape === 'number' ? <Grown>{children}</Grown> : <Stands>{children}</Stands>; }
function Lifted({ shape, children }: { shape: number | { high: number }; children: ReactNode }) {
  // The whole window, because a tablet's side list lies over the page. A cover only for the way back: on the way in it would be wider than the page, and stand out on both sides
  const { width, height } = useWindowDimensions(), side = useContext(Side), back = useContext(Growing) === 'back';
  return <Link.AppleZoom alignmentRect={typeof shape === 'object' ? { x: side, y: 0, width: width - side, height: shape.high } : back ? cover(shape, width, height) : undefined}><Bare>{children}</Bare></Link.AppleZoom>;
}
/** What lies on the picture and must not grow with it: a label, a bar, a tick. It stands beside <Lifts>, both in one view of the picture's size. It goes with the press, and is there again once the picture is back in its place. */
export function Stays({ children }: { children: ReactNode }) {
  const way = useContext(Growing), away = useContext(Away) || way === 'in' || way === 'back';
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: away ? 0 : 1, transitionProperty: 'opacity', transitionDuration: away ? 90 : 200 }]}>{children}</Animated.View>;
}
/** The link wants to give its child a style, and a picture has its own. */
const Bare = ({ children }: { children?: ReactNode }) => children;

/**
 * How a finger takes a page back that grew out of a picture (iPhone and iPad), as in the Apple TV app. In every way the page follows the finger, and comes back whole when it is let go too early or pushed back:
 * - from the left edge to the right. A row under the finger that was moved along goes back first, only from the very edge the page closes anyway,
 * - down, beginning in the bar at the top, also on one of its buttons: at any speed,
 * - down, beginning anywhere on the page while it is at its top: when the finger rested a moment before it moved, or is quick from its beginning. Any other pull stretches the picture (kit/Stretch.tsx), and goes on doing so until the finger is lifted: however long it stays, however quick it gets.
 * A part of its own, because it is drawn again with every change of the bar, and a page that does both never comes to an end.
 */
export function Closes({ only }: { /** rim: from the left only at the very edge. none: not at all */ only?: 'rim' | 'none' } = {}) { return DROID ? <GoesBack /> : <ByFinger only={only} />; }
function ByFinger({ only }: { only?: 'rim' | 'none' }) {
  // expo-router 58.1.2 only hears it once the page is there, and doesn't ask again: said a step later, it arrives. Nothing is drawn in between
  const [there, setThere] = useState(false), side = useContext(Side), bar = useBar(), at = { maxX: side + (only === 'rim' ? RIM : EDGE), rim: side || RIM, maxY: bar + 10, ...PULL };
  useLayoutEffect(() => setThere(true), []);
  usePreventZoomTransitionDismissal(there ? { unstable_dismissalBoundsRect: only === 'none' ? NOWHERE : at } : undefined);
  return null;
}
/** Down to where the bar reaches: the device's own on an iPhone, the one of kit/Pad.tsx on an iPad. The device counts a pull from the 10 points on that it needs to be sure of one. */
function useBar() { const own = useHeaderHeight(), { top } = useSafeAreaInsets(); return usePad() ? padBar(top) : own; }
/** A finger that begins up to 44 from the edge, on a tablet from the side list, however quick it is and however far it has come when the device asks. Not everywhere, or a row that stands at its start would close the page. What a finger may do is ours, in patches/. */
const EDGE = 44;
/** The same for a finger that begins up to 16 from it. So near the edge of the screen the page closes also when a row under the finger was moved along, further in the row goes back first. Beside a tablet's side list it always does: there is no edge there, and the two would race each other. */
const RIM = 16;
/**
 * What closes a page from anywhere at its top, as in the Apple TV app. Changing it needs new code only, no new build.
 * quick: so quick a finger is, in points a second. Measured on an iPhone, a slow pull goes at about 600, a quick one at 1,200 and more.
 * rests: or it rested so many seconds first, then it closes at any speed. still: it moved less than so many points meanwhile. With more than that, a slow pull with a soft start would count as rested too.
 * within: so many seconds after it left its place it's clear what the finger wants, and nothing changes that any more. Quick ones show it within 0.1, one that rested has to have gone 10 points after half of it. kit/pull.test.ts tries them all.
 */
const PULL = { quick: 700, rests: 0.15, still: 5, within: 0.12 };
/** No finger is ever that quick, and none rests that long. Without these two, every pull down would close the page. */
const NOWHERE = { maxX: 0, maxY: 0, quick: 1e6, rests: 1e6, within: 0 };
