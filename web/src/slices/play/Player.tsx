import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { api, ApiProblem, queries } from '../../api/client';
import { usePerson } from '../../api/me';
import { Button, useTitle } from '../../kit';
import { app } from '../../kit/modal';
import { titleQuery } from '../catalogue/api';
import { recall, store } from '../catalogue/storage';
import { heard, later, sendLate, useMore } from './api';
import { B } from './B';
import { Bar } from './Bar';
import { placeOf } from './even';
import { film, thread, type Reel, type Trouble } from './film';
import { I } from './icons';
import { About, Chapters, Episodes, Shelf, wordsOf, type LowName } from './Low';
import { Menu, MENUS, nextSmaller, SoundMenu, SpeedMenu, SubsMenu, type MenuName, type Size } from './Menu';
import { Missing, NextOne } from './Next';
import { Said } from './Said';
import { screen } from './screen';
import { useSought } from './sought';
import { useTall } from './tall';
import type { PlayAsk, PlayChange, PlayEven, PlayStart } from '../../api/types';
import { steer } from './steer';
import { clamp, ends, time } from './words';
import { fault, Wrong, type Fault } from './Wrong';

export interface Spot { titleId: string; season?: number; episode?: number; from?: number }
/** The keys of what can be opened. */
const OWN: Record<string, MenuName | LowName | undefined> = { s: 'subs', a: 'sound', i: 'info', e: 'eps' };
interface Like { size: Size; vol: number; mute: boolean }
const like = (): Like => { try { return { size: 'normal', vol: 1, mute: false, ...JSON.parse(recall('movo.play') ?? '{}') as Partial<Like> }; } catch { return { size: 'normal', vol: 1, mute: false }; } };
/* A smaller picture and another speed count until the page is closed: nobody wants the picture for the train at home */
const lately = { most: 0, rate: 1 };

const head = { 'X-Movo': '1', 'Content-Type': 'application/json' };
/** Tells movo that this is over, also while the page closes. */
const quit = (id: string, at?: number) => fetch(`/api/play/${encodeURIComponent(id)}${at === undefined ? '' : `?at=${at.toFixed(1)}`}`, { method: 'DELETE', headers: head, keepalive: true }).then(() => queries.invalidateQueries({ queryKey: ['play'] }), () => undefined);
const phoneFull = (v: HTMLVideoElement) => v as HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/** The room somebody watches in. One film or episode at a time; another one comes in through `of`. */
export function Player({ of, onLeave, onNext }: { of: Spot; onLeave: (done?: boolean) => void; onNext: (e: { season: number; episode: number }) => void }) {
  const me = usePerson(), v = film(), box = useRef<HTMLElement>(null), picture = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<PlayStart | null>(null), [wrong, setWrong] = useState<Fault | null>(null), [waits, setWaits] = useState(true), [on, setOn] = useState(true), [at, setAt] = useState(of.from ?? 0), [had, setHad] = useState(0), [pull, setPull] = useState<number | null>(null);
  const [panel, setPanel] = useState<'' | MenuName | LowName>(''), [ui, setUi] = useState(true), [silent, setSilent] = useState(false), [full, setFull] = useState(false), [small, setSmall] = useState(false), [jumped, setJumped] = useState<{ n: number; by: number; lent: boolean } | null>(null);
  const [sub, setSub] = useState(''), [most, setMost] = useState(lately.most), [rate, setRate] = useState(lately.rate), [mine, setMine] = useState(like), [stay, setStay] = useState(false), [left, setLeft] = useState(10), [shift, setShift] = useState(0), [all, setAll] = useState(false), [lent, setLent] = useState(0);
  /** Counts each time the video gets another address. */
  const [load, setLoad] = useState(0);
  const { titleId, season, episode } = of, more = useMore(titleId, now?.waits?.season);
  /** over: movo already heard that this one has ended. between: the video still shows what was before. place: the last one that was really seen. ready: the video shows this film, and not the one before or its first second. */
  const place = useRef({ at: 0, sure: false }), ready = useRef(false), reel = useRef<Reel | null>(null), turn = useRef(0), between = useRef(false), over = useRef(''), plain = useRef(false), lost = useRef(false), lastSub = useRef(''), /** Even sound that somebody chose just when movo was asked anew */ even = useRef<PlayEven | null>(null), rest = useRef<ReturnType<typeof setTimeout>>(undefined), touch = useRef({ kind: '', x: 0, at: 0 });
  const is = useRef({ now, on, panel, wrong, waits, pull, ui });
  is.current = { now, on, panel, wrong, waits, pull, ui };
  useTitle(now?.name ?? '');

  // ---------- The controls come with a movement and leave after three seconds ----------
  const wake = useCallback((ms = 3000) => {
    setUi(true);
    clearTimeout(rest.current);
    rest.current = setTimeout(() => {
      const s = is.current, f = box.current?.querySelector(':focus-visible');
      if (s.on && !s.panel && !s.wrong && !s.waits && s.pull === null && !f?.closest('.wp-ui')) setUi(false);
    }, ms);
  }, []);
  useEffect(() => { wake(waits ? 3000 : 4200); }, [on, panel, wrong, waits, wake]);
  useEffect(() => () => clearTimeout(rest.current), []);

  // ---------- Beginning ----------
  const begin = useCallback(async (from?: number) => {
    const n = ++turn.current;
    between.current = true; ready.current = false;
    reel.current?.leave();
    setNow(null); setWrong(null); setWaits(true); setSilent(false);
    lost.current = false;
    try {
      await sendLate(me.id).catch(() => undefined);
      const ask: PlayAsk = { titleId, fileId: null, sound: null, season: season ?? null, episode: episode ?? null, from: from ?? null, most: lately.most, screen: await screen(plain.current) };
      let p = await api<PlayStart>('POST', '/play', ask);
      const wish = even.current; even.current = null;
      if (wish && p.even && p.even !== wish && n === turn.current) p = await api<PlayStart>('PUT', `/play/${encodeURIComponent(p.id)}`, { even: wish, from: p.from } satisfies Partial<PlayChange>);
      if (n !== turn.current) { void quit(p.id); return; }
      place.current = { at: p.from, sure: false };
      setSub(p.subtitle ?? ''); setAt(p.from); setHad(p.from); setNow(p); setLoad((l) => l + 1);
    } catch (e) {
      if (n === turn.current) { setWaits(false); setWrong(fault(e)); }
    }
  }, [titleId, season, episode, me.id]);
  useEffect(() => {
    place.current = { at: of.from ?? 0, sure: false };
    plain.current = false;
    setStay(false); setLeft(10); setPanel(''); setShift(0); setLent(0); setOn(true); setAt(of.from ?? 0);
    void begin(of.from);
    return () => { turn.current++; };
  }, [begin]);
  const retry = () => { setOn(true); void begin(place.current.sure || place.current.at ? place.current.at : of.from); };

  /** Another sound, a smaller picture, or subtitles that are drawn into it: the film goes on from here. */
  const change = async (c: Partial<PlayChange>) => {
    const p = is.current.now, n = turn.current;
    if (!p) return;
    setWrong(null);
    // Another sound is in the same film, most of the time. Then the picture goes on
    const heard = c.sound !== undefined || c.even !== undefined, halt = () => { between.current = true; ready.current = false; v.pause(); setWaits(true); };
    if (!heard || (c.even !== undefined && (p.how === 'asIs' || p.oneSound))) halt();
    try {
      const next = await api<PlayStart>('PUT', `/play/${encodeURIComponent(p.id)}`, { ...c, from: place.current.at });
      if (n !== turn.current) return;
      // A player that can't tell the sounds apart reads the list once more, and begins with the one that is on
      const { at: nr, of: all } = placeOf(next);
      if (!heard || next.url !== p.url || !reel.current?.sound(nr, all)) { halt(); setLoad((l) => l + 1); }
      if (!heard) setSub(next.subtitle ?? '');
      setNow(next);
    } catch (e) {
      if (n !== turn.current) return;
      if (c.even) setNow((was) => was && { ...was, even: p.even });
      if (e instanceof ApiProblem && (e.code === 'missing' || e.code === 'late')) { even.current = c.even ?? null; void begin(place.current.at); } else { setWaits(false); setWrong(fault(e)); }
    }
  };

  // ---------- Telling movo where somebody is ----------
  const tell = useCallback(async (playing: boolean, closing = false) => {
    const p = is.current.now, { at, sure } = place.current;
    if (!p || !sure || over.current === p.id) return;
    const spot = { titleId: p.titleId, season: p.season ?? undefined, episode: p.episode ?? undefined };
    if (closing) { void fetch(`/api/play/${encodeURIComponent(p.id)}/place`, { method: 'PUT', headers: head, body: JSON.stringify({ at, playing }), keepalive: true }).catch(() => later(me.id, { ...spot, at, length: p.length })); return; }
    try {
      await api('PUT', `/play/${encodeURIComponent(p.id)}/place`, { at, playing });
      heard(me.id, spot);
      setSilent(false);
      if (lost.current) { lost.current = false; reel.current?.again(); }
    } catch (e) {
      if (!(e instanceof ApiProblem) || is.current.now?.id !== p.id) return;
      if (e.code === 'offline') { later(me.id, { ...spot, at, length: p.length }); lost.current = true; setSilent(true); }
      // movo was started again, or this has been over for a day
      else if (e.code === 'missing' || e.code === 'late') void begin(at);
    }
  }, [begin, me.id]);

  const id = now?.id;
  useEffect(() => {
    if (!id) return;
    const every = setInterval(() => void tell(is.current.on), 10_000), hide = () => { if (document.hidden) void tell(is.current.on, true); };
    const end = () => { if (over.current === id) return; over.current = id; void quit(id, place.current.sure ? place.current.at : undefined); };
    const close = (e: PageTransitionEvent) => { if (e.persisted) void tell(false, true); else end(); };
    document.addEventListener('visibilitychange', hide);
    addEventListener('pagehide', close);
    return () => {
      clearInterval(every);
      document.removeEventListener('visibilitychange', hide);
      removeEventListener('pagehide', close);
      end();
    };
  }, [id, tell]);

  // ---------- The video ----------
  const go = useCallback(() => {
    void v.play().catch((e: DOMException) => { if (e.name === 'NotAllowedError') { setOn(false); setWaits(false); } });
  }, [v]);
  const trouble = useCallback((t: Trouble) => {
    if (t === 'late') { void begin(place.current.at); return; }
    if (t === 'line') {
      lost.current = true;
      // What is here already plays on
      if (ready.current && v.readyState >= 3 && !v.paused) setSilent(true); else { setWaits(false); setWrong({ kind: 'line' }); }
      return;
    }
    // It said it could play this. So it gets what every browser plays, once
    if (!plain.current) { plain.current = true; void begin(place.current.at); return; }
    setWaits(false); setWrong({ kind: 'other' });
  }, [begin, v]);
  const troubles = useRef(trouble);
  troubles.current = trouble;

  useLayoutEffect(() => { picture.current!.append(v); return () => v.remove(); }, [v]);
  // Only a new load puts a film in. With the next episode everything else here is new too, and then the last film would come back for a moment, although movo has closed it
  useEffect(() => {
    const now = is.current.now;
    if (!load || !now) return;
    between.current = false; ready.current = false;
    const r = (reel.current = thread(v, now.url, now.hls, now.from, placeOf(now), (t) => troubles.current(t)));
    return () => { ready.current = false; reel.current = null; r.leave(); };
  }, [load, v]);

  const finish = useRef(() => {});
  useEffect(() => {
    const here = () => {
      const p = is.current.now;
      if (!p || between.current || !v.currentSrc || v.readyState < 1) return false;
      if (ready.current) return true;
      ready.current = v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - p.from) < 5;
      // Told at once, so that a browser that is closed without a word loses ten seconds at most
      if (ready.current) { place.current = { at: v.currentTime, sure: true }; void tell(is.current.on); }
      return ready.current;
    };
    const move = () => {
      if (!here() || v.seeking) return;
      place.current = { at: v.currentTime, sure: true };
      setAt(v.currentTime);
    };
    const got = () => { if (!here()) return; const b = v.buffered, t = v.currentTime; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.5 && b.end(i) >= t) setHad(b.end(i)); };
    const runs = () => { if (here() && v.readyState >= 3) setWaits(false); move(); };
    let seeks: ReturnType<typeof setTimeout> | undefined;
    const on: Record<string, () => void> = {
      timeupdate: () => { move(); got(); if (!v.paused && v.readyState >= 3) setWaits(false); }, progress: got,
      loadedmetadata: () => { v.playbackRate = lately.rate; if (is.current.on) go(); },
      seeking: () => { clearTimeout(seeks); seeks = setTimeout(() => { if (v.seeking && !between.current) on.waiting(); }, 400); },
      waiting: () => { if (lost.current) setWrong({ kind: 'line' }); else setWaits(true); }, playing: runs, canplay: runs, seeked: runs,
      play: () => { if (ready.current) setOn(true); },
      pause: () => { if (ready.current && !v.ended && !v.seeking) { setOn(false); move(); void tell(false); } },
      ended: () => { if (ready.current) finish.current(); },
      enterpictureinpicture: () => setSmall(true), leavepictureinpicture: () => setSmall(false),
    };
    for (const [k, f] of Object.entries(on)) v.addEventListener(k, f);
    return () => { clearTimeout(seeks); for (const [k, f] of Object.entries(on)) v.removeEventListener(k, f); };
  }, [v, go, tell]);
  useEffect(() => { v.volume = mine.vol; v.muted = mine.mute; store('movo.play', JSON.stringify(mine)); }, [v, mine]);
  useEffect(() => { lately.rate = rate; v.playbackRate = rate; }, [v, rate]);

  // ---------- It takes too long, or movo is away ----------
  useEffect(() => {
    if (!waits || wrong || !now || !on) return;
    const t = setTimeout(() => void api('GET', '/me').then(() => setWrong({ kind: 'slow' }), () => setWrong({ kind: 'line' })), 20_000);
    return () => clearTimeout(t);
  }, [waits, wrong, now, on]);
  const back = useRef(retry);
  back.current = retry;
  useEffect(() => {
    if (wrong?.kind !== 'line') return;
    const t = setInterval(() => void api('GET', '/me').then(() => back.current(), () => undefined), 3000);
    return () => clearInterval(t);
  }, [wrong]);

  // ---------- What somebody does ----------
  const words = now ? wordsOf(now) : [];
  const length = now?.length ?? 0, seek = (to: number) => {
    const s = clamp(to, 0, Math.max(0, length - 0.5));
    if (!now || !ready.current) return;
    v.currentTime = s;
    place.current = { at: s, sure: true };
    setAt(s); wake();
  };
  // What did they say? Going back without subtitles brings them until one is there again
  const spoken = now?.sounds.find((s) => s.on)?.language, could = !sub && spoken ? now?.subtitles.find((s) => s.language === spoken && !s.forced && !s.picture) : undefined;
  const jump = (by: number) => { const lend = by < 0 && !!could && ready.current; if (lend) setLent(Math.max(at < lent ? lent : 0, v.currentTime)); seek(v.currentTime + by); setJumped({ n: (jumped?.n ?? 0) + 1, by, lent: lend }); };
  const toggle = () => { if (wrong) return; if (on) { setOn(false); if (ready.current) v.pause(); } else { setOn(true); if (now) go(); } wake(); };
  const setVol = (vol: number) => setMine((m) => ({ ...m, vol: clamp(vol, 0, 1), mute: vol <= 0 }));
  const mute = () => setMine((m) => (m.mute ? { ...m, mute: false, vol: m.vol || 0.5 } : { ...m, mute: true }));
  const open = (p: MenuName | LowName) => { if (panel === p) shut(); else if (now && (p !== 'eps' || words.some(([k]) => k === 'eps'))) setPanel(p); };
  const shut = () => { const was = panel; setPanel(''); if (was) requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`.wp-p${was}`)?.focus({ preventScroll: true })); };
  const choose = (s: string, of = now) => {
    if (!of || s === sub) return;
    const to = of.subtitles.find((x) => x.id === s), from = of.subtitles.find((x) => x.id === sub);
    setSub(s);
    if (sub) lastSub.current = sub;
    if (to?.picture) void change({ burn: s }); else if (from?.picture) void change({ burn: '', subtitle: s });
    else void api('PUT', `/play/${encodeURIComponent(of.id)}`, { subtitle: s }).catch(() => undefined);
  };
  const onOff = () => { const l = now?.subtitles.filter((s) => !s.picture) ?? []; choose(sub ? '' : l.find((s) => s.id === lastSub.current)?.id ?? l.find((s) => !s.forced)?.id ?? l[0]?.id ?? ''); };
  const find = useSought(now, setNow, choose);
  const less = nextSmaller(most, now?.rate), smaller = (m: number) => { lately.most = m; setMost(m); setPanel(''); void change({ most: m }); };
  const pip = 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled, canFull = document.fullscreenEnabled || !!phoneFull(v).webkitEnterFullscreen;
  const window_ = () => void (document.pictureInPictureElement ? document.exitPictureInPicture() : v.requestPictureInPicture()).catch(() => undefined);
  const wide = () => { if (document.fullscreenElement) void document.exitFullscreen(); else if (document.fullscreenEnabled) void app().requestFullscreen().catch(() => undefined); else phoneFull(v).webkitEnterFullscreen?.(); };
  const leave = (done?: boolean) => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => undefined); onLeave(done); };
  const next = () => { if (now?.next) onNext(now.next); };
  /** To a chapter, or to the beginning: what was open closes, and the keys go to the film again. */
  const leap = (to: number) => { setPanel(''); seek(to); box.current!.focus({ preventScroll: true }); };

  // ---------- The next episode ----------
  const mark = !now ? Infinity : now.next ? now.credits ?? length - 10 : now.waits ? now.credits ?? length - 30 : Infinity, near = at >= mark && !panel && !wrong && pull === null, goesOn = near && !!now?.next, lacks = near && !!now?.waits && !stay;
  useEffect(() => { if (at < mark) { setStay(false); setLeft(10); } }, [at < mark]);
  const nextNow = useRef(next);
  nextNow.current = next;
  useEffect(() => {
    if (!goesOn || stay || !on || waits) return;
    const t = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(t);
  }, [goesOn, stay, on, waits]);
  useEffect(() => { if (left <= 0) nextNow.current(); }, [left <= 0]);
  finish.current = () => { if (stay || now?.waits) { setOn(false); return; } if (now?.next) next(); else leave(true); };

  // ---------- The room ----------
  useEffect(() => {
    const page = app().querySelector<HTMLElement>(':scope > .page'), change = () => setFull(!!document.fullscreenElement);
    if (page) page.inert = true;
    box.current!.focus({ preventScroll: true });
    document.addEventListener('fullscreenchange', change);
    return () => { if (page) page.inert = false; document.removeEventListener('fullscreenchange', change); };
  }, []);
  // The buttons on a keyboard, on headphones and on a locked phone
  const acts = useRef({ toggle, jump, seek, next });
  acts.current = { toggle, jump, seek, next };
  useEffect(() => {
    const m = navigator.mediaSession;
    if (!now || !m) return;
    const art = `/api/art/${encodeURIComponent(now.titleId)}/poster`, set = (k: MediaSessionAction, f: MediaSessionActionHandler | null) => { try { m.setActionHandler(k, f); } catch { /* This browser doesn't know it */ } };
    m.metadata = new MediaMetadata({ title: now.episodeName ?? now.name, artist: now.season !== null ? `${now.name}, season ${now.season}, episode ${now.episode}` : 'movo', artwork: [{ src: art }] });
    set('play', () => { if (!is.current.on) acts.current.toggle(); }); set('pause', () => { if (is.current.on) acts.current.toggle(); });
    set('seekbackward', () => acts.current.jump(-10)); set('seekforward', () => acts.current.jump(10)); set('seekto', (d) => { if (d.seekTime != null) acts.current.seek(d.seekTime); }); set('nexttrack', now.next ? () => acts.current.next() : null);
    return () => { m.metadata = null; for (const k of ['play', 'pause', 'seekbackward', 'seekforward', 'seekto', 'nexttrack'] as const) set(k, null); };
  }, [now]);

  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, t = e.target as HTMLElement, button = t.closest('button:not(.wp-press)'), run = (f: () => void) => { e.preventDefault(); f(); };
    if (k === 'Tab') {
      wake(6000);
      const all = [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), input, [tabindex="0"]')].filter((n) => n.offsetWidth && getComputedStyle(n).visibility !== 'hidden'), i = all.indexOf(document.activeElement as HTMLElement);
      // Moved by hand, because Safari's Tab skips buttons
      if (all.length) run(() => all.at(e.shiftKey ? (i < 0 ? -1 : i - 1) : (i + 1) % all.length)!.focus());
      return;
    }
    if (k === 'Escape') { run(() => (panel ? shut() : leave())); return; }
    if (wrong) return;
    if ((k === ' ' && !button) || k === 'k') run(toggle);
    else if (OWN[k]) run(() => open(OWN[k]!));
    else if (panel && k.startsWith('Arrow')) run(() => steer(box.current!, panel, k));
    else if (t.matches('input[type="range"]') && /^(Arrow|Home|End)/.test(k)) wake();
    else if (k === 'ArrowLeft' || k === 'ArrowRight') run(() => jump(k === 'ArrowLeft' ? -10 : 10));
    else if (k === 'ArrowUp' || k === 'ArrowDown') run(() => { setVol((mine.mute ? 0 : mine.vol) + (k === 'ArrowUp' ? 0.1 : -0.1)); wake(); });
    else if ((k === 'Home' || k === 'End') && t.closest('.wp-bar')) run(() => seek(k === 'Home' ? 0 : length - 15));
    else if (k === 'f' && canFull) run(wide); else if (k === 'm') run(() => { mute(); wake(); }); else if (k === 'c') run(() => { onOff(); wake(); }); else if (k === 'p' && pip) run(window_); else if (k === 'n' && now?.next) run(next);
  };
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);

  /** With a mouse a press stops and goes on. With a finger it shows and hides the controls, and two on a side jump. */
  const press = () => {
    if (panel) { shut(); return; }
    if (touch.current.kind !== 'touch') { toggle(); return; }
    const r = box.current!.getBoundingClientRect(), u = (touch.current.x - r.left) / r.width, side = u < 0.34 ? -10 : u > 0.66 ? 10 : 0, t = Date.now(), twice = t - touch.current.at < 320;
    touch.current.at = side && twice ? 0 : t;
    if (side && twice) jump(side); else if (ui && on) setUi(false); else wake();
  };
  const feel = (e: PointerEvent) => { touch.current.kind = e.pointerType; touch.current.x = e.clientX; };

  // It didn't begin: there is no place to show, and only its page knows the name
  const none = !now && !!wrong, about = useQuery({ ...titleQuery(of.titleId), enabled: none }).data;
  const see = pull ?? at, name = now?.name ?? about?.name ?? '', level = mine.mute ? 0 : Math.round(mine.vol * 100), plays = on && !wrong && !waits, chosen = now?.subtitles.find((s) => s.id === sub), helps = !chosen && at < lent ? could : undefined, intro = now?.intro, skips = !!intro && at >= intro.from && at < intro.to - 3 && !wrong && !panel;
  const menu = MENUS.find(([k]) => k === panel)?.[0], low = panel === 'info' || panel === 'eps' ? panel : '', lastMenu = useRef<MenuName>('subs'), seen = useRef({ info: false, eps: false });
  // What was open stays in the page, so it can fade
  if (menu) lastMenu.current = menu;
  if (low) seen.current[low] = true;
  useTall(box, wrong ? '' : low, `${!!now} ${goesOn} ${lacks} ${skips} ${low}`);
  // The three large buttons go while the small window is open, so the keyboard goes to the way back, and from there to the middle again
  useLayoutEffect(() => {
    const f = document.activeElement, far = box.current!.querySelector('.wp-apart'), mid = box.current!.querySelector('.wp-mid');
    if (small && mid?.contains(f)) far?.querySelector<HTMLElement>('.b')?.focus({ preventScroll: true });
    else if (!small && f === document.body) mid?.querySelector<HTMLElement>('.wp-play')?.focus({ preventScroll: true });
  }, [small]);
  return createPortal(
    <section
      ref={box} className="wp wn wn-web" tabIndex={-1} role="region" aria-label={name ? `${name}, playing` : 'Player'} data-ui={ui || !on || wrong || waits || panel ? 'on' : 'off'} data-state={plays ? 'on' : 'off'} data-panel={wrong ? '' : panel} data-menu={(!!menu && !wrong) || undefined} data-low={(!!low && !wrong) || undefined} data-wait={(waits && !wrong) || undefined} data-next={goesOn || lacks || undefined} data-none={none || undefined} data-lent={!!helps || undefined}
      onPointerMove={(e) => { if (e.pointerType === 'mouse') wake(); }} onPointerDownCapture={feel} onPointerLeave={() => wake(900)} onFocus={(e) => { if (e.target.closest('.wp-ui')) wake(); }}
    >
      <div ref={picture} className="wp-picture" style={small ? { visibility: 'hidden' } : undefined} />
      <Said film={v} of={wrong || small ? undefined : chosen ?? helps} size={mine.size} shift={shift} />
      {/* A press here leaves the focus where it is, or a tap would count as moving around */}
      <button type="button" className="wp-press" tabIndex={-1} aria-hidden="true" onMouseDown={(e) => e.preventDefault()} onClick={press} />
      {small && <div className="wp-apart"><I name="small" /><b>It plays in the small window</b><p>You can go on with something else meanwhile.</p><Button main onClick={window_}>Bring it back</Button></div>}
      <div className="wp-ui">
        <div className="wp-shade" />
        <header>
          <B name="Close" sign="close" cap="Esc" className="wn-glass" onClick={() => leave()} />{pip && <B name="Small window" sign="small" cap="P" press="p" className="wn-glass" onClick={window_} />}<span className="ww-gap" />
          <span className="ww-loud wn-glass"><B name={mine.mute ? 'Sound on' : 'Sound off'} sign={mine.mute ? 'mute' : 'sound'} cap="M" press="m" className="wp-mute" onClick={mute} /><span className="wp-vol"><input type="range" min={0} max={100} aria-label="Volume" value={level} style={{ '--v': `${level}%` } as React.CSSProperties} onChange={(e) => setVol(Number(e.target.value) / 100)} /></span></span>
          {canFull && <B name={full ? 'Leave full screen' : 'Full screen'} sign={full ? 'unfull' : 'full'} cap="F" press="f" className="wp-full wp-end-r wn-glass" onClick={wide} />}
        </header>
        <div className="wp-mid">
          <B name="Ten seconds back" sign="back10" cap="←" press="ArrowLeft" className="wp-ten wn-glass" onClick={() => jump(-10)} /><B name={on ? 'Pause' : 'Play'} sign={on ? 'pause' : 'play'} cap="Space" press="Space" className="wp-play wn-glass" onClick={toggle} /><B name="Ten seconds on" sign="on10" cap="→" press="ArrowRight" className="wp-ten wn-glass" onClick={() => jump(10)} />
        </div>
        <div className="ww-low">
          <div className="ww-head">
            <div className="ww-top">
              <div className="wp-title"><b>{name}</b><small>{now?.season != null && <span>{`S${now.season} E${now.episode}${now.episodeName ? ` · ${now.episodeName}` : ''}`}</span>}{now && <span className="wp-ends">{`Ends at ${ends((length - see) / rate)}`}</span>}</small></div>
              <div className="wn-pill wn-glass" role="group" aria-label="Speed, sound and subtitles">{MENUS.map(([k, sign, says, key]) => <B key={k} name={says} sign={sign} cap={key} press={key?.toLowerCase()} className={`wp-p${k} wp-end-r`} aria-haspopup="dialog" aria-expanded={panel === k} onClick={() => open(k)} />)}</div>
            </div>
            <div className="wp-time"><span className="wp-t">{time(see)}</span><Bar at={see} had={had} length={length} chapters={now?.chapters ?? []} strip={now?.strip ?? null} series={now?.season != null} onPull={setPull} onSeek={seek} /><span className="wp-t">{`-${time(length - see)}`}</span></div>
            <div className="wn-words">{words.map(([k, says, key]) => <button key={k} type="button" className={`wn-word wn-glass wp-p${k}`} data-word={k} aria-keyshortcuts={key.toLowerCase()} aria-expanded={k === 'next' ? undefined : panel === k} onClick={() => (k === 'next' ? next() : open(k))}>{says}<i className="wp-tip" aria-hidden="true">{says}<kbd>{key}</kbd></i></button>)}</div>
          </div>
          {now && seen.current.eps ? <Shelf open={low === 'eps'}>{now.season !== null ? <Episodes of={now} at={at} onEpisode={onNext} /> : <Chapters of={now} at={at} onPart={leap} />}</Shelf> : <div className="ww-shelf" />}
          {now && seen.current.info ? <About of={now} open={low === 'info'} onFirst={() => leap(0)} /> : <div className="wn-about" />}
        </div>
      </div>
      {now && (
        <Menu key={lastMenu.current} kind={lastMenu.current} open={!!menu && !wrong}>
          {lastMenu.current === 'sound' ? <SoundMenu of={now} onSound={(s) => { if (!now.sounds.find((x) => x.id === s)?.on) void change({ sound: s }); }} onEven={(even) => { if (now.even !== even) { setNow({ ...now, even }); void change({ even }); } }} onClose={shut} />
            : lastMenu.current === 'speed' ? <SpeedMenu of={now} most={most} rate={rate} onMost={(m) => { if (m !== most) smaller(m); }} onRate={setRate} />
            : <SubsMenu of={now} sub={sub} size={mine.size} shift={shift} all={all} onSub={(s) => choose(s)} onSize={(size) => setMine((m) => ({ ...m, size }))} onShift={(by) => setShift((n) => clamp(n + by, -10, 10))} onFind={find} onAll={() => setAll(true)} />}
        </Menu>
      )}
      {skips && <Button className="wp-skip wn-glass" onClick={() => { seek(intro.to); box.current!.focus({ preventScroll: true }); }}>Skip the intro</Button>}
      {goesOn && now?.next && <NextOne of={now.next} titleId={titleId} left={left} stay={stay} onGo={next} onStay={() => { setStay(true); box.current!.focus({ preventScroll: true }); }} />}
      {lacks && now?.waits && <Missing of={now.waits} more={more} onStay={() => setStay(true)} />}
      {jumped && <span key={jumped.n} className="wp-jump wn-glass go" data-side={jumped.by < 0 ? 'l' : 'r'} aria-hidden="true">{jumped.by < 0 ? `10 seconds back${jumped.lent ? ', with subtitles' : ''}` : '10 seconds on'}</span>}
      <div className="wp-say" role="status">{silent && !wrong && <><I name="wifioff" /><span>No connection to movo<small>What is here already plays on</small></span></>}</div>
      <div className="wp-more">
        {wrong ? <Wrong of={wrong} titleId={titleId} how={now?.how} at={place.current.at} onRetry={() => (wrong.kind === 'slow' ? setWrong(null) : retry())} onLess={less === undefined ? undefined : () => smaller(less)} onLeave={() => leave()} />
          : waits ? <Slow convert={now?.how === 'convert'} /> : null}
      </div>
    </section>,
    app(),
  );
}

/** Nothing for a moment, then a wheel, and after five seconds a word. */
function Slow({ convert }: { convert: boolean }) {
  const [long, setLong] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLong(true), 5000); return () => clearTimeout(t); }, []);
  return <div className="wp-wait" role="status"><i className="spin" /><p>{long ? (convert ? 'movo converts the film for this browser. The beginning takes longest.' : 'Still loading') : ''}</p></div>;
}
