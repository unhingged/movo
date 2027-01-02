import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { setBackgroundColorAsync } from 'expo-system-ui';
import { VideoAirPlayButton, type VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { failed as saysFailed, short, toast } from '@/kit';
import { useSayInPlayer } from '@/kit/sayat';
import { useCalm, useLarge } from '@/look';
import { Player, useComing, usePlayer, useWordSize, type What } from '@/player';
import { little, useLittle } from '@/player/little';
import { useTrailing } from '@/player/trailing';
import { RESTS } from '@/player/probe';
import type { Corner } from '@/player/spot';
import { Across, menuOf, lowOf, type Opened } from './Across';
import { Airing } from './Airing';
import { Always } from './Always';
import { Apart } from './Apart';
import { Dial } from './Dial';
import { Fingers } from './Fingers';
import { Frame } from './Frame';
import { Jumped, type Jump } from './Jumped';
import type { InPill } from './Lies';
import { useLevels, type Level } from './levels';
import { Little } from './Little';
import { Locked } from './Locked';
import { Next } from './Next';
import { Panel, type Open } from './Panel';
import { Shade } from './Shade';
import { parts } from './said';
import { sizesOf } from './sizes';
import { Skip } from './Skip';
import { Upright } from './Upright';
import { stage } from './stage';
import { useTurning } from './turning';
import { useKnown } from './useKnown';
import { Still } from './Still';
import { ANDROID, useShape } from './useShape';
import { Veil, Wrong } from './Wrong';

const TWICE = 400, FIRST = Math.max(RESTS, 4200);

/**
 * The player of the phone and the tablet. Upright the picture stands on top and the rest under it. Lying down the picture is alone, and what else there is comes over it (Across).
 * Small, only the picture is left, in a corner over the pages. Every part of it has a file of its own. This one says when which of them is there.
 */
export function Screen({ first, name }: { first: What; /** What it is called, in case movo can't say it */ name?: string }) {
  const { playing: p, player } = usePlayer(first), calm = useCalm(), [words] = useWordSize(), { on: small, corner } = useLittle();
  const [tab, setTab] = useState<Open | null>(null), [open, setOpen] = useState<Opened | null>(null), [on, setOn] = useState(true), [locked, setLocked] = useState(false), [pulls, setPulls] = useState(false), [reads, setReads] = useState(false), [jumped, setJumped] = useState<Jump | null>(null), [reach, setReach] = useState(147), [dial, setDial] = useState<{ which: Level; on: boolean } | null>(null);
  const s = useShape(), { kind, pad, picture: r } = s, view = useRef<VideoView>(null), big = useLarge(), z = sizesOf(s, ANDROID, big), series = p.film ? p.film.episode != null : first.season != null, wide = kind === 'wide', tall = kind === 'tall', shown: Open = tab ?? (series ? 'episodes' : 'sound'), title = p.film?.name ?? name ?? 'it';
  // It couldn't be opened: until a film runs, what this device knows of it stands behind the message, and stays while it is tried again
  const lost = useRef(false); if (p.film && p.state !== 'starting' && p.state !== 'waiting') lost.current = false; else if (p.state === 'failed' && !p.film) lost.current = true;
  const about = useKnown(first, name, lost.current), stands = !p.film && lost.current ? about : null, q = stands ? { ...p, film: stands.film, at: stands.at, ahead: stands.at, length: stands.film.length, subtitle: null } : p;
  /** The same button closes what it opened */
  const opens = (to: Opened) => { setOpen((was) => (was === to ? null : to)); touched(); }, close = useCallback(() => setOpen(null), []);
  // Upright all of it stands under the picture
  useEffect(() => { const was = seen.current.open; if (wide || !was) return; if (was !== 'info') setTab(was !== 'parts' ? 'sound' : now.current.film?.episode != null ? 'episodes' : 'chapters'); setOpen(null); }, [wide]);
  const now = useRef(p); now.current = p;
  // A film and a trailer never sound together
  const trailer = useTrailing('on'), runs = p.state === 'playing' || p.state === 'waiting' || p.state === 'starting';
  useEffect(() => { if (trailer && runs) now.current.pause(); }, [trailer, runs]);
  /** Nothing may lie over YouTube's player, so the small window goes while there is one, and comes back paused */
  const gone = trailer && small;
  const go = useCallback((n: number) => { const { film: f, open, play } = now.current; if (n === f?.episode) play(); else if (f) open({ titleId: f.titleId, season: f.season, episode: n }); }, []);
  const coming = useComing(p, false), beyond = coming.on && !(coming.stays && !on), card = coming.on || p.state === 'failed', level = useLevels(p, !small && !p.small);
  useEffect(() => { if (p.film) stage.moved({ titleId: p.film.titleId, season: p.film.season, episode: p.film.episode }); }, [p.film]);

  // ---------- They come with a press and leave by themselves ----------
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined), fresh = useRef(true), fixed = !locked && (pulls || reads || open !== null || p.small || p.air || small || !p.film), stays = fixed || (!locked && p.state !== 'playing'), keeps = useRef(stays);
  keeps.current = stays;
  const wake = useCallback((ms?: number) => { setOn(true); clearTimeout(rest.current); if (!keeps.current) rest.current = setTimeout(() => setOn(false), ms ?? (fresh.current ? FIRST : RESTS)); fresh.current = false; }, []);
  const seen = useRef({ on, fixed, locked, open }), slow = p.state === 'waiting' && !fixed; seen.current = { on, fixed, locked, open };
  // A jump waits for a moment, and that is no reason to show the buttons. Only a longer wait is
  useEffect(() => {
    if (!stays) { if (seen.current.on) wake(); } else if (slow && !seen.current.on) rest.current = setTimeout(() => setOn(true), 1000); else { clearTimeout(rest.current); setOn(true); }
    return () => clearTimeout(rest.current);
  }, [stays, slow, wake, p.film?.id]);
  useEffect(() => { void AccessibilityInfo.isScreenReaderEnabled().then(setReads); const x = AccessibilityInfo.addEventListener('screenReaderChanged', setReads); return () => x.remove(); }, []);
  const touched = useCallback(() => wake(), [wake]);

  // ---------- How the device may turn ----------
  const turning = useTurning(), turn = () => { turning.turn(); wake(); };
  const lock = (to: boolean) => {
    close(); setLocked(to); seen.current.locked = to; turning.lock(to);
    if (reads) AccessibilityInfo.announceForAccessibility(to ? 'The screen is locked' : 'Unlocked');
    keeps.current = false; wake();
  };
  // Android's own bar would lie across the picture. An iPhone hides its line by itself: autoHideHomeIndicator in _layout.tsx
  const lies = s.width > s.height;
  useEffect(() => { if (ANDROID && !small) stage.options({ navigationBarHidden: lies }); }, [lies, small]);

  // ---------- Leaving ----------
  const drop = useSharedValue(0);
  /** Back to the page before. What isn't small ends with it (stage.left) */
  const away = useCallback(() => { if (router.canGoBack()) router.back(); else router.replace('/'); }, []);
  const leave = useCallback(() => { if (seen.current.locked) { drop.value = 0; wake(); return; } away(); }, [away, wake, drop]);
  // While something is open, Android's back and pulling the picture down close that first
  const pulled = useCallback(() => { if (seen.current.open) { drop.value = 0; close(); wake(); } else leave(); }, [leave, close, wake, drop]);
  useEffect(() => { if (small || locked || !open) return; const x = BackHandler.addEventListener('hardwareBackPress', () => { close(); wake(); return true; }); return () => x.remove(); }, [small, locked, open, close, wake]);
  // A message has the picture to itself, and the card for the next episode needs the corner where the menus are
  const failed = p.state === 'failed';
  // What movo says stands under the buttons at the top while the film fills the screen, and never on it while the device stands upright
  useSayInPlayer({ y: wide && !small ? z.top + z.hit + (pad || ANDROID ? 12 : 10) : null, side: Math.max(z.left, z.right), plays: !!p.film && !failed && !small, dark: !small });
  useEffect(() => { if (p.note) saysFailed(p.note); }, [p.note]);
  useEffect(() => { if (failed || coming.on) close(); }, [failed, coming.on, close]);
  useEffect(() => { if (small || !locked) return; const x = BackHandler.addEventListener('hardwareBackPress', () => { wake(); return true; }); return () => x.remove(); }, [small, locked, wake]);
  const shrink = () => { close(); drop.value = 0; stage.shrink(); away(); };
  const large = useCallback(() => { const at = stage.at; little.set({ on: false }); if (at) router.push({ pathname: '/player', params: { titleId: at.titleId, ...(at.season != null ? { season: `${at.season}`, episode: `${at.episode}` } : {}), ...(name ? { name } : {}) } }); }, [name]);
  const put = useCallback((to: Corner) => little.set({ corner: to }), []);
  // Android's small window shows what is behind the picture, when a film is wider than the window may be
  useEffect(() => {
    if (!ANDROID || small) return;
    void setBackgroundColorAsync('#000');
    return () => void setBackgroundColorAsync(null);
  }, [small]);
  // The end, with nothing to come. Whoever is asked about the next one stays. Nobody is asked in the small window
  const over = p.state === 'ended' && !p.film?.next && (small || !(p.film?.waits && !coming.stays));
  useEffect(() => { if (over) { if (small) stage.close(); else { seen.current.locked = false; away(); } } }, [over, small, away]);
  // Whoever leaves the app gets the small window of the device by itself, and the picture back the same way
  const back = useCallback(() => void view.current?.stopPictureInPicture().catch(() => {}), []);
  useEffect(() => {
    if (!p.small) { wake(); return; }
    const x = AppState.addEventListener('change', (to) => { if (to === 'active') setTimeout(back, 250); });
    return () => x.remove();
  }, [p.small, wake, back]);

  // ---------- Fingers ----------
  const last = useRef({ at: 0, side: 0 }), until = useRef(0);
  /** Whoever goes back without subtitles missed something. So they show until it is back where it was */
  const jump = useCallback((by: number, pressed = false) => {
    const q = now.current, lent = by < 0 && q.lends;
    if (lent) { until.current = Math.max(q.at < until.current ? until.current : 0, q.at); q.lend(until.current); }
    q.skip(by); setJumped({ by, lent, pressed, n: Date.now() });
    return lent;
  }, []);
  /** A press answers at once. A second one on the same side soon after it means ten seconds, and so does every further one. */
  const press = useCallback((u: number, t: number) => {
    if (seen.current.open && !seen.current.locked) { close(); wake(); return; }
    const side = u < 0.34 ? -10 : u > 0.66 ? 10 : 0, hide = () => { if (!seen.current.fixed) { clearTimeout(rest.current); setOn(false); } };
    if (!seen.current.locked && side && last.current.side === side && t - last.current.at < TWICE) { jump(side); hide(); } else if (seen.current.on) hide(); else wake();
    last.current = { at: t, side };
  }, [wake, jump, close]);
  const ends = useRef<ReturnType<typeof setTimeout>>(undefined), { ask, set } = level;
  useEffect(() => { if (on && wide) ask(); }, [on, wide, ask]);
  useEffect(() => () => clearTimeout(ends.current), []);
  const dials = useCallback((which: Level | null) => { clearTimeout(ends.current); if (which) { clearTimeout(rest.current); setOn(false); setDial({ which, on: true }); } else ends.current = setTimeout(() => setDial((d) => d && { ...d, on: false }), 800); }, []);
  const falls = useAnimatedStyle(() => ({ transform: [{ translateY: drop.value * 0.9 }, { scale: 1 - Math.min(0.12, drop.value / 2400) }], opacity: gone ? 0 : 1 - Math.min(0.5, drop.value / 900) }));

  const menu = wide ? menuOf(open) : null, menus = !!menu, [known, know] = useState(false);
  // What belongs to the film comes a moment after it, or it would stand there all at once
  useEffect(() => { know(!!p.film); }, [p.film]);
  const where: InPill[] = [{ key: 'small', icon: 'small', label: 'Small window', onPress: shrink }, ...(ANDROID ? [] : [{ key: 'air', icon: 'tv' as const, label: 'AirPlay', onPress: () => {}, own: <VideoAirPlayButton tint="#fff" activeTint="#fff" style={{ flex: 1 }} onBeginPresentingRoutes={touched} /> }])],
    held: InPill[] = [...(pad ? [] : [{ key: 'turn', icon: 'across' as const, label: tall ? 'Lay the phone across' : 'Turn the phone upright', onPress: turn }]), ...(tall ? [] : [{ key: 'lock', icon: 'lock' as const, label: 'Lock the screen', onPress: () => lock(true) }])];
  /** How far something that stands this far from the edge has to go up while the buttons are there */
  const above = (from: number) => (wide && on && !locked ? reach + 12 - from : 0);
  const ui = on && !locked, there = known && !failed, shows = ui && (wide || !p.small), up = wide ? 26 + (locked && (on || reads) ? (pad || ANDROID ? 82 : 66) /* above the line with "Unlock" */ : ui ? 52 : 0) : 12;
  // At the start the buttons are in the corner where they stand, so they come when those have gone
  // It doesn't claim the screen for a screen reader (accessibilityViewIsModal): the page under it is only black, and "Try again" and "Undo" of the small message, which lies beside it, could not be reached
  return (
    <Animated.View pointerEvents={gone ? 'none' : 'box-none'} accessibilityElementsHidden={gone} importantForAccessibility={gone ? 'no-hide-descendants' : 'auto'} style={[StyleSheet.absoluteFill, falls]} onAccessibilityEscape={small ? undefined : pulled}>
      {!small && <StatusBar hidden />}
      <Animated.View pointerEvents={small ? 'none' : 'auto'} style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: small ? 0 : 1 }, !calm && { transitionProperty: 'opacity', transitionDuration: 260 }]} />
      <Frame shape={s} small={small} corner={corner} onLarge={large} onCorner={put} over={<Little p={p} name={title} corner={corner} onLarge={large} onClose={() => { stage.close(); toast(`${short(title)} is closed. Your place is kept`, undefined, 'clock'); }} onCorner={put} />}>
        <Player playing={p} player={player} view={view} shade={<Shade on={ui && !small && !p.air} tall={tall} low={open === 'info' || open === 'parts'} />} words={words} width={r.w} size={pad ? (wide ? 27 : 20) : undefined} lift={up} drop={wide ? 22 + (ui ? 52 : 0) : 12} right={beyond && wide && !locked ? s.width / 2 : undefined} high={wide ? { on: ui, top: z.top + 5, left: z.left + 172, right: z.right + (menus ? z.menu + 16 : 172), size: pad ? 22 : s.width <= 700 ? (menus ? 15 : 17) : 19 } : undefined} quiet={small || (tall && on) || pulls || failed || p.air} />
      </Frame>
      {!small && <>
        {/* While something is wrong only Close and the card count, for a screen reader too */}
        <View collapsable={false} pointerEvents="box-none" accessibilityElementsHidden={failed} importantForAccessibility={failed ? 'no-hide-descendants' : 'auto'} style={StyleSheet.absoluteFill}>
          {about && lost.current && <Still key={about.film.titleId} known={about} shape={s} />}
          <Fingers shape={s} locked={locked} light={level.canLight ? level.light : null} loud={level.loud} drop={drop} onPress={press} onLeave={pulled} onDial={dials} onLevel={set} />
          {jumped && <Jumped jump={jumped} shape={s} z={z} />}
          {/* Nothing of a film that isn't open can be chosen */}
          {!wide && <View collapsable={false} pointerEvents={stands ? 'none' : 'box-none'} accessibilityElementsHidden={!!stands} importantForAccessibility={stands ? 'no-hide-descendants' : 'auto'} style={StyleSheet.absoluteFill}><Panel p={q} knows={stands} shape={s} open={shown} next={beyond && tall} onOpen={setTab} onTouch={touched} onEpisode={go} /></View>}
          {p.small && <Apart shape={s} onBack={back} />}
          {p.air && !p.small && <Airing p={p} shape={s} />}
        </View>
        <Veil on={failed} />
        <View collapsable={false} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          {/* Lying down, the card for the next episode, what comes from below, and on a small phone or with large text also a menu need the room of the three in the middle */}
          <Always p={p} shape={s} z={z} on={shows} seen={{ close: shows && !pulls, pills: shows && there && !pulls }} menu={menus} middle={shows && !pulls && !failed && !p.small && (tall || (!lowOf(open) && (!card || pad) && !(menus && !pad && (big || s.width <= 700))))}
            where={where} held={held} onLeave={leave} onTouch={touched} onSkip={(by) => { if (jump(by, true)) wake(1200); }} />
          {wide && <Across p={p} shape={s} z={z} on={ui} pulls={pulls} there={there} open={open} onClose={close} onReach={setReach} onEpisode={go} onPull={setPulls} onTouch={touched}
            picks={p.film ? ([['speed', 'gauge', 'Speed and picture'], ['sound', 'wave', 'Sound'], ['subs', 'captions', 'Subtitles']] as const).map(([key, icon, label]) => ({ key, icon, label, open: open === key, onPress: () => opens(key) })) : []}
            words={[{ key: 'info', says: 'Info', open: open === 'info', onPress: () => opens('info') }, ...(p.film?.episode != null || parts(p) ? [{ key: 'parts', says: p.film?.episode != null ? 'Episodes' : 'Chapters', open: open === 'parts', onPress: () => opens('parts') }] : []), ...(p.film?.next ? [{ key: 'next', says: 'Next episode', onPress: () => { const n = p.film?.next; if (n) go(n.episode); } }] : [])]} />}
          {tall && <Upright p={q} shape={s} on={shows} there={there} wrong={failed || !!stands} onPull={setPulls} />}
          <Skip on={p.intro && !p.small && !p.air && !card && !pulls && !locked && !open} shape={s} z={z} up={above(28)} onPress={() => { const i = p.film?.intro; if (i) p.jump(i.to); wake(); }} />
          {p.film && <Next on={coming.on && !failed && !p.small} film={p.film} coming={coming} shape={s} z={z} up={above(24)} controls={on} locked={locked} />}
          {dial && wide && <Dial which={dial.which} on={dial.on} value={level[dial.which]} shape={s} z={z} />}
          <Locked on={locked && (on || reads)} shape={s} onUnlock={() => lock(false)} />
        </View>
        <Wrong p={p} titleId={p.film?.titleId ?? first.titleId} name={name} shape={s} z={z} onLeave={leave} />
      </>}
    </Animated.View>
  );
}
