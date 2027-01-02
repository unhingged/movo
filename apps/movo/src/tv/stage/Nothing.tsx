import { LinearGradient } from 'expo-linear-gradient';
import { useContext, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { TVFocusGuideView, View } from 'react-native';
import { useWall } from '@/kit/Empty';
import { Film, placesOf, Ring } from '@/kit/Room';
import { veil } from '@/look';
import { InRoom } from './keep';
import { HIGH, pt, SIDE, WIDE } from './pt';
import { Room } from './Room';
import { EMPTY, LIBRARY } from './sizes';
import { Title, W } from './W';

const NONE: string[] = [];
const useCovers = () => { const of = useWall()?.map((x) => x.id).join(' ') ?? ''; return useMemo(() => placesOf(of ? of.split(' ') : NONE), [of]); };
/** How high each of the two rings is. The words between them are as high as they are */
const RING = 187, /** What the covers go out into: the soft ground (lights.ts), about as it is there */ INTO = '#2e2e2d';

/** A page with nothing on it: the round room of covers fills the screen, with the words in its middle. grey: in the library a colourful cover could pass for one of yours. */
export function Round({ head, deep, grey, title, children, action }: { /** The name of the page, on one that lies over another */ head?: string; deep?: boolean; grey?: boolean; title: string; children: string; action: ReactNode }) {
  const ids = useCovers(), ring = (low: boolean) => <View needsOffscreenAlphaCompositing style={{ height: pt(RING), opacity: deep && !low ? 0.5 : 1 }}><Ring ids={ids} low={low} high={pt(RING)} width={pt(WIDE)} grey={grey} unit={pt(1)} into={INTO} />{/* With one line of words the covers reach further down than the ring does, so its shade goes on to the edge of the screen */}{low && <LinearGradient pointerEvents="none" colors={[veil(INTO, 0), INTO, INTO]} locations={[0, 0.6, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: pt(-60), height: pt(150) }} />}</View>;
  return (
    <Room full deep={deep} title={head}>
      <View style={{ flex: 1, justifyContent: 'center' }}>{ring(false)}<Words title={title} text={children} action={action} />{ring(true)}</View>
    </Room>
  );
}
function Words({ title, text, action, most = EMPTY.wide }: { title: string; text: string; action?: ReactNode; most?: number }) {
  return (
    <View style={{ alignItems: 'center', zIndex: 1 }}>
      <Said title={title} most={most}>{text}</Said>
      {action && <View style={{ marginTop: pt(20) }}>{action}</View>}
    </View>
  );
}
/** The two lines an empty place says. */
const Said = ({ title, most, children }: { title: string; most: number; children: string }) => <><Title size={EMPTY.title[0]} high={EMPTY.title[1]} tight={-0.026} accessibilityRole="header" style={{ textAlign: 'center', maxWidth: pt(700) }}>{title}</Title><Even size={EMPTY.text[0]} high={EMPTY.text[1]} most={most} top={EMPTY.between}>{children}</Even></>;
/** Lines of about the same length, as a browser balances them: as narrow as they can be without needing one line more. A letter is about half as wide as it is high. */
export function Even({ children, size, high, most, top = 8 }: { children: string; size: number; high: number; most: number; top?: number }) {
  const long = children.length * size * 0.45, rows = Math.ceil(long / most), [more, setMore] = useState(0.88), width = rows > 1 ? Math.min(most, (long / rows) * more) : most;
  return <W size={size} high={high} tone="label2" center style={{ width: pt(width), marginTop: pt(top) }} onTextLayout={(e) => { if (rows > 1 && e.nativeEvent.lines.length > rows && width < most) setMore((x) => x + 0.03); }}>{children}</W>;
}

/** The lines of colour, drawn in points of the drawing and then as large as the TV needs them. */
const Lines = ({ wide, high, short }: { wide: number; high: number; short?: boolean }) => { const ids = useCovers(); return <View style={{ width: pt(wide), height: pt(high), alignItems: 'center', justifyContent: 'center' }}><View style={{ width: wide, height: high, transform: [{ scale: pt(1) }] }}><Film ids={ids} high={high} width={wide} short={short} into={INTO} /></View></View>; };
/** The same as Round for a part of a page: nothing is on its way. */
export const Reel = ({ title, children, wide }: { title: string; children: string; wide: number }) => <View style={{ alignItems: 'center', paddingBottom: pt(20), gap: pt(22) }}><Lines wide={wide} high={150} /><Words title={title} text={children} most={400} /></View>;
/** Nothing fits a filter or a search. People meet this many times a day, so it is small and stands still. */
export function Strip({ title, children, action }: { title: string; children: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingTop: pt(40), paddingBottom: pt(48) }}>
      <Lines wide={340} high={60} short />
      <View style={{ height: pt(18) }} />
      <Said title={title} most={432}>{children}</Said>
      {action && <View style={{ marginTop: pt(16) }}>{action}</View>}
    </View>
  );
}
/** Nothing stands beside the list of the library. Two lines where the Apple TV app has them, in the middle of what is free, and under them what one can do. However long the text is, the first line stays where it is. above: so far down the page this begins, in points of the drawing. */
export function Plain({ above, title, children, action, busy }: { above: number; title: string; children: string; action: ReactNode; /** Another answer is on its way */ busy?: boolean }) {
  const L = LIBRARY;
  return (
    // As high as the screen, so Right from any entry of the list gets to the button
    <TVFocusGuideView autoFocus style={{ marginLeft: pt(L.from) - SIDE, marginRight: -SIDE, height: pt(HIGH - above), paddingTop: pt(L.empty.top - above), alignItems: 'center', opacity: busy ? 0.3 : 1 }}>
      <Said title={title} most={L.empty.wide}>{children}</Said>
      <View style={{ marginTop: pt(EMPTY.between) }}>{action}</View>
    </TVFocusGuideView>
  );
}
/** The same two lines on any other page, for what couldn't come: in its middle, and as far down as in the library, whatever stands over them there. */
export function Told({ title, children, action }: { title: string; children: string; action: ReactNode }) {
  const room = useContext(InRoom), box = useRef<ComponentRef<typeof View>>(null), [above, setAbove] = useState<number>();
  // In the page, not on the screen: a page that comes isn't at its place yet
  useLayoutEffect(() => { if (room?.box) box.current?.measureLayout(room.box, (_x, y) => setAbove(Math.max(0, y))); else setAbove(0); }, []);
  return (
    <View ref={box} collapsable={false}>
      {/* It goes down to the lower edge, so the button is found from everywhere */}
      <TVFocusGuideView autoFocus style={{ minHeight: pt(HIGH - 56) - (above ?? 0), paddingTop: Math.max(pt(24), pt(LIBRARY.empty.top) - (above ?? 0)), alignItems: 'center', opacity: above === undefined ? 0 : 1 }}>
        <Said title={title} most={LIBRARY.empty.wide}>{children}</Said>
        <View style={{ marginTop: pt(EMPTY.between), flexDirection: 'row', gap: pt(16) }}>{action}</View>
      </TVFocusGuideView>
    </View>
  );
}
