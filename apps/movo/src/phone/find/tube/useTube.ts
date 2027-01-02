import { useIsFocused, useNavigation } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { AccessibilityInfo, BackHandler, Dimensions, TurboModuleRegistry, type View } from 'react-native';
import { DROID } from '@/kit/Droid';
import type { Scroller } from '@/kit/props';
import { useCalm } from '@/look';
import { trailing } from '@/player/trailing';

/** The trailer of a page: whether it is open, and whether it fills the screen. It lives with the page, so a page that was left never starts to play by itself. */
export interface Tube {
  /** A new one with every press */
  n: number; on: boolean; full: boolean;
  /** Which one was chosen. Null: the trailer of the page */
  key: string | null;
  /** from: the button that opened it, when it isn't always the same one */
  open: (key?: string, from?: ComponentRef<typeof View> | null) => void; close: () => void; fill: (to: boolean) => void;
  /** The button it was opened with: a screen reader goes back there */
  from: RefObject<ComponentRef<typeof View> | null>;
}
/** An app that was built before trailers has no web view, and the package stops the whole app when it is asked for there. */
const HAS = !!TurboModuleRegistry.get('RNCWebViewModule');
const Of = createContext<Tube | null>(null);
export const Tubed = Of.Provider;
/** Null: this page has no place for one, or this app can't show it, and then a trailer opens outside. */
export const useTube = () => { const tube = useContext(Of); return HAS ? tube : null; };

/** A screen reader goes to what matters now, once it stands. */
export const goTo = (at: RefObject<ComponentRef<typeof View> | null>, ms = 340) => { const t = setTimeout(() => { if (at.current) AccessibilityInfo.sendAccessibilityEvent(at.current as never, 'focus'); }, ms); return () => clearTimeout(t); };

let later: ReturnType<typeof setTimeout> | undefined;
interface Root { setOptions: (o: object) => void }
/** The picture lies across, and the clock and the lines of the system go. Afterwards the phone turns as it is held again, beginning with how it was. */
function across(root: Root | undefined) {
  const { width, height } = Dimensions.get('window'), stood = height > width;
  clearTimeout(later);
  root?.setOptions({ orientation: 'landscape', statusBarHidden: true, autoHideHomeIndicator: true, ...(DROID ? { navigationBarHidden: true } : {}) });
  return () => {
    root?.setOptions({ orientation: stood ? 'portrait_up' : 'default', statusBarHidden: false, autoHideHomeIndicator: false, ...(DROID ? { navigationBarHidden: false } : {}) });
    if (stood) later = setTimeout(() => root?.setOptions({ orientation: 'default' }), 800);
  };
}

/** For the page. list: what scrolls in it. */
export function useTrailer(list: RefObject<Scroller | null>): Tube {
  const nav = useNavigation(), here = useIsFocused(), calm = useCalm(), [s, put] = useState({ n: 0, on: false, full: false, key: null as string | null }), from = useRef<ComponentRef<typeof View>>(null);
  // It may only begin where it can be seen, so the page goes to its top
  const open = useCallback((key?: string, button?: ComponentRef<typeof View> | null) => { if (button) from.current = button; list.current?.scrollTo({ y: 0, animated: !calm }); put((was) => ({ n: was.n + 1, on: true, full: false, key: key ?? null })); }, [list, calm]);
  const close = useCallback(() => put((was) => (was.on ? { ...was, on: false, full: false } : was)), []);
  const fill = useCallback((full: boolean) => { if (full) list.current?.scrollTo({ y: 0, animated: false }); put((was) => (was.on && was.full !== full ? { ...was, full } : was)); }, [list]);
  useEffect(() => { if (!here) close(); }, [here, close]);
  useEffect(() => { trailing.set({ on: s.on, full: s.full }); }, [s.on, s.full]);
  useEffect(() => () => trailing.none(), []);
  useEffect(() => (s.full ? across(nav.getParent()?.getParent() as Root | undefined) : undefined), [s.full, nav]);
  // Android's back: first out of full screen, then the trailer goes, and only then the page
  useEffect(() => { if (!s.on || !DROID) return; const x = BackHandler.addEventListener('hardwareBackPress', () => { if (s.full) fill(false); else close(); return true; }); return () => x.remove(); }, [s.on, s.full, fill, close]);
  const was = useRef(false);
  useEffect(() => { const over = was.current && !s.on && here; was.current = s.on; return over ? goTo(from) : undefined; }, [s.on, here]);
  return useMemo(() => ({ ...s, open, close, fill, from }), [s, open, close, fill]);
}
