import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { END, LINE } from './focus';
import { Way } from './Way';

/** What stands in one line, so that Down from far at the right still finds it. */
class Row { all = new Map<object, () => unknown>(); at: (() => void) | null = null }
const Here = createContext<Row | null>(null);
/** It stands in a column at the right, so Left leads out of it */
export const Beside = createContext(false);
export function useLine(view: RefObject<unknown>) {
  const row = useContext(Here), key = useRef({}).current;
  row?.all.set(key, () => view.current);
  return { at: () => row?.at?.() };
}

/**
 * A line of things to choose that doesn't fill the page. The TV only looks straight up and down, so whoever comes from further right would pass it.
 * The empty rest of the line leads to its last one. `block`: it is the thing that comes to a calm place when the focus is in it. `full`: there is no rest, as in every line of a grid but the last.
 */
export function Line({ children, style, block = true, full = false, gap, align = 'center' }: { children: ReactNode; style?: StyleProp<ViewStyle>; block?: boolean; full?: boolean; gap?: number; align?: 'center' | 'flex-start' }) {
  const beside = useContext(Beside), row = useMemo(() => new Row(), []), [from, setFrom] = useState(0), [end, setEnd] = useState<unknown>(null);
  const find = () => { let far = -1, last: unknown = null; const l = [...row.all.values()].map((f) => f()).filter(Boolean) as { measureLayout?: unknown; measureInWindow: (f: (x: number, y: number, w: number, h: number) => void) => void }[]; l.forEach((v, i) => v.measureInWindow((x, _y, w) => { if (x + w > far) { far = x + w; last = v; } if (i === l.length - 1) setEnd((was: unknown) => (was === last ? was : last)); })); };
  row.at = full ? null : find;
  useEffect(() => { if (!full) requestAnimationFrame(find); }, [full]);
  return (
    <Here value={row}>
      <View collapsable={false} {...(beside ? END : LINE)} {...(block ? { scrollSnapAlign: 'center' as const } : {})} style={style}>
        <View onLayout={(e) => { setFrom(e.nativeEvent.layout.x + e.nativeEvent.layout.width); if (!full) requestAnimationFrame(find); }} style={{ flexDirection: 'row', alignItems: align, alignSelf: 'flex-start', gap }}>{children}</View>
        {!full && <Way to={end} style={{ position: 'absolute', left: from, right: 0, top: 0, bottom: 0 }} />}
      </View>
    </Here>
  );
}

/** Things under each other that don't fill the height there is. The empty rest below leads to the lowest one: whoever comes from the side would find nothing there. An Android TV finds it without that. */
export function Rest({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const row = useMemo(() => new Row(), []), box = useRef<ComponentRef<typeof View>>(null), [end, setEnd] = useState<unknown>(null), [from, setFrom] = useState(0);
  const find = () => box.current?.measureInWindow((_bx, begins) => {
    let low = -1, last: unknown = null;
    const l = [...row.all.values()].map((f) => f()).filter(Boolean) as { measureInWindow: (f: (x: number, y: number, w: number, h: number) => void) => void }[];
    if (!l.length) setEnd(null);
    l.forEach((v, i) => v.measureInWindow((_x, y, _w, h) => { if (y + h > low) { low = y + h; last = v; } if (i === l.length - 1) { setFrom(Math.round(low - begins) + 1); setEnd((was: unknown) => (was === last ? was : last)); } }));
  });
  row.at = find;
  return (
    <Here value={row}>
      <View ref={box} collapsable={false} style={{ flexGrow: 1 }}>
        <Beside value><View onLayout={() => requestAnimationFrame(find)} style={style}>{children}</View></Beside>
        {Platform.OS !== 'android' && <Way to={end} style={{ position: 'absolute', left: 0, right: 0, top: from, bottom: 0 }} />}
      </View>
    </Here>
  );
}
