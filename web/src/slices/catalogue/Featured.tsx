import { useEffect, useReducer, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { TitleCard } from '../../api/types';
import { many } from '../../kit';
import { useAsked } from './api';
import { FIRST, have, load, NONE, type Pictures, within } from './pictures';
import { kindOf, length, Rating, Stand } from './pieces';

/* The titles that lead Discover: M.parts.featured of prototype/demo/member.js, with the same markup, words and times. A dot answers at
   once. The picture follows when it is loaded and the change before it is over: first the words go, then the picture and the new words
   come. The bar in the dot that is on is also the clock, and catalogue.css stops it. */
const GO = 160, COME = 640, LATE = 8000;

// ---------- Which one is shown ----------

/** next: chosen, and on its way. was: still behind the new one. stay: somebody chose by hand, so it doesn't move on any more. */
interface Now { id: string; has: Pictures; was: { id: string; has: Pictures } | null; next: string; leaving: boolean; turn: number; stay: boolean }
// Outside the page, so Back from a title finds the same one
let now: Now = { id: '', has: NONE, was: null, next: '', leaving: false, turn: 0, stay: false };

export function useFeatured(all: TitleCard[] = []) {
  const [, draw] = useReducer((n: number) => n + 1, 0), timers = useRef(new Set<number>()), here = useRef(false), busy = useRef(0);
  const t = all.find((x) => x.id === now.id) ?? all[0], ahead = t && all[(all.indexOf(t) + 1) % all.length]!;
  const set = (x: Partial<Now>) => { now = { ...now, ...x }; draw(); };
  const later = (ms: number, f: () => void) => { if (!here.current) return; const n = window.setTimeout(() => { timers.current.delete(n); f(); }, ms); timers.current.add(n); };

  const put = (x: TitleCard) => {
    const more = all.find((o) => o.id === now.next && o !== x), turn = now.turn + 1;
    set({ was: { id: now.id, has: now.has }, id: x.id, has: have.get(x.id) ?? NONE, next: '', leaving: false, turn });
    busy.current = performance.now() + COME;
    later(COME, () => { if (now.turn === turn) set({ was: null }); });
    if (more) show(more);
  };
  const leave = (x: TitleCard) => { set({ leaving: true }); later(GO, () => put(x)); };
  const show = (x: TitleCard, hand?: boolean) => {
    if (hand) set({ stay: true });
    if (x.id === (now.next || now.id)) return;
    set({ next: x.id === now.id && !now.leaving ? '' : x.id });
    if (now.next) void within(LATE, load(x)).then(() => later(Math.max(0, busy.current - performance.now()), () => { if (now.next === x.id && !now.leaving) leave(x); }));
  };

  useEffect(() => {
    here.current = true;
    const mine = timers.current;
    return () => { here.current = false; mine.forEach(clearTimeout); mine.clear(); now = { ...now, was: null, next: '', leaving: false }; };
  }, []);
  // The first one waits a moment for its pictures. When they take longer they come in later
  const id = t?.id;
  useEffect(() => {
    if (!t || now.id === id) return;
    const all = load(t), mine = () => here.current && (now.id === id || !now.next);
    void within(FIRST, all).then(() => { if (mine()) set({ id: t.id, has: have.get(t.id) ?? NONE, was: null }); });
    void all.then(() => { if (mine() && now.id === id && !now.leaving && now.has !== have.get(t.id)) leave(t); });
  }, [id]);
  const go = !now.stay && now.id === id && ahead;
  useEffect(() => { if (go) void load(go); }, [go && go.id]);
  // What can be done with the next one is known before it comes, so its buttons are there with it
  useAsked(now.next || (go ? go.id : id) || '', false, !!id);

  return { all, title: t, show, step: (by: number, hand?: boolean) => { const l = all.length, i = (all.findIndex((x) => x.id === (now.next || id)) + by + l) % l; show(all[i]!, hand); return i; } };
}

// ---------- How it looks ----------

const Layer = ({ id, has, poster, on }: { id?: string; has: Pictures; poster: boolean; on: boolean }) => (
  <div className={`me-wide ${on ? 'on' : ''} ${id && !has.wide ? 'soft' : ''}`}>
    {id && (has.wide ? <img key={id} src={has.wide} alt="" decoding="sync" /> : poster && <i key={id} style={{ backgroundImage: `url('/api/art/${encodeURIComponent(id)}/poster')` }} />)}
  </div>
);

/** over: the line above the name. children: what can be done with the title. */
export function Featured({ of: { all, title, show, step }, over, children }: { of: ReturnType<typeof useFeatured>; over: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null), dots = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number } | null>(null), t = title!, ready = now.id === t.id, { has } = now;
  const size = t.name.length > 40 ? 'longer' : t.name.length > 20 ? 'long' : '', poster = (id?: string) => !!all.find((x) => x.id === id)?.hasPoster;

  useEffect(() => {
    const e = box.current!, main = e.closest('main')!, away = () => document.documentElement.toggleAttribute('data-mo-away', document.hidden);
    const look = () => e.setAttribute('data-mo-at', main.scrollTop > e.offsetHeight - 150 ? 'past' : main.scrollTop > 8 ? 'on' : '');
    look(); away();
    main.addEventListener('scroll', look, { passive: true });
    document.addEventListener('visibilitychange', away);
    return () => { main.removeEventListener('scroll', look); document.removeEventListener('visibilitychange', away); };
  }, []);

  const keys = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (by) { e.preventDefault(); (dots.current!.children[step(by, true)] as HTMLElement).focus(); }
  };
  const lift = (e: PointerEvent) => {
    const x = from.current ? e.clientX - from.current.x : 0, y = from.current ? e.clientY - from.current.y : 0;
    from.current = null;
    if (Math.abs(x) > 44 && Math.abs(x) > Math.abs(y) * 1.5) step(x < 0 ? 1 : -1, true);
  };

  return (
    <section ref={box} className={`me-lead ${now.stay ? 'stay' : ''} ${now.leaving || !ready ? 'leaving' : ''}`} aria-roledescription="carousel" aria-label="Featured" onPointerDown={(e) => { from.current = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null; }} onPointerUp={lift} onPointerCancel={() => { from.current = null; }}>
      <div className="me-room" aria-hidden="true">
        {[0, 1].map((i) => { const on = i === now.turn % 2, x = on ? (ready ? now : null) : now.was; return <Layer key={i} id={x?.id} has={x?.has ?? NONE} poster={poster(x?.id)} on={on && ready} />; })}
      </div>
      <div className="me-post" data-land="lead" aria-hidden="true">{ready && !has.wide && <Stand id={t.id} title={t.name} none={!t.hasPoster} />}</div>
      <div className="me-say" id="lead" role="tabpanel" aria-live={now.stay ? 'polite' : 'off'} aria-label={t.name}>
        <p className="me-over">{over}</p>
        {ready && has.name ? <h2 className="me-logo"><span className="me-sr">{t.name}</span><img src={has.name} alt="" decoding="sync" className={has.dark ? 'dark' : ''} /></h2> : <h2 className={size}>{t.name}</h2>}
        <p className="me-facts">
          <span><span>{kindOf(t.kind)}</span>{t.genres.length > 0 && <span>{t.genres.join(', ')}</span>}</span>
          <span>{t.year && <span>{t.year}</span>}{(t.seasons || t.minutes) && <span>{t.seasons ? many(t.seasons, 'season') : length(t.minutes!)}</span>}{t.rating != null && <Rating of={t.rating} />}</span>
        </p>
        <p className="me-sum">{t.overview}</p>
        {children}
      </div>
      {all.length > 1 && (
        <div ref={dots} className="me-dots" role="tablist" aria-label="What to show here" onKeyDown={keys} onAnimationEnd={(e) => { if (e.animationName === 'me-time') step(1); }}>
          {all.map((x) => { const on = x.id === (now.next || t.id); return <button key={x.id} type="button" role="tab" aria-selected={on} aria-controls="lead" tabIndex={on ? 0 : -1} aria-label={`Show ${x.name}`} onClick={() => show(x, true)}><i><i /></i></button>; })}
        </div>
      )}
    </section>
  );
}
