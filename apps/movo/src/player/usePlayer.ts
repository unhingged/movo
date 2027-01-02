import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { useVideoPlayer, type VideoPlayer, type VideoPlayerStatus } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { api, art, ApiProblem, knock, queries, useReach } from '../api/client';
import { onLive } from '../api/live';
import { play, type Loose } from '../api/play';
import { session } from '../api/session';
import type { PlayAsk, PlayChange, PlayEven, PlayStart, PlaySubtitle, SubtitleLook } from '../api/types';
import { smaller } from './choices';
import { sameTrack, trackOf } from './even';
import { keepPlace, sendPlaces } from './late';
import { bright, dimOf, heavier, heavy, LIGHT, lighter, refused, type Dim, type Refused } from './light';
import { probe } from './probe';
import { thisScreen } from './screen';
import type { Cue } from './vtt';
import { useWords } from './words';
import { away, stood, wrongOf } from './stops';
import type { Wrong } from './wrong';

export type Speed = 0.75 | 1 | 1.25 | 1.5;
export const SPEEDS: Speed[] = [0.75, 1, 1.25, 1.5];
export type What = Omit<Loose<PlayAsk>, 'screen'>;

export interface Playing {
  /** What movo said about it: name, sounds, subtitles, chapters, what comes next. null until it answered */
  film: PlayStart | null;
  /** starting: movo looks for the way to play it. waiting: it should run and nothing comes. failed: see wrong */
  state: 'starting' | 'playing' | 'paused' | 'waiting' | 'ended' | 'failed';
  /** Why it doesn't play. tell() makes the words of it */
  wrong: Wrong | null;
  /** Something that somebody chose didn't work, and the film goes on as before. Goes away by itself */
  note: string | null;
  /** Seconds of the whole film */
  at: number;
  length: number;
  /** Up to here it is on this device */
  ahead: number;
  speed: Speed;
  subtitle: PlaySubtitle | null;
  /** What is said right now, to draw over the picture */
  cues: Cue[];
  /** Between the start and the end of the intro, when the file says where it is */
  intro: boolean;
  /** The credits run, or its last ten seconds when the file doesn't say where they begin. See useComing() */
  credits: boolean;
  /** It plays in the small window of the system, over other apps */
  small: boolean;
  /** It plays on a TV nearby, over AirPlay. movo's own subtitles don't come along: they are drawn here */
  air: boolean;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  jump: (to: number) => void;
  skip: (by: number) => void;
  setSpeed: (to: Speed) => void;
  setSound: (id: string) => void;
  /** Loud and quiet closer together. Only when film.even says how it is now, or movo can't do it for this film. movo remembers it for this person on this device */
  setEven: (even: PlayEven) => void;
  /** null: none */
  setSubtitle: (id: string | null) => void;
  /** After going back to hear something again: without subtitles, those in the language of the sound show until here */
  lend: (until: number) => void;
  /** Nobody chose subtitles, and there are some that lend() could show */
  lends: boolean;
  /** Looks for subtitles in a language of film.finds while the film goes on. They are chosen by themselves when they are there */
  find: (code: string) => void;
  /** Asks movo once more what there is for this film. Nothing begins anew. It happens by itself when movo says that something came */
  fresh: () => void;
  /** How loud the film is by itself, 0 to 1. The device has a loudness of its own on top of it */
  loud: number;
  setLoud: (to: number) => void;
  /** Subtitles later (above 0) or earlier, in seconds */
  move: number;
  setMove: (seconds: number) => void;
  /** kbit a second, 0: no limit */
  most: number;
  /** That limit is the app's and nobody chose it: see heavy() */
  light: boolean;
  /** An HDR film on a screen without HDR */
  dim: Dim;
  setMost: (most: number) => void;
  /** The next smaller picture, null when there is none */
  smaller: number | null;
  /** Another title or episode in the same player */
  open: (what: What) => void;
  /** After a failure */
  again: () => void;
  /** "Keep waiting": it doesn't complain for a minute */
  wait: () => void;
  /** From <Player> only */
  setSmall: (on: boolean) => void;
  /** From <Player> only: the first picture is on the screen */
  shown: () => void;
}

const EVERY = 10_000, STUCK = 12_000, LONG = 60_000;
const said = (e: unknown) => (e instanceof ApiProblem ? e : null), offline = (e: unknown) => away(said(e));

/** What stands on the lock screen. The poster is only given out to people who are signed in, so it goes there as a file that this device has already. */
async function face(f: PlayStart) {
  const poster = art(`/art/${encodeURIComponent(f.titleId)}/poster`), had = await Image.getCachePathAsync(poster.uri).catch(() => null);
  if (!had) void Image.prefetch(poster.uri, { headers: poster.headers, cachePolicy: 'disk' }).catch(() => {});
  return { title: f.episodeName ?? f.name, artist: f.episode != null ? `${f.name}, season ${f.season}, episode ${f.episode}` : 'movo', artwork: had ? (had.startsWith('file') ? had : `file://${had}`) : undefined };
}

/**
 * One film or episode, from asking movo for it to telling movo where somebody stopped. <Player> draws the picture, the screens around it draw everything else from what this gives.
 * Leaving the screen stops it. When it can't be played as it is, movo repacks or converts it, and nothing here is different.
 */
export function usePlayer(first: What): { playing: Playing; player: VideoPlayer } {
  const [what, setWhat] = useState(first), [film, setFilm] = useState<PlayStart | null>(null), [wrong, setWrong] = useState<Wrong | null>(null), [note, setNote] = useState<string | null>(null);
  const [ended, setEnded] = useState(false), [run, putRun] = useState(true), [moves, setMoves] = useState(false), [small, putSmall] = useState(false), [air, setAir] = useState(false), [speed, putSpeed] = useState<Speed>(1), [most, putMost] = useState(first.most ?? 0), [light, putLight] = useState(false), [dim, setDim] = useState<Dim>(null);
  const [subtitle, putSubtitle] = useState<string | null>(null), [loud, putLoud] = useState(1), [move, setMove] = useState(0), [at, setAt] = useState(first.from ?? 0), [ahead, setAhead] = useState(0), [patience, setPatience] = useState(0);
  const reach = useReach();

  /** What the callbacks need to know right now, and not as of the last drawing. */
  const now = useRef({
    film: null as PlayStart | null, at: first.from ?? 0, run: true, most: first.most ?? 0, /** Somebody chose that, also when it is 0 */ chose: !!first.most, /** As in Playing. The limit is LIGHT then, and most stays what somebody chose */ light: false, /** movo knows a screen for this film that shows 720 at most */ narrow: false, /** As the state, for what is no drawing */ dim: null as Dim, /** The subtitles that are drawn into the picture. They stay when the film begins anew */ burn: '', pace: 1 as Speed, small: false, wrong: null as Wrong | null,
    /** A jump that the player hasn't made yet: until then it still says the old time */
    jump: null as { to: number; since: number } | null,
    /** Another address is on its way into the player, or movo is taking the old one away */
    loading: false, changing: false,
    /** The film that is in the player now has moved since it was put in */
    ran: false,
    told: 0, restarted: 0, patient: 0, began: Date.now(), seen: false,
    /** When nothing came, in the last minute. poor: that was too often, so the next time it says so soon */
    stalls: [] as { from: number; to: number }[], poor: false,
    /** The player can't tell the sounds of this file apart, so movo puts it into a new wrapper, where each has its own name */
    wrap: false,
    /** Even sound that somebody chose just when movo was started anew, so the next start has to bring it */
    even: null as PlayEven | null,
    /** What the player has refused on this screen, see light.ts. gaveUp: the film it was, because the player can say so twice */
    refused: 0 as Refused, gaveUp: '',
    /** Languages that somebody looks for right now, in this film. Their names: a subtitle says "German", not "de" */
    sought: new Set<string>(),
    /** Android: since when the film runs although neither the app nor the small window is on the screen. 0: it doesn't */
    unseen: 0,
  }).current;

  const player = useVideoPlayer(null, (p) => {
    p.timeUpdateEventInterval = 0.25; p.preservesPitch = true; p.keepScreenOnWhilePlaying = true; p.showNowPlayingNotification = !(Platform.isTV && Platform.OS === 'android'); p.audioMixingMode = 'doNotMix';
    // Whoever leaves the app stops the film. Only the small window goes on
    p.staysActiveInBackground = false;
  });

  /** An answer that comes late may be about a film that has ended. The object is a new one with every answer about the same film, its id isn't */
  const still = useCallback((f: PlayStart) => now.film?.id === f.id, [now]);
  const setRun = useCallback((on: boolean) => { now.run = on; putRun(on); }, [now]);
  const fail = useCallback((w: Wrong | null) => { now.wrong = w; setWrong(w); }, [now]);
  /** What stands in the picture menu. The limit is the app's own (light) or what somebody chose. */
  const putLimits = useCallback((is: Dim, less: boolean) => { Object.assign(now, { dim: is, light: less }); setDim(is); putLight(less); putMost(less ? LIGHT : now.most); }, [now]);
  /** Picture subtitles go on or off, and with them the app's own limit, when nobody chose a size and movo copies the film otherwise. It goes along in the same question, so movo begins only once. */
  const lights = useCallback((burns: boolean) => {
    if (now.narrow || burns === now.light || !heavier(now.dim, now.chose)) return {};
    putLimits(now.dim, burns);
    return { most: burns ? LIGHT : 0 };
  }, [now, putLimits]);

  // ---------- Telling movo the place ----------

  const late = useCallback((f: PlayStart, place: number) => keepPlace(f.titleId, { at: place, length: f.length, when: new Date().toISOString(), season: f.season, episode: f.episode }), []);

  /** The same film from the same place, asked for anew: after a failure, and when movo was started anew in between and knows nothing of this film any more. */
  const restart = useCallback((sound?: string) => {
    if (Date.now() - now.restarted < 800) return;
    now.restarted = Date.now();
    const f = now.film, from = f ? now.at : undefined;
    fail(null);
    setWhat((w) => ({ ...w, most: now.most, ...(f ? { titleId: f.titleId, season: f.season, episode: f.episode, sound: sound ?? f.sounds.find((s) => s.on)?.id } : {}), ...(from === undefined ? {} : { from }) }));
  }, [now, fail]);

  /** When movo is out of reach the place stays on the device and goes later. */
  const tell = useCallback((running: boolean) => {
    const f = now.film, place = now.at;
    if (!f) return;
    now.told = Date.now();
    play.place(f.id, place, running).catch((e: unknown) => {
      if (offline(e)) void late(f, place);
      else if (e instanceof ApiProblem && e.status === 404 && still(f) && running && !now.changing) restart();
    });
  }, [now, late, restart, still]);

  const stop = useCallback(() => {
    const f = now.film, place = now.at;
    now.film = null;
    // First the player and then movo, or it asks for parts that are gone
    try { player.pause(); } catch { /* The screen is gone, and the player with it */ }
    if (!f) return;
    play.stop(f.id, place).catch((e: unknown) => late(f, place).then(() => (offline(e) ? undefined : sendPlaces()))).finally(() => void queries.invalidateQueries({ queryKey: ['play'] }));
  }, [now, player, late]);

  /** The player gave up. movo knows whether it is the line, a film that ended there, or the film itself. */
  const mend = useCallback(async () => {
    const f = now.film;
    if (!f) return;
    try { await play.place(f.id, now.at, false); } catch (e) { if (offline(e)) { void late(f, now.at); fail({ kind: 'line' }); return; } }
    if (!still(f)) return;
    if (now.gaveUp === f.id) return;
    if (Platform.OS === 'ios' && !now.ran && f.how !== 'convert' && bright(f) && now.refused < 2) { Object.assign(now, { gaveUp: f.id, refused: refused(thisScreen(now.refused)), restarted: 0 }); restart(); return; }
    if (Date.now() - now.restarted < 30_000) { fail({ kind: 'broken' }); return; }
    restart();
  }, [now, late, restart, fail, still]);

  // ---------- Starting ----------

  /** Every sound is in what movo sends, so another one doesn't stop the picture. The names are movo's, in movo's order. False: the player can't tell which one it is, so it plays what it began with. */
  const pick = useCallback((f: PlayStart): boolean => {
    // Only the chosen one is in there. Another one comes with another address: see change()
    if (f.oneSound) return true;
    const track = trackOf(f, player.availableAudioTracks);
    if (!track && f.how === 'asIs' && !now.wrap && f.sounds.findIndex((s) => s.on) > 0) { now.wrap = true; now.restarted = 0; restart(); return true; }
    // Android may still name a sound of the film before
    if (track && (Platform.OS === 'android' || !sameTrack(player.audioTrack, track))) player.audioTrack = track;
    // movo draws the words itself, so the player must not do it a second time
    if (player.subtitleTrack) player.subtitleTrack = null;
    return !!track;
  }, [player, now, restart]);

  /** On Apple's devices setting a speed starts a paused film, so the speed goes along with playing and never comes alone */
  const go = useCallback(() => { player.playbackRate = now.pace; player.play(); }, [now, player]);

  /** The same player gets the new address, so the last picture stays until the new one is there. */
  const load = useCallback(async (f: PlayStart, from: number) => {
    Object.assign(now, { film: f, at: from, loading: true, ran: false, jump: from > 0.5 ? { to: from, since: Date.now() } : null });
    setFilm(f); setAt(from); setAhead(from); setEnded(false);
    await player.replaceAsync({ uri: f.url.startsWith('http') ? f.url : `${session().base}${f.url}`, contentType: f.hls ? 'hls' : 'progressive', metadata: await face(f) });
    if (!still(f)) return;
    now.loading = false;
    if (from > 0.5) player.currentTime = from;
    if (now.run) go();
  }, [now, player, still, go]);

  useEffect(() => {
    let here = true;
    Object.assign(now, { began: Date.now(), seen: false, stalls: [], poor: false, sought: new Set() });
    fail(null); setFilm(null); setEnded(false); setRun(true); setMove(0); setLent(0);
    const whole = thisScreen(now.refused), screen = now.wrap ? { ...whole, containers: whole.containers.filter((c) => c !== 'mp4' && c !== 'mov') } : whole;
    play.start({ ...what, screen }).then(async (f) => {
      const is = dimOf(f, screen), less = heavy(is, now.chose);
      // movo goes back a little at every start that names no place, and once is enough
      if (here && less) { await play.stop(f.id, f.from).catch(() => {}); if (!here) return; f = await play.start({ ...what, from: f.from, most: LIGHT, screen: lighter(screen) }); }
      if (!here) { void play.stop(f.id, f.from).catch(() => {}); return; }
      putSubtitle(f.subtitle); putLimits(is, less); now.narrow = less;
      const even = now.even; now.even = null;
      if (even && f.even && f.even !== even) { f = await play.change(f.id, { even, from: f.from }); if (!here) { void play.stop(f.id, f.from).catch(() => {}); return; } }
      const burn = f.subtitles.find((s) => s.picture && s.id === now.burn)?.id ?? '';
      now.burn = burn;
      if (burn) { f = await play.change(f.id, { burn, subtitle: burn, from: f.from, ...lights(true) }); if (!here) { void play.stop(f.id, f.from).catch(() => {}); return; } putSubtitle(burn); }
      return load(f, f.from);
    // Once movo has said how, it is the player that can't
    }).catch((e: unknown) => { if (!here) return; if (now.film) { now.loading = false; void mend(); } else fail(wrongOf(said(e))); });
    return () => { here = false; stop(); };
  }, [what, now, load, stop, mend, fail, setRun, lights, putLimits]);

  // ---------- What the player says ----------

  useEventListener(player, 'sourceLoad', () => { if (now.film) pick(now.film); });
  useEventListener(player, 'timeUpdate', ({ currentTime, bufferedPosition }) => {
    if (!now.film || now.loading) return;
    if (now.jump) { if (Math.abs(currentTime - now.jump.to) > 3 && Date.now() - now.jump.since < 8000) return; now.jump = null; }
    if (currentTime > 0) { now.at = currentTime; setAt(currentTime); setAhead(Math.max(currentTime, bufferedPosition)); }
    if (player.playing && Date.now() - now.told > EVERY) tell(true);
    // Android: expo-video never stops a film that could have gone into the small window, so it would run on when somebody closes that window or turns the screen off.
    // The app's timers stand still then, but the player's clock doesn't. Between the small window and the app nothing is on the screen for a moment
    if (Platform.OS !== 'android' || now.small || AppState.currentState === 'active' || !player.playing) now.unseen = 0;
    else if (!now.unseen) now.unseen = Date.now();
    else if (Date.now() - now.unseen > 900) { now.unseen = 0; player.pause(); }
  });
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    setMoves(isPlaying);
    if (isPlaying) {
      if (now.film && !now.loading && player.playing) now.ran = true;
      if (now.wrong?.kind === 'slow' || now.wrong?.kind === 'thin') fail(null);
      // Played from outside, after a pause from there. An event that comes late, after somebody paused here, doesn't count
      if (!now.run && player.playing) setRun(true);
      if (player.playbackRate !== now.pace) player.playbackRate = now.pace;
      return;
    }
    tell(false);
    // Paused from outside: the lock screen, the small window, a headphone that was pulled out, a call
    const ran = now.ran, look = (asked: boolean) => {
      const f = now.film, is = f && stood({ run: now.run, busy: !!now.jump || now.loading || now.changing, playing: player.playing, ready: player.status === 'readyToPlay', dry: player.bufferedPosition > 0 && player.bufferedPosition - player.currentTime < 1 && now.at < f.length - 2, ran, asked });
      if (is === 'paused') setRun(false); else if (is === 'ask') { go(); setTimeout(() => { if (still(f!)) look(true); }, 1000); }
    };
    // Android stops the app's timers while only the small window is on the screen
    if (Platform.OS === 'android' && AppState.currentState !== 'active') look(false); else setTimeout(() => look(false), 500);
  });
  // On a TV nearby it goes on when somebody locks the phone or opens another app. Here the picture would be gone, so there it stops
  useEventListener(player, 'isExternalPlaybackActiveChange', ({ isExternalPlaybackActive: on }) => { player.staysActiveInBackground = on; /* and the phone may go dark by itself */ player.keepScreenOnWhilePlaying = !on; setAir(on); });
  // Android: a player without a film says that it is at its end, and that can arrive when the film is only just being loaded
  useEventListener(player, 'playToEnd', () => { if (!now.film || now.loading) return; now.at = now.film.length; setAt(now.at); setEnded(true); tell(false); });

  useEventListener(player, 'statusChange', ({ status }: { status: VideoPlayerStatus }) => { if (status === 'error' && now.film && !now.loading && !now.changing) void mend(); });

  useEffect(() => { const s = AppState.addEventListener('change', (to) => { if (to !== 'active') tell(player.playing); }); return () => s.remove(); }, [player, tell]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 5200); return () => clearTimeout(t); }, [note]);
  // It goes on by itself as soon as movo answers
  useEffect(() => { if (reach === 'here' && now.wrong?.kind === 'line') restart(); }, [reach, now, restart]);

  // ---------- When nothing comes ----------

  const waits = !!film && run && !moves && !ended && !wrong;
  /** Is it the line, the server, or only a slow moment? */
  const complain = useCallback(async () => {
    const f = now.film;
    if (!f || !now.run) return;
    try { await play.place(f.id, now.at, false); } catch (e) { if (!still(f)) return; if (offline(e)) { void late(f, now.at); fail({ kind: 'line' }); } else if (e instanceof ApiProblem && e.status === 404) restart(); return; }
    if (still(f) && now.run && !player.playing && Date.now() > now.patient) fail({ kind: f.how === 'convert' ? 'slow' : 'thin' });
  }, [now, player, late, restart, fail, still]);
  useEffect(() => {
    if (!waits) return;
    const from = Date.now(), t = setTimeout(() => void complain(), now.poor ? 1500 : STUCK);
    return () => {
      clearTimeout(t);
      // Many short stops are as bad as a long one. The first wait of a film and the one after a jump don't count
      if (!now.seen || now.jump) return;
      now.stalls = [...now.stalls, { from, to: Date.now() }].filter((s) => s.from > Date.now() - LONG);
      now.poor = now.stalls.length >= 3 && now.stalls.reduce((n, s) => n + s.to - s.from, 0) > STUCK;
    };
  }, [waits, patience, now, complain]);

  // ---------- What somebody does ----------

  const change = useCallback(async (to: Loose<PlayChange>, otherwise: () => void) => {
    const f = now.film;
    if (!f) return;
    const from = now.at;
    // Another picture has another address, and movo takes the old one away at once. So has another sound that comes in one list with the picture, and even sound for a file that went out as it is
    const heard = to.sound !== undefined || to.even !== undefined;
    if (to.most !== undefined || to.burn !== undefined || (heard && f.oneSound) || (to.even !== undefined && f.how === 'asIs')) { now.changing = true; player.pause(); }
    try {
      const next = await play.change(f.id, { ...to, from });
      if (!still(f)) return;
      // Only then it says how the whole picture gets here
      if (to.most === 0 && next.how !== 'convert') putLimits(dimOf(next, thisScreen(now.refused)), false);
      if (next.url !== f.url) { await load(next, from); return; }
      now.film = next; setFilm(next);
      // A player that can't tell the sounds apart reads the list once more, and begins with the one that is on
      if (!pick(next) && heard) await load(next, now.at); else if (now.changing && now.run) go();
    } catch (e) {
      if (!still(f)) return;
      // Out of reach, or movo was started anew in between: what was chosen still counts when it goes on
      if (to.even) now.even = to.even;
      if (offline(e)) { void late(f, from); fail({ kind: 'line' }); } else if (e instanceof ApiProblem && (e.status === 404 || e.code === 'late')) { now.changing = false; restart(to.sound ?? undefined); }
      else { now.even = null; otherwise(); setNote(e instanceof ApiProblem ? e.message : "That didn't work."); if (now.run) go(); }
    } finally { now.changing = false; }
  }, [now, player, load, pick, late, restart, fail, still]);

  const does = useMemo(() => {
    const jump = (to: number) => {
      const f = now.film;
      if (!f) return;
      const t = Math.max(0, Math.min(to, f.length - 1));
      Object.assign(now, { at: t, jump: { to: t, since: Date.now() } });
      setAt(t); setEnded(false);
      player.currentTime = t;
      if (now.run) go();
      tell(now.run);
    }, start = () => { setRun(true); if (now.film && now.at >= now.film.length - 1) jump(0); else go(); }, pause = () => { setRun(false); player.pause(); };
    return {
      play: start, pause, toggle: () => (now.run && now.at < (now.film?.length ?? Infinity) - 0.5 ? pause() : start()), jump, skip: (by: number) => jump(now.at + by),
      setSpeed: (to: Speed) => { now.pace = to; putSpeed(to); if (now.run) player.playbackRate = to; }, setMove,
      setLoud: (to: number) => { const v = Math.max(0, Math.min(1, to)); player.volume = v; putLoud(v); },
      setSound: (id: string) => void change({ sound: id }, () => {}),
      // What was pressed is on at once. The film may stand still for a second before it's heard
      setEven: (even: PlayEven) => {
        const was = now.film?.even, show = (to: PlayEven) => { if (now.film) { now.film = { ...now.film, even: to }; setFilm(now.film); } };
        if (!was || was === even) return;
        show(even); void change({ even }, () => { if (now.film?.even === even) show(was); });
      },
      setMost: (to: number) => {
        const had = { most: now.most, chose: now.chose, light: now.light };
        Object.assign(now, { most: to, chose: true }); putLimits(now.dim, false); fail(null);
        // It has to hear of the whole screen first
        if (now.narrow) { now.restarted = 0; restart(); return; }
        void change({ most: to }, () => { Object.assign(now, had); putLimits(now.dim, had.light); });
      },
      open: (next: What) => { stop(); now.wrap = false; now.burn = ''; now.at = next.from ?? 0; setAt(now.at); setWhat({ ...next, most: now.most }); },
      again: () => { if (now.wrong?.kind === 'line') void knock().then((yes) => { if (yes && now.wrong) restart(); }); else restart(); },
      wait: () => { Object.assign(now, { patient: Date.now() + LONG, stalls: [], poor: false }); fail(null); setPatience((n) => n + 1); if (now.run) go(); },
      setSmall: (on: boolean) => { now.small = on; putSmall(on); },
      shown: () => { if (!now.seen) probe({ first: Date.now() - now.began }); now.seen = true; },
    };
  }, [now, player, change, stop, tell, restart, fail, setRun, putLimits]);

  const setSubtitle = useCallback((id: string | null) => {
    const f = now.film, find = (x: string | null) => f?.subtitles.find((s) => s.id === x), next = find(id), was = subtitle;
    putSubtitle(id);
    if (!f) return;
    // Those that are pictures come in the picture, so movo has to make it anew
    if (next?.picture || find(was)?.picture) {
      const had = { burn: now.burn, light: now.light }, burn = next?.picture ? next.id : '';
      now.burn = burn;
      void change({ burn, subtitle: id ?? '', ...lights(!!burn) }, () => { now.burn = had.burn; putLimits(now.dim, had.light); putSubtitle(was); });
    } else void play.change(f.id, { subtitle: id ?? '' }).catch(() => {});
  }, [now, subtitle, change, lights, putLimits]);

  // ---------- What came since ----------

  const fresh = useCallback(async () => {
    const f = now.film;
    if (!f) return;
    try {
      const next = await play.now(f.id), was = now.film;
      // While movo changes something for this film, the answer to that says it all
      if (!still(f) || !was || now.changing || now.loading || next.url !== was.url) return;
      now.film = next; setFilm(next);
      const came = next.subtitles.find((s) => s.fresh && s.language && now.sought.has(s.language) && !was.subtitles.some((x) => x.id === s.id));
      if (came) { now.sought.delete(came.language!); choose.current(came.id); }
    } catch { /* The film goes on as it is */ }
  }, [now, still]);
  const choose = useRef(setSubtitle); choose.current = setSubtitle;
  useEffect(() => onLive((topics) => { if (topics.includes('play/now')) void fresh(); }), [fresh]);

  const find = useCallback((code: string) => {
    const f = now.film, name = f?.finds?.find((l) => l.language.code === code)?.language.name ?? code, says = (state: 'looking' | 'none', why: string | null) => { const x = now.film; if (!x || !f || !still(f)) return; now.film = { ...x, finds: x.finds?.map((l) => (l.language.code === code ? { ...l, state, why } : l)) ?? null }; setFilm(now.film); };
    if (!f) return;
    now.sought.add(name); says('looking', null);
    api('POST', `/subtitles/titles/${encodeURIComponent(f.titleId)}/${encodeURIComponent(code)}/look`, f.episode == null ? {} : { season: f.season, episodes: [f.episode] } satisfies SubtitleLook)
      .then(() => fresh()).catch((e: unknown) => { now.sought.delete(name); says('none', e instanceof ApiProblem ? e.message : "That didn't work."); });
  }, [now, still, fresh]);

  const [lent, setLent] = useState(0), spoken = film?.sounds.find((s) => s.on)?.language, chosen = film?.subtitles.find((s) => s.id === subtitle) ?? null, could = !chosen && spoken ? film?.subtitles.find((s) => s.language === spoken && !s.forced && !s.picture) : undefined, help = at < lent ? could : undefined, cues = useWords(chosen?.url ?? help?.url ?? null, at, move), length = film?.length ?? 0;
  const state: Playing['state'] = wrong ? 'failed' : !film ? 'starting' : ended ? 'ended' : moves ? 'playing' : run ? 'waiting' : 'paused';
  probe({ state, at: Math.round(at * 10) / 10, how: film?.how ?? null, sound: player.audioTrack?.name ?? player.audioTrack?.label ?? null, even: film?.even ?? null, sounds: player.availableAudioTracks.length, said: cues.map((c) => c.text).join(' / '), wrong: wrong?.kind ?? null, note, small, episode: film?.episode ?? null, speed, most, ahead: Math.round(ahead) });

  return {
    player,
    playing: {
      film, state, wrong, note, at, length, ahead: Math.max(at, ahead), speed, subtitle: chosen, move, cues, most, light, /* With pictures drawn into it, the whole film is made anew as well */ dim: dim === 'copied' && chosen?.picture ? 'made' : dim, smaller: smaller(most, film?.rate), small, air, ...does, setSubtitle, lend: setLent, lends: !!could, find, fresh, loud,
      intro: !!film?.intro && at >= film.intro.from && at < film.intro.to - 3, credits: !!film && at >= (film.credits ?? Math.max(1, film.length - 10)),
    },
  };
}
