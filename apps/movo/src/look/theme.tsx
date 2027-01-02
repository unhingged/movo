import { createContext, useContext, type ReactNode } from 'react';
import { Platform, useColorScheme, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEVICE } from '../api/device';
import { COLOURS, type Colours } from './colours';
import { across } from './shelf';
import { SIZE } from './size';

const Raised = createContext(false), Dark = createContext(false), Own = createContext<Partial<Colours> | null>(null);
/** Some colours are others in here: white words on a picture, cards that pick up the light of a poster. Give it an object that stays the same. */
export const Tinted = ({ by, children }: { by: Partial<Colours> | null; children: ReactNode }) => <Own value={by}>{children}</Own>;
/** Around a sheet or an alert: in the dark, what lies on top is lighter. */
export const OnTop = ({ children }: { children: ReactNode }) => <Raised value>{children}</Raised>;
/** Around something that is always dark, such as the player and a screen with a picture behind it. */
export const InTheDark = ({ children }: { children: ReactNode }) => <Dark value>{children}</Dark>;

/** The colours for this screen, light or dark: const c = useColours(); … color: c.label2 */
export function useColours(): Colours {
  const scheme = useColorScheme(), top = useContext(Raised), forced = useContext(Dark), own = useContext(Own);
  if (DEVICE.tv) return COLOURS.tv;
  const c = scheme === 'dark' || forced ? (top ? COLOURS.darkSheet : COLOURS.dark) : COLOURS.light;
  return own ? { ...c, ...own } : c;
}
export const useDark = () => { const scheme = useColorScheme(), forced = useContext(Dark); return DEVICE.tv || forced || scheme === 'dark'; };

/** With very large text things that stood side by side go under each other. */
export const useLarge = () => useWindowDimensions().fontScale >= 1.5;
/** A tablet with room for its own arrangement. With very large text it gets the phone's, one thing under the other. Both are always asked: a window changes its size while the app is open. */
export function useRoomy() { const pad = usePad(), large = useLarge(); return pad && !large; }
/** How much of the window the list at the side of a tablet covers. The layout of the pages in the tabs says it. */
export const Side = createContext(0);
/** From the side list to the words of a page on a tablet. */
export const RIM_PAD = 32;
/** The room a page has: the window, without that list. Whoever computes with a width takes this one. */
/** A picture that leads a page is as high as the phone allows. The drawing has one iPhone, 874 high, and one Android phone, 740 high: `iphone` and `android` are its numbers for them, and an Android phone in between gets one in between. */
export const useHeights = () => { const { height } = useWindowDimensions(), k = Platform.OS === 'android' ? Math.max(0, Math.min(1, (height - 740) / 134)) : 1; return (iphone: number, android: number) => Math.round(android + (iphone - android) * k); };
export const usePane = () => { const { width, height } = useWindowDimensions(), side = useContext(Side); return { width: width - side, height }; };
/** A tablet, or a phone app in a wide window. */
export function useWide() { const beside = useContext(Side) > 0; return usePane().width >= 700 || beside; }
/** A tablet, and not a phone that lies down: that one is as wide, but has no height to give away. */
export function usePad() { const { height } = useWindowDimensions(), beside = useContext(Side) > 0; return useWide() && (beside || height >= 500); }
/** How wide a cover on a shelf is, and on a phone somebody's picture too, so one grid goes through the page. A row with fewer and larger ones on purpose has a number of its own. */
export function useCover() { const { width } = usePane(), wide = useWide(), large = useLarge(); return DEVICE.tv ? SIZE.shelf : large ? 190 : wide ? 148 : across(width, SIZE.edge + 4, SIZE.gap); }
/** Whether two columns fit next to each other. */
export function useBeside() { const pad = usePad(); return usePane().width >= (pad ? 900 : 700); }
/** From the side of a page to its text: SIZE.edge, and on a phone that lies down also what its camera takes. Both sides get the same, whichever way it lies. Whoever goes back out to the side of the screen takes this one too. */
export function useEdge() { const { width, height } = useWindowDimensions(), { left, right } = useSafeAreaInsets(), beside = useContext(Side) > 0; return beside ? RIM_PAD : !DEVICE.tv && width > height && height < 500 ? SIZE.edge + Math.max(left, right) : SIZE.edge; }
/** Everything that lies on a picture is white, more or less. */
export const OVER: Partial<Colours> = { label: '#ffffff', label2: 'rgba(255,255,255,.88)', label3: 'rgba(255,255,255,.6)', card: 'rgba(255,255,255,.14)', sep: 'rgba(255,255,255,.2)', fill: 'rgba(255,255,255,.2)', fill2: 'rgba(255,255,255,.3)', key: '#ffffff', key2: '#ffffff', ready: '#6fdc9b', run: '#9ac8ff', need: '#ffc27c', fail: '#ffa69c' };
/** Somebody asked their device for less movement: nothing slides or grows, it only fades. */
export const useCalm = useReducedMotion;
