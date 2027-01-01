import { notifyManager } from '@tanstack/react-query';
import { calm as less } from '../theme';
import { ICONS } from './icons';

/* How things move, after prototype/demo/motion.js and with the same numbers. take() notes where everything is before a change, after()
   moves it from there. The page is always final at once. This plays on top of it, uses only transform and opacity, never takes a press
   away and gives way to the next change. With less movement only short fades are left. Springs and still styles: motion.css.

   It works on what is drawn, so a page only has to name things:
   - data-k on what can move, come or go on a page (Row and Group have one by themselves). The same name in another list: it is carried there.
   - <Poster land> or data-land around it: the pressed poster flies there, and home again on the way back. data-land="full" melts into a large one. */
interface Box { x: number; y: number; w: number; h: number }
interface Play { ms: number; wait?: number; ease?: 'glide' | 'snap' | 'pop' | 'soft' | 'leave'; hold?: boolean; calm?: Keyframe[]; on?: string }
interface Press { el: Element; r: Box; text: string; at: number; poster?: { el: HTMLElement; id: string; r: Box; k: string } }
type Way = 'in' | 'out' | 'side';
type Seen = readonly [Element, number, number][];

const TRACK = '.page [data-k], .over [data-k]', LAND = '[data-land] .poster, .poster[data-land], .me-hero .poster, .ad-top .poster';
const LISTS = '.me-shelf, .shelf, .me-ways', BAD = '.note.fail, .note.need, .err, li.bad, .tag.fail, .at-it.fail, .at-it.need', ON = '[aria-pressed="true"], [aria-current]';
// Only a button that says it works on something ends in a tick. One that waits a moment for the server doesn't
const WORKING = /^(?!Nothing)[A-Z][a-z]+ing\b/;
const root = document.documentElement;
/** What was scrolled since the last look. Nothing in it glides, because where it was noted isn't where it was seen last. */
const rolled = new Set<Node>();
let el: HTMLElement, s: Snap | undefined, press: Press | undefined, typed = -9999, words = '', dragged = 0;

// ---------- Tools ----------
const eases: Record<string, string> = {}, ease = (n: string) => (eases[n] ||= getComputedStyle(root).getPropertyValue(`--mo-${n}`).trim() || 'ease-out');

/** calm: what to play with less movement. Without it only the opacity is left, and nothing if there is none. */
function anim(n: Element | null | undefined, frames: Keyframe[], o: Play, done?: () => void) {
  const still = less(), f = still ? o.calm ?? frames.filter((x) => x.opacity !== undefined).map((x) => ({ opacity: x.opacity! })) : frames;
  if (!n || f.length < 2) { done?.(); return null; }
  const a = n.animate(f, { duration: still ? Math.min(o.ms, 160) : o.ms, delay: still ? 0 : o.wait ?? 0, easing: still ? 'linear' : ease(o.ease ?? 'glide'), fill: o.hold ? 'both' : 'backwards', pseudoElement: o.on });
  if (done) a.finished.then(done, done);
  return a;
}
const live = new Set<Animation>(), moves = new WeakMap<Element, Animation>(), comes = new WeakMap<Element, Animation>();
/** Where something glides to, and how. */
const goes = new WeakMap<Animation, { to: Box; frames: Keyframe[] }>();
function run(n: Element | null | undefined, f: Keyframe[], o: Play, done?: () => void) { let a: Animation | null = null; a = anim(n, f, o, () => { if (a) live.delete(a); done?.(); }); if (a) live.add(a); }

const put = (n: Element | Range): Box => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const inView = (r: Box, m = 30) => r.w > 0 && r.h > 0 && r.y < el.offsetHeight + m && r.y + r.h > -m && r.x < el.offsetWidth + m && r.x + r.w > -m;
const make = (cls: string, html = '') => { const n = document.createElement('div'); n.className = cls; n.innerHTML = html; return n; };
const set = <T extends HTMLElement>(n: T, r: Box) => { Object.assign(n.style, { position: 'absolute', left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, margin: 0 }); return n; };
const page = () => el.querySelector<HTMLElement>(':scope > .page')!, low = () => el.offsetWidth <= 720;
const all = (q: string, from: ParentNode = el) => [...from.querySelectorAll<HTMLElement>(q)].filter((n) => !n.closest('.mo-fx'));
const kOf = (n: Element) => n.closest<HTMLElement>('[data-k]')?.dataset.k ?? '';
/* In a narrow menu the chosen one can be hidden behind More, which is then marked itself */
const chosen = (g: Element) => [...g.querySelectorAll<HTMLElement>(ON)].find((n) => n.offsetWidth);
const tracked = (n: Element) => !n.matches('main, .light, .page, .sheet, .su-in, .su-wall *');

/* Three layers of its own: under the page, over the page but under the bars, and on top of everything */
const layers: Record<string, HTMLElement> = {};
function layer(k: 'under' | 'over' | 'top') {
  if (!layers[k]?.isConnected) { const l = (layers[k] = make(`mo-fx mo-${k}`)); l.inert = true; l.setAttribute('aria-hidden', 'true'); el.append(l); }
  return layers[k]!;
}
/* What has left the page plays its last part, and must not answer to anything any more */
function mute<T extends Element>(n: T): T {
  // A frame would load once more in its new place, and a trailer that was left would play again
  n.querySelectorAll('iframe').forEach((f) => f.remove());
  for (const e of [n, ...n.querySelectorAll('*')]) for (const a of ['aria-modal', 'id', 'role', 'aria-live', 'for', 'form', 'name', 'autofocus', 'data-scroll']) e.removeAttribute(a);
  return n;
}
const scrolled = (n: Element): Seen => [n, ...n.querySelectorAll('*')].filter((e) => e.scrollTop || e.scrollLeft).map((e) => [e, e.scrollLeft, e.scrollTop]);
const back = (l: Seen) => l.forEach(([e, x, y]) => { e.scrollLeft = x; e.scrollTop = y; });
const spot = () => (history.state as { idx?: number } | null)?.idx ?? 0;

// ---------- Before a change ----------
function take() {
  rolled.clear();
  const p = page(), main = p.querySelector('main'), posters = new Map<string, { r: Box; k: string }>(), heroes = new Map<string, Box & { soft: boolean }>(), rects = new Map<HTMLElement, Box>();
  for (const n of all('.poster[data-p]', p)) { const r = put(n), id = n.dataset.p!; if (!inView(r, 0)) continue; if (!posters.has(id)) posters.set(id, { r, k: kOf(n) }); if (n.matches(LAND) && !heroes.has(id)) heroes.set(id, { ...r, soft: !!n.closest('[data-ghost], .ti-post[data-land="full"]') }); }
  for (const n of all(TRACK)) if (tracked(n)) { const r = put(n); if (inView(r, 200)) rects.set(n, r); }
  const overs = [...el.querySelectorAll(':scope > .over')];
  return {
    path: p.dataset.path, k: p.dataset.k ?? '', deep: 'deep' in p.dataset, subject: p.querySelector<HTMLElement>(LAND)?.dataset.p,
    wide: wideOf(p), light: p.querySelector(':scope > .light'), css: p.getAttribute('style') ?? '', lit: p.dataset.lit, r: main && put(main), scroll: scrolled(p), posters, heroes, rects,
    sheet: overs.some((o) => o.querySelector('.sheet')), overScroll: overs.flatMap((o) => [...scrolled(o)]), toastTop: el.querySelector<HTMLElement>(':scope > .toasts')?.offsetTop ?? 0, pill: el.querySelector<HTMLElement>(':scope > .toasts > .toast')?.offsetWidth ?? 0,
    thumbs: new Map(all('.seg, .side').map((g) => { const on = chosen(g); return [g, on && put(on)] as const; })),
    frames: new Map(all('.frames[data-f]').map((n) => [n.dataset.f, +n.dataset.n!])), wrong: new Set(all('.field.wrong')),
    busy: all('.b.busy').filter((n) => WORKING.test(n.textContent!.trim())).map((n) => ({ n, r: put(n) })), bad: all(BAD).length, ticks: new Map(all('[aria-checked]').map((n) => [n, n.getAttribute('aria-checked')])),
  };
}
type Snap = ReturnType<typeof take>;

// ---------- After it ----------
const been = new Set<string>();
let settled: ReturnType<typeof setTimeout> | undefined, at: string | undefined, waits: string | undefined, wish: { id: string; from: Box; until: number } | undefined, arrived = 0, here = 0;

function after(records: MutationRecord[]) {
  // What moves in the player it moves itself, several times a second
  const own = (n: Node) => !!(n instanceof Element ? n : n.parentElement)?.closest('.mo-fx, .wp');
  const mine = records.filter((r) => !own(r.target) && !(r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every((n) => own(n) || (n instanceof Element && n.matches('.mo-fx')))));
  if (!mine.length) return;
  const was = s, p = page(), gone = mine.flatMap((r) => [...r.removedNodes].filter((n): n is HTMLElement => n instanceof HTMLElement && !n.isConnected).map((n) => [n, r.target as Element] as const));
  if (p && p.dataset.at !== at) { if (waits !== undefined) been.add(waits); at = p.dataset.at; waits = at === undefined || been.has(at) ? undefined : at; }
  if (was && p) {
    const text = mine.filter((r) => r.type === 'characterData' && r.oldValue !== null).map((r) => [r.target as Text, r.oldValue!, (r.target as Text).data] as const), nav = was.path !== p.dataset.path, lift: { by?: [number, number] } = {};
    if (press && performance.now() - press.at > 4000) press = undefined;
    // The small things first: they measure where things end up, and nothing is moving yet
    details(was, nav, text);
    if (nav) go(was, gone);
    else {
      // What somebody types or chooses changes a list, and that never glides. The answer to it can take a moment
      if (performance.now() - typed > 1500) slide(was, lift, performance.now() - arrived < 600 || gone.some(([n]) => n.matches('.loading') || n.querySelector('.loading')));
      if (wish) { const land = performance.now() < wish.until && all(LAND, p).find((n) => n.dataset.p === wish!.id); if (land) flight(land, wish.from); if (land || performance.now() > wish.until) wish = undefined; }
      glow(was);
    }
    overlays(was, gone.map(([n]) => n));
    if (press?.el.matches('[data-tick]') && !press.el.isConnected) { done(press.r, lift.by); press = undefined; }
  }
  if (p && waits !== undefined) arrive();
  // The address changes before its page is drawn, so only what is on screen counts
  if (p?.dataset.path === location.pathname) here = spot();
  s = p ? take() : undefined;
  // That was noted while things were on their way. Once they have arrived it is noted again
  clearTimeout(settled); settled = setTimeout(() => { if (page()) s = take(); }, 480);
}

/* The first time a page is seen its posters come in one after another. Never again after that */
function arrive() {
  const lists = all(LISTS, page()); let row = 0;
  if (!lists.length) return;
  been.add(waits!); waits = undefined; if (less()) return;
  for (const l of lists) { const on = [...l.children].filter((n) => inView(put(n), 0)).slice(0, 9); on.forEach((n, i) => run(n, [{ opacity: 0, translate: '0 18px' }, { opacity: 1, translate: '0 0' }], { ms: 320, wait: row * 30 + i * 22 })); if (on.length && ++row > 3) break; }
}

// ---------- From one page to another ----------
function settle() {
  [...live].forEach((a) => a.cancel()); live.clear();
  layers.under?.replaceChildren(); layers.over?.replaceChildren(); layers.top?.querySelectorAll('.mo-fly').forEach((n) => n.remove());
}
function go(was: Snap, gone: (readonly [HTMLElement, Element])[]) {
  const p = page(), main = p.querySelector<HTMLElement>('main') ?? p.querySelector<HTMLElement>('.bare') ?? p, side = !!press?.el.closest('.side, .sheet'), home = spot() < here || !!press?.el.matches('[data-back]');
  const way: Way = !side && was.deep && home ? 'out' : side || home || !('deep' in p.dataset) ? 'side' : 'in';
  // The old page, as it was, in a layer of its own
  const old = make('page mo-old'); if (was.lit) old.dataset.lit = was.lit; old.style.cssText = was.css; old.dataset.k = was.k;
  for (const [n, from] of gone) {
    if (n.matches('.light') || !from.matches('.page, .web-shell, .bare')) continue;
    mute(n);
    if (from.matches('.web-shell') && was.r) { const h = set(make('mo-at'), was.r); h.append(n); old.append(h); }
    else if (from.matches('.bare')) (old.querySelector('.bare') ?? old.appendChild(make('bare'))).append(n);
    else old.append(n);
  }
  const id = way === 'out' ? was.subject : p.querySelector<HTMLElement>(LAND)?.dataset.p ?? press?.poster?.id, from = id && way !== 'side' ? start(was, id, way) : undefined;
  settle();
  if (way !== 'side' && !press?.poster && main !== p && stays(was, main, old)) { glow(was); if (waits !== undefined) { been.add(waits); waits = undefined; } arrived = performance.now(); press = undefined; return; }
  layer('under').append(old); back(was.scroll);
  if (id && from && travel(was, id, way, main, from)) { if (way === 'in' && press?.poster) press.poster.el.style.visibility = 'hidden'; if (way === 'out') old.querySelectorAll<HTMLElement>(LAND).forEach((n) => { n.style.visibility = 'hidden'; }); }
  run(old, [{ opacity: 1 }, { opacity: 0 }], { ms: 110, hold: true }, () => old.remove());
  run(main, [{ opacity: 0, translate: way === 'side' ? '0 8px' : '0', scale: way === 'in' ? 0.985 : way === 'out' ? 1.012 : 1 }, { opacity: 1, translate: '0 0', scale: 1 }], { ms: 260, wait: 50 });
  glow(was);
  if (way === 'out' && waits !== undefined) { been.add(waits); waits = undefined; }
  arrived = performance.now(); press = undefined;
}
/* From the top of Discover to a title and back: the picture is the same one, so it stays, and only what is around it changes. The lettering glides to its
   new place, the other words leave and arrive */
const PIC = '.me-wide.on > img, .ti-wide > img', LETTERS = '.me-logo > img, .ti-logo > img';
/** Where the picture itself is, also the part its frame cuts off. */
function drawn(i: HTMLImageElement, r: Box) {
  const [x = 0, y = 0] = getComputedStyle(i).objectPosition.split(' ').map((n) => parseFloat(n) / 100), k = Math.max(r.w / i.naturalWidth, r.h / i.naturalHeight), w = i.naturalWidth * k;
  return { x: r.x + (r.w - w) * x, y: r.y + (r.h - i.naturalHeight * k) * y, w };
}
function wideOf(p: HTMLElement) {
  const i = p.querySelector<HTMLImageElement>(PIC), l = p.querySelector(LETTERS);
  if (!i?.naturalWidth || p.querySelector('.ti-tube')) return null;
  const r = put(i);
  return r.y + r.h > 160 ? { src: i.src, at: drawn(i, r), letters: l && put(l) } : null;
}
function stays(was: Snap, main: HTMLElement, old: HTMLElement) {
  const i = main.querySelector<HTMLImageElement>(PIC);
  if (!was.wide || !i?.naturalWidth || i.src !== was.wide.src) return false;
  i.getAnimations().forEach((x) => x.finish());
  const r = put(i); if (r.y + r.h < 160) return false;
  const a = was.wide.at, b = drawn(i, r), z = a.w / b.w, x = a.x - r.x - (b.x - r.x) * z, y = a.y - r.y - (b.y - r.y) * z, l = main.querySelector<HTMLElement>(LETTERS), from = was.wide.letters;
  old.classList.add('ti-left'); layer('over').append(old); back(was.scroll);
  if (Math.abs(z - 1) > 0.004 || Math.abs(x) + Math.abs(y) > 1.5) { i.style.transformOrigin = '0 0'; run(i, [{ transform: `translate(${x}px, ${y}px) scale(${z})` }, { transform: 'none' }], { ms: 620 }); }
  if (l && from) { const to = put(l), left = old.querySelector<HTMLElement>(LETTERS); if (left) left.style.visibility = 'hidden'; l.style.transformOrigin = '0 0'; run(l, [{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.w / to.w})` }, { transform: 'none' }], { ms: 460 }); }
  run(old, [{ opacity: 1 }, { opacity: 0 }], { ms: 140, hold: true, ease: 'soft' }, () => old.remove());
  come(main); main.querySelectorAll('.me-dots, .topbar').forEach((n) => run(n, [{ opacity: 0 }, { opacity: 1 }], { ms: 320, wait: 90 }));
  return true;
}
/** The words on the picture come one after another, and what is below them fades in. For a page that had to ask first, once it knows. but: what stood there already. */
export function come(main: HTMLElement, but?: Element | null) {
  [...main.querySelectorAll('.ti-say > *, .me-lead .me-say > *')].filter((n) => n !== but && !n.matches('.loading') && !n.querySelector(':scope > img, :scope > .ti-wait')).forEach((n, j) => run(n, [{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], { ms: 340, wait: 110 + j * 34 }));
  main.querySelectorAll('.content > :not(.ti-top, .me-lead)').forEach((n) => run(n, [{ opacity: 0 }, { opacity: 1 }], { ms: 320, wait: 90 }));
}
/* The light changes slowly, the way it does when a film cuts to another scene */
function glow(was: Snap) {
  const p = page(), n = p.querySelector(':scope > .light');
  if (!was.light || was.light.isConnected || (!was.lit && !p.dataset.lit)) return;
  const w = make('page mo-old'); w.style.cssText = was.css; if (was.lit) w.dataset.lit = was.lit; w.append(was.light); layer('under').prepend(w);
  run(w, [{ opacity: 1 }, { opacity: 0 }], { ms: 420, hold: true, ease: 'soft' }, () => w.remove()); run(n, [{ opacity: 0 }, { opacity: 1 }], { ms: 420, ease: 'soft' });
}
/* The poster somebody pressed goes to its place on the next page, and home again on the way back */
const homes: Record<string, string> = {};
function start(was: Snap, id: string, way: Way): (Box & { soft?: boolean }) | undefined {
  const flying = layers.top?.querySelector(`.mo-fly[data-p="${CSS.escape(id)}"]`);
  if (flying) return put(flying);
  return way === 'out' ? was.heroes.get(id) : (press?.poster?.id === id && press.poster.r) || was.heroes.get(id) || was.posters.get(id)?.r;
}
function travel(was: Snap, id: string, way: Way, where: HTMLElement, from: Box & { soft?: boolean }): boolean {
  if (less()) return false;
  if (way === 'in') homes[id] = press?.poster?.k ?? was.posters.get(id)?.k ?? '';
  const here = all('.poster', where).filter((n) => n.dataset.p === id), land = way === 'out' ? here.filter((n) => inView(put(n), -20)).sort((x, y) => +(kOf(y) === homes[id]) - +(kOf(x) === homes[id]))[0] : here.find((n) => n.matches(LAND));
  if (land) { flight(land, from, way === 'out' && from.soft); return true; }
  // Its data isn't there yet: the poster flies as soon as its place is drawn
  if (way === 'in') wish = { id, from, until: performance.now() + 500 };
  return false;
}
/** soft: where it comes from it was melted into the wide picture. */
function flight(land: HTMLElement, from: Box, soft = false) {
  const to = put(land), full = land.closest('[data-land="full"]'), n = mute(land.cloneNode(true) as HTMLElement); n.classList.add('mo-fly'); n.removeAttribute('data-k'); set(n, to); layer('top').append(n);
  run(n, [{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.w / to.w})`, opacity: soft ? 0 : 1 }, ...(full || soft ? [{ opacity: 1, offset: full ? 0.5 : 0.3 }] : []), { transform: 'none', opacity: full ? 0 : 1 }], { ms: 420, hold: true }, () => n.remove());
  run(land, full ? [{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }] : [{ opacity: 0 }, { opacity: 0 }], { ms: full ? 420 : 405 });
}

// ---------- The same page with something changed: rows and posters go to their new place ----------
const near = (n: Element, set: { has(n: Element): boolean }) => { for (let e = n.parentElement; e; e = e.parentElement) if (set.has(e)) return e; return null; };
function slide(was: Snap, lift: { by?: [number, number] }, quiet: boolean) {
  const now = all(TRACK).filter(tracked), keys = new Set(now.map((n) => n.dataset.k)), gone = new Map<string, Box>(), shift = new Map<Element, [number, number]>(), fresh = new Set<Element>(), coming = { has: (n: Element) => comes.get(n)?.playState === 'running' }, left = new Set<Element>([...was.rects.keys()].filter((x) => !x.isConnected)); let news = 0, bye = 0;
  for (const [n, r] of was.rects) if (!n.isConnected && !gone.has(n.dataset.k!)) gone.set(n.dataset.k!, r);
  // An answer can arrive while something glides. What still goes to the same place carries on from where it is
  const on = new Map(now.flatMap((n) => { const a = moves.get(n), to = a?.playState === 'running' ? goes.get(a) : undefined; return to ? [[n, { ...to, at: a!.currentTime }] as const] : []; }));
  now.forEach((n) => moves.get(n)?.cancel());
  const at = new Map(now.map((n) => [n, put(n)])), opened = arriving();
  if (press?.poster) { const id = press.poster.id, land = all('.me-hero .poster', page()).find((n) => n.dataset.p === id), k = land?.closest<HTMLElement>('[data-k]'); if (land && !(k && was.rects.has(k)) && !less()) { flight(land, press.poster.r); press = undefined; } }
  for (const n of now) {
    const r = at.get(n)!, up = near(n, shift), old = was.rects.get(n) ?? gone.get(n.dataset.k!); if (near(n, fresh) || (opened && n.closest('.over'))) continue;
    if (old && [...rolled].some((x) => x.contains(n))) { shift.set(n, [0, 0]); continue; }
    if (old) {
      const [ux, uy] = up ? shift.get(up)! : [0, 0], x = old.x - r.x, y = old.y - r.y, dx = x - ux, dy = y - uy, going = on.get(n);
      // On its way in it is a few pixels off, and that isn't a move
      if ((coming.has(n) || near(n, coming)) && Math.abs(x) + Math.abs(y) < 20) { shift.set(n, [0, 0]); continue; }
      shift.set(n, [x, y]);
      if (going && Math.abs(going.to.x - r.x) + Math.abs(going.to.y - r.y) < 1) { const a = anim(n, going.frames, { ms: 360 }); if (a) { a.currentTime = going.at; moves.set(n, a); goes.set(a, going); } continue; }
      if (Math.abs(dx) + Math.abs(dy) < 1 || (!inView(r) && !inView(old))) continue;
      if (!was.rects.has(n) && n.matches('.row') && !less()) { carry(n, old, r); lift.by = [x, y]; continue; }
      const frames = [{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], a = anim(n, frames, { ms: 360 }); if (a) { moves.set(n, a); goes.set(a, { to: r, frames }); }
    } else { fresh.add(n); const hero = n.matches('.me-hero'); if (!quiet && inView(r, 0) && news < 14) { const a = anim(n, hero ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: '0 10px', scale: 0.985 }, { opacity: 1, translate: '0 0', scale: 1 }], { ms: 280, wait: hero ? 0 : Math.min(news++, 8) * 18 + 40 }); if (a) comes.set(n, a); } }
  }
  for (const [n, r] of was.rects) if (!n.isConnected && !keys.has(n.dataset.k) && !near(n, left) && !n.closest('.sheet') && inView(r, 0) && bye++ < 10) { const w = set(make(n.matches('.row') ? 'rows mo-ghost' : 'mo-ghost'), r); w.append(mute(n)); layer('under').append(w); anim(w, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.97 }], { ms: 150, hold: true }, () => w.remove()); }
}
/* A row that changes groups is lifted out of the one and set down in the other */
function carry(n: HTMLElement, old: Box, r: Box) {
  const w = set(make('rows mo-carry'), r); w.append(mute(n.cloneNode(true) as HTMLElement)); layer('over').append(w);
  anim(w, [{ translate: `${old.x - r.x}px ${old.y - r.y}px`, scale: 1 }, { scale: 1.015, offset: 0.35 }, { translate: '0 0', scale: 1 }], { ms: 420, hold: true }, () => w.remove());
  const a = anim(n, [{ opacity: 0 }, { opacity: 0 }], { ms: 405 }); if (a) moves.set(n, a);
}

// ---------- Sheets, questions and messages: they come on a spring and leave faster ----------
const playing = new WeakSet<Element>();
let said: string | null = '';
/** A sheet that wasn't there a moment ago. What is in it comes with it, also when it takes the place of another. */
const arriving = () => [...el.querySelectorAll(':scope > .over')].some((o) => !playing.has(o) && o.querySelector('.sheet'));
function overlays(was: Snap, gone: HTMLElement[]) {
  const narrow = low();
  // From one sheet to the next the page behind them stays as dark as it is
  const next = arriving();
  for (const n of gone) if (n.matches('.over')) out(([...n.children] as HTMLElement[]).filter((x) => !next || !x.matches('.dim')), narrow && !!n.querySelector('.sheet'), was.overScroll);
  dragged = 0;
  for (const o of el.querySelectorAll(':scope > .over')) {
    if (playing.has(o)) continue; playing.add(o);
    const sheet = o.querySelector('.sheet'), dim = o.querySelector('.dim');
    if (sheet) { anim(sheet, narrow ? [{ translate: '0 102%' }, { translate: '0 0' }] : [{ opacity: 0, translate: '0 26px', scale: 0.955 }, { opacity: 1, translate: '0 0', scale: 1 }], { ms: narrow ? 420 : 300, ease: narrow ? 'glide' : 'snap', calm: [{ opacity: 0 }, { opacity: 1 }] }); if (!was.sheet) anim(dim, [{ opacity: 0 }, { opacity: 1 }], { ms: 220, ease: 'soft' }); }
    else { anim(o.querySelector('.alert'), [{ opacity: 0, scale: 1.09 }, { opacity: 1, scale: 1 }], { ms: 300, ease: 'snap' }); anim(dim, [{ opacity: 0 }, { opacity: 1 }], { ms: 200, ease: 'soft' }); }
  }
  const box = el.querySelector<HTMLElement>(':scope > .toasts'), n = box?.querySelector<HTMLElement>('.toast'), away = gone.filter((x) => x.matches('.toast'));
  const high = (y: number) => y < el.offsetHeight / 3;
  if (n && !playing.has(n)) { playing.add(n); said = n.textContent; anim(n, [{ opacity: 0, translate: `0 ${high(box!.offsetTop) ? -12 : 12}px` }, { opacity: 1, translate: '0 0' }], { ms: 250 }); }
  // Other words on the same pill: it stays, and only its width goes along
  else if (n && said !== n.textContent) { said = n.textContent; anim(n, [{ width: `${was.pill}px` }, { width: `${n.offsetWidth}px` }], { ms: 250 }); for (const x of n.children) anim(x, [{ opacity: 0 }, { opacity: 1 }], { ms: 180, ease: 'soft' }); }
  else if (!n && away.length) {
    const top = high(was.toastTop), w = make('toasts mo-gone'); w.append(...away.map(mute)); layer('top').append(w); w.style.bottom = 'auto'; w.style.top = `${was.toastTop}px`;
    anim(w, [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: `0 ${top ? -6 : 6}px` }], { ms: 160, hold: true, ease: 'soft' }, () => w.remove());
  }
}
function out(nodes: HTMLElement[], narrow: boolean, scroll: Seen) {
  const w = make('mo-gone'); w.append(...nodes.map(mute)); layer('top').append(w); back(scroll);
  const n = w.querySelector('.sheet, .alert'), end = () => w.remove();
  anim(w.querySelector('.dim'), [{ opacity: 1 }, { opacity: 0 }], { ms: 190, hold: true, ease: 'soft' }, n ? undefined : end);
  if (n) anim(n, narrow ? [{ translate: `0 ${dragged}px` }, { translate: '0 104%' }] : [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.965 }], { ms: narrow ? 240 : 140, hold: true, ease: 'leave', calm: [{ opacity: 1 }, { opacity: 0 }] }, end);
}

// ---------- Small things: thumbs, ticks, frames, numbers, mistakes, waiting ----------
function details(was: Snap, nav: boolean, text: (readonly [Text, string, string])[]) {
  for (const [g, r] of was.thumbs) {
    const on = g.isConnected && r && chosen(g); if (!on) continue;
    const n = put(on), dx = r.x + r.w / 2 - n.x - n.w / 2, dy = r.y - n.y;
    if (Math.abs(dx) + Math.abs(dy) > 1 && !less()) anim(on, [{ translate: `${dx}px ${dy}px`, scale: `${r.w / n.w} 1` }, { translate: '0 0', scale: '1 1' }], { ms: 340, ease: 'snap', on: '::before' });
  }
  for (const n of all('[aria-checked="true"]')) if (was.ticks.get(n) === 'false' && !n.matches('.toggle')) anim(n.querySelector('.me-tick .i') ?? n.querySelector(':scope > .i:last-child'), [{ scale: 0.3, rotate: '-14deg' }, { scale: 1, rotate: '0deg' }], { ms: 340, ease: 'pop' });
  for (const n of all('.frames[data-f]')) {
    const before = was.frames.get(n.dataset.f), is = +n.dataset.n!; if (before === undefined || is <= before || !inView(put(n))) continue;
    if (is === 5) ready(n); else [...n.children].slice(before, is).forEach((x, i) => anim(x.firstElementChild, [{ scale: '1.22 1.4' }, { scale: '1 1' }], { ms: 420, wait: i * 60, ease: 'pop' }));
  }
  for (const n of all('.field.wrong')) if (!was.wrong.has(n)) nudge(n);
  if (!nav && all(BAD).length <= was.bad) for (const { n, r } of was.busy) if (!n.matches('[data-tick]') && (!n.isConnected || (!n.classList.contains('busy') && n.textContent?.trim() !== words))) done(r);
  if (press?.el.isConnected && press.el.classList.contains('busy')) words = press.text;
  if (!less() && !nav) text.slice(0, 24).forEach(([n, a, z]) => roll(n, a, z));
}
function nudge(n: Element) {
  anim(n.querySelector('.box'), [0, -7, 6, -4, 2, 0].map((x) => ({ translate: `${x}px 0` })), { ms: 340, ease: 'soft' });
  anim(n.querySelector('.err'), [{ opacity: 0 }, { opacity: 1 }], { ms: 180, ease: 'soft' });
}
/* It worked: a tick where the button was. If its row is on the way to another group, the tick rides along */
function done(r: Box, by?: [number, number]) {
  const [x, y] = by ?? [0, 0], n = set(make('mo-done', `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS.check}</svg>`), { x: r.x - x + r.w / 2 - 19, y: r.y - y + r.h / 2 - 19, w: 38, h: 38 });
  layer('top').append(n); if (by) anim(n, [{ translate: `${x}px ${y}px` }, { translate: '0 0' }], { ms: 420 });
  anim(n.firstElementChild, [{ scale: 0.2, rotate: '-24deg' }, { scale: 1, rotate: '0deg' }], { ms: 420, wait: 40, ease: 'pop' });
  anim(n, [{ scale: 0.5, opacity: 0 }, { scale: 1.06, opacity: 1, offset: 0.22 }, { scale: 1, opacity: 1, offset: 0.7 }, { scale: 0.9, opacity: 0 }], { ms: 760, hold: true, ease: 'soft', calm: [{ opacity: 1 }, { opacity: 1 }, { opacity: 0 }] }, () => n.remove());
}
/* Ready happens once: light runs through all five frames, the last one opens, and the room and the poster catch it */
function ready(n: HTMLElement) {
  const r = put(n), big = n.classList.contains('big');
  [...n.children].forEach((x, i) => anim(x.firstElementChild, [{ scale: 1 }, { scale: big ? '1.05 1.2' : '1.15 1.45', offset: 0.3 }, { scale: 1 }], { ms: 420, wait: 40 + i * 55 })); if (less()) return;
  const beam = set(make('mo-beam', '<i></i>'), { x: r.x - 4, y: r.y - 4, w: r.w + 8, h: (big ? 32 : r.h) + 8 }); layer('top').append(beam); anim(beam.firstElementChild, [{ translate: '-110%' }, { translate: '210%' }], { ms: 620, wait: 150, hold: true, ease: 'soft' }, () => beam.remove());
  if (big) anim(n.lastElementChild?.querySelector('.i'), [{ scale: 0 }, { scale: 1 }], { ms: 480, wait: 280, ease: 'pop' });
  all('.poster', page()).filter((x) => x.dataset.p === n.dataset.t && inView(put(x), 0)).slice(0, 3).forEach((x) => anim(x, [{ translate: '-70% -40%', opacity: 0 }, { opacity: 1, offset: 0.4 }, { translate: '70% 40%', opacity: 0 }], { ms: 780, wait: 160, on: '::before', ease: 'soft' }));
  if (big && page().dataset.lit) { const w = make('mo-bloom'); w.style.cssText = page().getAttribute('style') ?? ''; layer('over').append(w); anim(w, [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { ms: 1100, hold: true, ease: 'soft' }, () => w.remove()); }
}
/* Digits roll. The new text is there at once; the digits that differ are hidden with a highlight while their copies turn over */
const hidden = 'highlights' in CSS ? new Highlight() : null; if (hidden) CSS.highlights.set('mo-roll', hidden);
function roll(n: Text, a: string, z: string) {
  const p = n.parentElement; if (!hidden || !p || !el.contains(p) || a.replace(/\d+/g, '#') !== z.replace(/\d+/g, '#') || !/\d/.test(z) || !(/\d%/.test(z) || p.closest('em, .num, [data-roll], [role="status"]')) || p.closest('time, .mo-fx')) return;
  const was = a.match(/\d+/g)!, css = getComputedStyle(p); let i = 0;
  for (const m of z.matchAll(/\d+/g)) {
    const o = was[i++]!; if (o === m[0]) continue; const one = o.length === m[0].length, up = +m[0] >= +o ? 1 : -1;
    for (const [t, f, at] of one ? [...m[0]].map((d, k) => [d, o[k]!, m.index + k] as const) : [[m[0], o, m.index] as const]) {
      if (t === f) continue; const g = document.createRange(); g.setStart(n, at); g.setEnd(n, at + t.length); const q = put(g); if (!inView(q, 0)) return; hidden.add(g);
      const w = set(make('mo-roll', `<span>${f}</span><span>${t}</span>`), q); Object.assign(w.style, { fontFamily: css.fontFamily, fontSize: css.fontSize, fontWeight: css.fontWeight, fontStretch: css.fontStretch, fontVariantNumeric: 'tabular-nums', letterSpacing: css.letterSpacing, color: css.color, lineHeight: `${q.h}px` }); layer('top').append(w);
      anim(w.firstElementChild, [{ translate: '0 0', opacity: 1 }, { translate: `0 ${-70 * up}%`, opacity: 0 }], { ms: 240, hold: true }); anim(w.lastElementChild, [{ translate: `0 ${70 * up}%`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { ms: 320, hold: true }, () => { w.remove(); hidden.delete(g); });
    }
  }
}

// ---------- Fingers and pointers ----------
/* In a narrow window a sheet follows the finger and closes when it is let go far enough down, or fast enough */
function pull() {
  let d: { n: HTMLElement; y: number; at: number; last: [number, number][]; a?: Animation } | null = null;
  el.addEventListener('pointerdown', (e) => { const t = e.target as Element, n = t.closest<HTMLElement>('.sheet'); if (!n || !low() || e.button || n.closest('.mo-fx') || t.closest('input, select, a')) return; if (t.closest('.in') && (e.pointerType !== 'mouse' || n.querySelector('.in')!.scrollTop > 0 || t.closest('button'))) return; d = { n, y: e.clientY, at: 0, last: [[e.timeStamp, e.clientY]] }; });
  el.addEventListener('pointermove', (e) => { if (!d) return; const y = e.clientY - d.y; if (!d.a) { if (y < 5) return; el.setPointerCapture(e.pointerId); el.setAttribute('data-mo-drag', ''); d.a = d.n.animate([{ translate: '0 0' }, { translate: '0 1000px' }], { duration: 1000, fill: 'both' }); d.a.pause(); } d.at = Math.max(0, y); d.a.currentTime = d.at; d.last = [...d.last.slice(-4), [e.timeStamp, e.clientY]]; });
  const stop = (e: Event) => { e.stopPropagation(); e.preventDefault(); }, drop = () => {
    const x = d; d = null; el.removeAttribute('data-mo-drag'); if (!x?.a) return; const [t0, y0] = x.last[0]!, [t1, y1] = x.last.at(-1)!, fast = (y1 - y0) / Math.max(1, t1 - t0) > 0.6, far = x.at > Math.min(150, x.n.offsetHeight * 0.3), a = x.a;
    el.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 0);
    // A press on the dark layer behind a sheet closes it, so that is what this does too
    if (far || fast) setTimeout(() => { dragged = x.at; x.n.parentElement?.querySelector<HTMLElement>('.dim')?.click(); setTimeout(() => a.cancel(), 60); }); else { a.cancel(); anim(x.n, [{ translate: `0 ${x.at}px` }, { translate: '0 0' }], { ms: 380, ease: 'snap' }); }
  };
  el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop);
}
/* A poster leans towards the pointer and catches the light there */
function lean() {
  let t: { n: HTMLElement; now: number[]; to: number[]; a: Animation; l: Animation } | null = null, asked = 0;
  const as = ([x, y, z]: number[]) => `perspective(640px) rotateX(${(-y! * 7).toFixed(2)}deg) rotateY(${(x! * 8).toFixed(2)}deg) scale(${z!.toFixed(4)})`, keys = (a: Animation, k: Keyframe) => (a.effect as KeyframeEffect).setKeyframes([k, k]);
  const rest = () => { if (!t) return; const { n, a, l, now } = t; t = null; a.cancel(); l.cancel(); anim(n, [{ transform: as(now) }, { transform: as([0, 0, 1]) }], { ms: 420 }); };
  const step = () => { asked = 0; if (!t) return; const { to } = t; let left = 0; t.now = t.now.map((v, i) => { const by = to[i]! - v; left += Math.abs(by); return v + by * 0.2; }); const [x, y, z] = t.now as [number, number, number]; keys(t.a, { transform: as(t.now) }); keys(t.l, { translate: `${x * 26}% ${y * 26}%`, opacity: (z - 1) * 15 }); if (left > 0.002) asked = requestAnimationFrame(step); };
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || less() || e.buttons) { rest(); return; }
    const host = (e.target as Element).closest<HTMLElement>('.card, .me-hero .me-stand, [data-land]:not([data-land="full"], .poster)'), n = host?.querySelector<HTMLElement>('.poster'); if (!n || host!.closest('.mo-fx')) { rest(); return; }
    if (t?.n !== n) { rest(); const held = { duration: 1, fill: 'both' } as const; t = { n, now: [0, 0, 1], to: [0, 0, 1], a: n.animate([{ transform: 'none' }, { transform: 'none' }], held), l: n.animate([{ opacity: 0 }, { opacity: 0 }], { ...held, pseudoElement: '::before' }) }; }
    const r = n.getBoundingClientRect(), to = (v: number, a: number, w: number) => Math.max(-1, Math.min(1, ((v - a) / w) * 2 - 1)); t.to = [to(e.clientX, r.left, r.width), to(e.clientY, r.top, r.height), n.offsetWidth > 180 ? 1.015 : 1.035]; if (!asked) asked = requestAnimationFrame(step);
  });
  el.addEventListener('pointerleave', rest);
}

/** Once, before the app is drawn. */
export function startMoving(app: HTMLElement) {
  el = app;
  const look = () => { if (page()) s = take(); };
  // What can lead to a change: a press, a key, a word typed, the way back in the browser, and an answer from the server
  addEventListener('click', (e) => {
    typed = -9999; look(); const n = (e.target as Element).closest('a, button, label, [role="button"], .poster'); if (!n || n.closest('.mo-fx')) return;
    const po = n.matches('.poster') ? (n as HTMLElement) : n.querySelector<HTMLElement>('.poster[data-p]');
    press = { el: n, r: put(n), text: n.textContent?.trim() ?? '', at: performance.now(), ...(po?.dataset.p && { poster: { el: po, id: po.dataset.p, r: put(po), k: kOf(po) } }) };
  }, true);
  for (const type of ['keydown', 'popstate'] as const) addEventListener(type, look, true);
  addEventListener('input', () => { look(); typed = performance.now(); }, true);
  let later: ReturnType<typeof setTimeout>; const soon = () => { clearTimeout(later); later = setTimeout(look, 80); };
  addEventListener('resize', soon);
  addEventListener('load', soon, true);
  addEventListener('scroll', (e) => { rolled.add(e.target as Node); layers.top?.querySelectorAll('.mo-roll span').forEach((n) => n.getAnimations().forEach((a) => a.finish())); soon(); }, { capture: true, passive: true });
  notifyManager.setBatchNotifyFunction((tell) => { look(); tell(); });
  new MutationObserver(after).observe(app, { subtree: true, childList: true, characterData: true, characterDataOldValue: true, attributes: true, attributeFilter: ['class', 'aria-pressed', 'aria-current', 'aria-checked', 'data-lit', 'data-n', 'data-path'] });
  pull(); lean();
}
