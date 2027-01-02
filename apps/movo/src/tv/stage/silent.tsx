/* The piece of a film behind a page (the name of this file is from before the pieces had sound, sound.ts) that was opened directly, from the library, the search or a row. On a large card large.tsx leads it from card to card. Both use the same piece (Glimpse.tsx), the same times (large.ts) and the same line at the top (UpLine.tsx). */
import { createContext, memo, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, TVFocusGuideView, useTVEventHandler, type View } from 'react-native';
import { makeMutable, useDerivedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { BackView } from '../../../modules/couch';
import { useBack } from '../back';
import { usePlaying } from '../play/now';
import { focusOn, last } from './focus';
import { Glimpse } from './Glimpse';
import { frame, useFrame, type RoomState } from './keep';
import { TIME } from './large';
import { FADES, FILM, MELTS } from './move';
import { useAwake, usePreviews, useReader } from './previews';
import { UpLine } from './UpLine';
import { Begins } from './waits';

/** there: the player is on the page. of: whose piece it holds, none while it fades away. on: it is to play. runs: one can see it. big: it fills the screen, without words */
interface Now { there: boolean; of: string | null; on: boolean; runs: boolean; big: boolean }
/** One for each page. It isn't React state of the page on purpose: a film that begins draws the film and the line at the top, and nothing of what somebody reads. */
export class Silent {
  /** How much of the film is seen, and of everything that stands on it */
  readonly film = makeMutable(0);
  readonly words = makeMutable(1);
  now: Now = { there: false, of: null, on: false, runs: false, big: false };
  private ears = new Set<() => void>();
  hear = (f: () => void) => { this.ears.add(f); return () => void this.ears.delete(f); };
  set(to: Partial<Now>) { if ((Object.keys(to) as (keyof Now)[]).every((k) => this.now[k] === to[k])) return; this.now = { ...this.now, ...to }; this.ears.forEach((f) => f()); }
  bigger = () => { if (!this.now.runs || this.now.big) return; this.set({ big: true }); this.words.value = withTiming(0, { duration: TIME.goes, reduceMotion: FADES }); };
  lower = () => { if (!this.now.big) return; this.set({ big: false }); this.words.value = withTiming(1, { duration: TIME.comes, reduceMotion: FADES }); };
  ends(ms: number) { this.lower(); this.film.value = withTiming(0, { duration: ms, easing: MELTS, reduceMotion: FADES }); this.set({ of: null, on: false, runs: false }); }
}
const useNow = <X,>(s: Silent, pick: (n: Now) => X) => useSyncExternalStore(s.hear, () => pick(s.now));

/** What runs over the picture of a title, here and on a large card: with the first bit of the way down the still picture is back, before the page has gone far. */
export function Piece({ of, on, film, far, whole, onComes, onEnds }: { of: string | null; on: boolean; film: SharedValue<number>; /** How far the page is scrolled: 1 is its first step */ far: SharedValue<number>; /** It has the whole screen */ whole?: boolean; onComes: () => void; onEnds: () => void }) {
  const seen = useDerivedValue(() => film.value * Math.max(0, 1 - 8 * far.value));
  return <Glimpse of={of} on={on} seen={seen} whole={whole} onComes={onComes} onEnds={onEnds} />;
}

/** Whether a piece may run just now, on a page and on a card alike: they are switched on, nothing lies over it, and nobody wants less motion or has everything read out. */
export function useLets() {
  const calm = useCalm(), reads = useReader(), previews = usePreviews(), awake = useAwake(), plays = usePlaying() !== null, busy = useFrame((n) => n.over.length > 0);
  return !calm && !reads && previews && awake && !plays && !busy;
}

/** The film itself, for Behind. has: movo has a piece of this title. Seen to its end, it doesn't begin again for as long as the page is there. */
export const SilentFilm = memo(function SilentFilm({ of: id, has, room, silent: s, far }: { of: string; has: boolean; room: RoomState; silent: Silent; far: SharedValue<number> }) {
  const lets = useLets(), away = useFrame((n) => n.away), front = useFrame(() => frame.room === room), { there, of, on, big } = useNow(s, (n) => n);
  const may = has && front && !away && lets, [begins] = useState(() => new Begins(Date.now())), goes = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ends = useCallback((ms: number) => { s.ends(ms); clearTimeout(goes.current); goes.current = setTimeout(() => s.set({ there: false }), ms + 400); }, [s]);
  useEffect(() => {
    const wait = may ? begins.next(Date.now()) : null;
    if (!wait) return;
    // A slow TV draws the page for seconds. Giving up counts from when the piece was really asked for
    const all: ReturnType<typeof setTimeout>[] = [
      setTimeout(() => { clearTimeout(goes.current); s.set({ there: true, of: id, on: false, runs: false }); all.push(setTimeout(() => { if (!s.now.runs) ends(0); }, wait.gives - wait.loads)); }, wait.loads),
      setTimeout(() => s.set({ on: true }), wait.plays),
    ];
    return () => { all.forEach(clearTimeout); ends(FILM.gone); };
  }, [may, id, ends]);
  useEffect(() => () => clearTimeout(goes.current), []);
  if (!there) return null;
  return <Piece of={of} on={on} film={s.film} far={far} whole={big} onComes={() => { if (!s.now.of) return; s.film.value = withTiming(1, { duration: FILM.comes, easing: MELTS, reduceMotion: FADES }); s.set({ runs: true }); }} onEnds={() => { begins.ended(); ends(FILM.ends); }} />;
});

/** What lies over the page for it: the line at the top, and what holds the focus while the film has the whole screen. */
export const SilentOver = memo(function SilentOver({ silent: s, room }: { silent: Silent; room: RoomState }) {
  const { runs, big } = useNow(s, (n) => n), [page] = useState(() => makeMutable(1));
  useUp(() => { if (runs && !big && frame.room === room && !room.away && !frame.taken()) s.bigger(); });
  return <><UpLine on={runs && !big} film={s.film} page={page} /><Whole on={big} room={room} onLeave={s.lower} /></>;
});
/** Up, pressed or swiped. */
export function useUp(does: () => void) { useTVEventHandler((e) => { if (e.eventType === 'up' || e.eventType === 'swipeUp') does(); }); }

/**
 * The film has the whole screen. Nothing else can be chosen: OK, Down and Back bring the words back, and what had the focus has it again.
 * It stays a moment longer than the film does: words that have only begun to come can't have the focus yet, and it would go to whatever comes first, down in the rows.
 */
export function Whole({ on, room, onLeave, back = true }: { on: boolean; room: RoomState; onLeave: () => void; /** It answers Back itself. In a large card the card does */ back?: boolean }) {
  const own = useRef<ComponentRef<typeof View>>(null), key = useRef<{ heard: () => Promise<void> }>(null), was = useRef<unknown>(null), [there, setThere] = useState(false);
  useEffect(() => {
    if (on) { was.current = last.view; setThere(true); const all = [0, 40, 160].map((ms) => setTimeout(() => focusOn(own.current), ms)); return () => all.forEach(clearTimeout); }
    if (!there) return;
    const to = was.current, gives = () => { if (last.view === to && !frame.taken()) focusOn(to); }, all = [setTimeout(gives, 90), setTimeout(() => setThere(false), 150), setTimeout(gives, 200), setTimeout(gives, 340)];
    return () => all.forEach(clearTimeout);
  }, [on]);
  useEffect(() => { room.whole = on || there; return () => { room.whole = false; }; }, [room, on || there]);
  // An Apple TV closes a page that was pushed before JavaScript hears of Back
  useBack(on && back && !BackView, onLeave);
  useTVEventHandler((e) => { if (on && ((e.eventType === 'down' && e.eventKeyAction !== 0) || e.eventType === 'swipeDown')) onLeave(); });
  return (on || there) && (
    <TVFocusGuideView trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={[StyleSheet.absoluteFill, { zIndex: 4 }]}>
      <Pressable ref={own} accessibilityLabel="The film on the whole screen" accessibilityHint="Goes back to the page" onPress={onLeave} style={{ flex: 1 }} />
      {BackView && back && <BackView ref={key} on={on} onBack={() => { void key.current?.heard(); onLeave(); }} />}
    </TVFocusGuideView>
  );
}

/** What runs behind the words of a title just now: how much of it is seen, and whether Up leads to it. */
export const Moving = createContext<{ film: SharedValue<number>; silent?: Silent; /** On a large card */ runs?: boolean } | null>(null);
/** From the buttons Up is the film while one runs, as the line at the top says it, and not what stands over them. */
export function Ups({ children }: { children: ReactNode }) {
  const it = useContext(Moving), own = useSyncExternalStore(it?.silent?.hear ?? NEVER, () => !!it?.silent?.now.runs);
  return <TVFocusGuideView trapFocusUp={own || !!it?.runs} style={{ alignSelf: 'stretch' }}>{children}</TVFocusGuideView>;
}
const NEVER = () => () => {};
