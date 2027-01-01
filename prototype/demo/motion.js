/* How things move, and the light a poster throws. core.js calls before() and after() around every redraw: before() notes where
   things are, after() moves them from there. The page is always final at once. Everything here plays on top of it, uses only
   transform and opacity, never takes a press away, and gives way to the next change. Springs and still styles: motion.css.
   Reduced motion, from the system or from the switch on the motion screen, leaves only short fades.

   For a page of your own:
   - The poster flies to the poster inside [data-land], or to a poster that has data-land itself. data-land="full" is for a large
     one that is cut off or fades out at the edge: the flying copy melts into it. Movo.poster(id) already writes data-p, which is how
     the two are recognised. Any poster in view can be the start, and the way home goes to the one that was pressed.
   - Movo.lightOf(id) gives { h1, c1, h2, c2 }, hue and chroma of a title's two colours. A page with id 'title' is lit by c.v.p.id
     without doing anything; any other says light: (c) => 'dune' or ['dune', .5]. Inside a lit page --glow1 and --glow2 are ready
     to use as colours that text can stand on, light and dark.
   - A wide picture that both pages have stays where it is: M.parts.wideNote and wideStays in title.js. A landing place with
     data-ghost shows no poster of its own, so the way back starts from nothing. */
(function () {
  const M = window.Movo, root = document.documentElement, few = matchMedia('(prefers-reduced-motion: reduce)');
  const off = () => !!window.MovoCheck || !Element.prototype.animate, less = () => root.dataset.motion === 'less';

  /* ---------- The light. Two colours of each poster, hue and chroma, read from the image once (a page opened from a file can't
     read its own images). The lightness is fixed in kit.css, so text on it keeps at least 4.5 to 1 over every one of these ---------- */
  const LIGHT = { 'night-ferry': [253, .05, 55, .065], 'the-long-thaw': [234, .031, 252, .027], 'kite-season': [225, .066, 145, .099], 'seventh-floor': [33, .1, 51, .089], 'low-orbit': [237, .077, 255, .059], 'the-orchard-keepers': [70, .063, 88, .05], 'every-third-tuesday': [8, .05, 26, .04], 'glass-harbour': [189, .039, 207, .032],
    aftersun: [185, .042, 65, .041], amelie: [150, .093, 93, .079], andor: [67, .058, 264, .03], arcane: [356, .076, 250, .059], arrival: [260, .042, 63, .032], 'before-sunrise': [94, .039, 45, .069], 'blade-runner-2049': [35, .1, 213, .071], bluey: [305, .1, 323, .091], coco: [65, .1, 288, .098], dune: [192, .042, 81, .042], 'everything-everywhere': [38, .07, 343, .047], 'fury-road': [96, .083, 204, .07], 'get-out': [90, 0, 108, 0], 'grand-budapest': [70, .042, 6, .049], her: [19, .1, 37, .086], interstellar: [231, .026, 249, .024], 'knives-out': [88, .087, 23, .094], 'la-la-land': [284, .1, 302, .086], 'little-women': [43, .053, 127, .047], 'only-murders': [37, .075, 89, .054], 'paddington-2': [45, .076, 88, .064], 'palm-springs': [200, .074, 93, .066], parasite: [147, .067, 196, .052], 'past-lives': [49, .049, 129, .032], 'portrait-lady-fire': [67, .067, 85, .052], severance: [237, .061, 255, .048], shogun: [175, .032, 107, .042], 'slow-horses': [110, .031, 31, .049], 'spirited-away': [37, .075, 55, .058], 'the-bear': [268, .037, 22, .04], 'truman-show': [243, .067, 37, .063], whiplash: [24, .08, 253, .036] };
  const asked = (c) => { const l = c.W.requests.filter((r) => c.admin || (c.me && r.by.includes(c.me.id))), r = l.find((x) => !['ready', 'declined'].includes(x.state)) || l[0]; return r && [r.title, .42]; };
  const newest = (c) => { const l = Object.keys(c.W.have).sort((a, b) => c.W.have[b].added - c.W.have[a].added); return l.length && [l[0], .42]; };
  const LIT = { title: (c) => [c.v.p.id, 1], request: (c) => { const r = M.req(c.W, c.v.p.id); return r && [r.title, .8]; }, discover: (c) => (c.kind === 'web' && M.star ? [M.star(c), .95] : asked(c) || newest(c)), library: newest, mine: asked, requests: asked, activity: asked, overview: asked };
  /* A page can say itself which title lights it: light: (c) => 'dune' or ['dune', .5]. Without one, and without a title in view, there is none */
  M.lightOf = (id) => { const k = LIGHT[id]; return k ? { h1: k[0], c1: k[1], h2: k[2], c2: k[3] } : null; };
  M.light = (c, view) => { const f = view.light || (view.bare ? null : LIT[view.id]), l = f && f(c), [id, pow] = Array.isArray(l) ? l : [l, .8], k = id && LIGHT[id]; return k ? { id, css: `--h1:${k[0]};--c1:${k[1]};--h2:${k[2]};--c2:${k[3]};--pow:${pow}` } : null; };

  /* ---------- Tools ---------- */
  const eases = {}, ease = (n) => eases[n] || (eases[n] = getComputedStyle(root).getPropertyValue(`--mo-${n}`).trim() || 'ease-out');
  let rate = 1;
  /* calm: what to play instead when movement is off. Without it only the opacity part is left, and nothing if there is none */
  function anim(el, frames, o = {}, done) {
    const calm = less(); let f = calm ? o.calm || frames.filter((x) => x.opacity !== undefined).map((x) => ({ opacity: x.opacity })) : frames;
    if (!el || f.length < 2) { if (done) done(); return null; }
    const a = el.animate(f, { duration: calm ? Math.min(o.ms, 160) : o.ms, delay: calm ? 0 : o.wait || 0, easing: calm ? 'linear' : ease(o.ease || 'glide'), fill: o.hold ? 'both' : 'backwards', pseudoElement: o.on }); a.playbackRate = rate; if (done) a.finished.then(done, done); return a;
  }
  /* Places are measured from the screen's own corner and without the scale the board gives a phone */
  const frame = (c) => { const r = c.el.getBoundingClientRect(), z = r.width / (c.el.offsetWidth || 1) || 1; return { x: r.left, y: r.top, z, w: r.width / z, h: r.height / z }; };
  const put = (b, el) => { const r = el.getBoundingClientRect(); return { x: (r.left - b.x) / b.z, y: (r.top - b.y) / b.z, w: r.width / b.z, h: r.height / b.z }; };
  const inView = (b, r, m = 30) => r.w > 0 && r.h > 0 && r.y < b.h + m && r.y + r.h > -m && r.x < b.w + m && r.x + r.w > -m;
  const make = (cls, html = '') => { const n = document.createElement('div'); n.className = cls; n.innerHTML = html; return n; };
  const set = (n, r) => { Object.assign(n.style, { position: 'absolute', left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, margin: 0 }); return n; };
  /* Three layers of its own: under the page, over the page but under the bars, and on top of everything */
  function layer(c, k) { const l = (c.fx = c.fx || {}); if (!l[k] || l[k].parentNode !== c.el) { l[k] = make(`mo-fx mo-${k}`); l[k].inert = true; l[k].setAttribute('aria-hidden', 'true'); c.el.append(l[k]); } return l[k]; }
  /* What has left the page plays its last part as a copy. It must not answer to anything any more */
  const mute = (n) => { [n, ...n.querySelectorAll('[aria-modal], [data-do], [data-model], [id], [role], [aria-live], [data-scroll]')].forEach((e) => ['aria-modal', 'data-do', 'data-model', 'id', 'role', 'aria-live', 'data-scroll', 'for'].forEach((x) => e.removeAttribute(x))); return n; };
  const scrolled = (n) => [n, ...n.querySelectorAll('[data-shelf], .ph-shelf > div, .in, .ph-swipe, .bare, .ph-scroll, .su-in')].filter((e) => e.scrollTop || e.scrollLeft).map((e) => [e, e.scrollLeft, e.scrollTop]);
  const back = (l) => l.forEach(([e, x, y]) => { e.scrollLeft = x; e.scrollTop = y; });
  const key = (v) => `${v.at}-${v.p.id || ''}`, subject = (c, v) => (v.at === 'title' ? v.p.id : v.at === 'request' ? (M.req(c.W, v.p.id) || {}).title : null);
  const TRACK = '.page [data-k], .over [data-k]', LAND = '[data-land] .poster, .poster[data-land], .me-hero .poster, .ph-hero .poster, .ad-top .poster', tracked = (n) => !n.matches('main, .light, .page, .sheet, .su-in, .su-wall *');
  const page = (c) => c.el.firstElementChild, live = (c) => (c.live = c.live || new Set()), moves = new WeakMap();
  const run = (c, el, f, o, done) => { let a; a = anim(el, f, o, () => { live(c).delete(a); if (done) done(); }); if (a) live(c).add(a); return a; };

  /* ---------- Before a redraw ---------- */
  let changed = [];
  function before(c) {
    root.dataset.motion = off() ? 'off' : few.matches || c.W.calm ? 'less' : 'on'; if (off()) return null; rate = c.W.slow ? .25 : 1; changed = [];
    const p = page(c), m = c.mo, v = c.v; if (!m || !p || !p.classList.contains('page') || c.el.children.length < 4) return { first: true }; if (!c.wired) wire(c);
    const b = frame(c), s = { b, m, nav: m.key !== key(v), typed: c.typed, light: p.querySelector('.light'), css: p.getAttribute('style') || '', lit: p.dataset.lit, bars: !!p.querySelector('.ph') };
    s.way = !s.nav ? '' : v.stack.length === m.trail.length + 1 && key(v.stack.at(-1)) === m.key ? 'in' : m.trail.length - 1 === v.stack.length && m.trail.at(-1) === key(v) ? 'out' : 'side';
    const pr = c.pressed && c.pressed.isConnected && c.pressed, po = pr && (pr.matches('.poster') ? pr : pr.querySelector('.poster')); s.act = pr ? pr.dataset.do || pr.dataset.enter || '' : ''; if (pr) s.press = { el: pr, r: put(b, pr), text: pr.textContent.trim() }; if (po) s.poster = { el: po, id: po.dataset.p, r: put(b, po), k: (po.closest('[data-k]') || po).dataset.k };
    s.flying = Object.fromEntries([...c.el.querySelectorAll('.mo-fly')].map((n) => [n.dataset.p, put(b, n)]));
    if (s.nav) { const main = p.querySelector('main:not(.me-in)'), gone = !p.classList.contains('on-bare') && !(c.view() || {}).bare && main ? main : p; Object.assign(s, { old: gone, r: put(b, gone), scroll: scrolled(gone), cls: gone.parentNode.className, at: m.at });
      const hero = [...p.querySelectorAll(LAND)].find((n) => n.dataset.p === (s.way === 'out' ? m.subject : subject(c, v))); if (hero && inView(b, put(b, hero))) s.hero = { id: hero.dataset.p, r: put(b, hero), soft: !!hero.closest('[data-ghost], .ti-post[data-land="full"]') }; if (M.parts.wideNote) s.wide = M.parts.wideNote(p, (n) => put(b, n)); if (s.way === 'in' && !s.poster && !s.hero) { const x = [...p.querySelectorAll('.poster')].find((n) => n.dataset.p === subject(c, v) && inView(b, put(b, n), 0)); if (x) s.poster = { id: x.dataset.p, r: put(b, x), k: '' }; } }
    s.rects = new Map(); if (!s.nav && !s.typed) for (const n of c.el.querySelectorAll(TRACK)) if (tracked(n)) { const r = put(b, n); if (inView(b, r, 200)) s.rects.set(n, r); }
    s.kids = [1, 2, 3].map((i) => [...c.el.children[i].children]); s.kidScroll = s.kids[0].flatMap(scrolled); s.pill = s.kids[2].length ? s.kids[2][0].offsetWidth : 0;
    s.thumbs = new Map([...c.el.querySelectorAll('.page .seg, .over .seg, .page .side, .page .ph-tabs nav')].map((g) => { const on = g.querySelector('[aria-pressed="true"], [aria-current]'); return [g, on && put(b, on)]; }));
    s.frames = new Map([...c.el.querySelectorAll('.frames[data-f]')].map((n) => [n.dataset.f, +n.dataset.n])); s.wrong = new Set([...c.el.querySelectorAll('.field.wrong input')].map((n) => n.dataset.model));
    s.busy = [...c.el.querySelectorAll('.b.busy')].map((n) => ({ n, r: put(b, n) })); s.bad = c.el.querySelectorAll(BAD).length; s.ticks = new Map([...c.el.querySelectorAll('[aria-checked]')].map((n) => [n, n.getAttribute('aria-checked')]));
    return s;
  }
  const BAD = '.note.fail, .note.need, .err, li.bad, .tag.fail';
  const text = (n, next) => { if (!off() && changed.length < 24) changed.push([n, n.data, next]); };

  /* ---------- After it ---------- */
  function after(c, s) {
    const v = c.v; c.mo = { key: key(v), at: v.at, trail: v.stack.map(key), subject: subject(c, v), sheet: v.sheet && v.sheet.id, ask: !!v.ask, toast: v.toast && v.toast.text }; c.been = c.been || new Set();
    if (s.first) { arrive(c, frame(c)); return; }
    /* The small things first: they measure where things end up, and nothing is moving yet */
    c.lift = null; details(c, s); if (s.nav) go(c, s); else if (!s.typed) slide(c, s); overlays(c, s);
    const [act, id] = s.act.split(':'); if (s.press && (act === 'mo.ok' || (/\.approve$/.test(act) && (M.req(c.W, id) || {}).state === 'approved'))) done(c, s.press.r, c.lift);
  }

  /* The first time a page is seen its posters come in one after another. Never again after that */
  function arrive(c, b) {
    if (c.been.has(c.v.at)) return; c.been.add(c.v.at); if (less()) return;
    const lists = [...page(c).querySelectorAll('.me-shelf, .shelf, .me-ways, .ph-shelf > div, .ph-grid')]; let row = 0;
    for (const l of lists) { const on = [...l.children].filter((n) => inView(b, put(b, n), 0)).slice(0, 9); on.forEach((n, i) => run(c, n, [{ opacity: 0, translate: '0 18px' }, { opacity: 1, translate: '0 0' }], { ms: 320, wait: row * 30 + i * 22 })); if (on.length && ++row > 3) break; }
  }

  /* ---------- From one page to another ---------- */
  const settle = (c) => { [...live(c)].forEach((a) => a.cancel()); live(c).clear(); ['under', 'over'].forEach((k) => c.fx && c.fx[k] && c.fx[k].replaceChildren()); if (c.fx && c.fx.top) c.fx.top.querySelectorAll('.mo-fly').forEach((n) => n.remove()); };
  function leaving(c, s, where) { /* the old page, as it was, in a layer of its own */
    const o = mute(s.old), w = make('page mo-old'); if (s.lit) w.dataset.lit = s.lit; w.style.cssText = s.css; w.dataset.k = s.at; if (o.classList.contains('page')) { w.append(...o.childNodes); if (o.classList.contains('on-bare')) w.classList.add('on-bare'); } else { const h = make(s.bars ? s.cls : 'mo-at'); if (!s.bars) set(h, s.r); h.append(o); w.append(h); } layer(c, where).append(w); back(s.scroll); return w;
  }
  function go(c, s) {
    settle(c); const b = s.b, p = page(c), main = p.querySelector('main:not(.me-in)') || p, phone = c.kind === 'phone', first = !c.been.has(c.v.at), id = s.way === 'out' ? s.m.subject : subject(c, c.v), over = phone && s.way === 'out';
    if (s.old.isConnected) return; if (s.wide && s.way !== 'side' && M.parts.wideStays(c, s, { main, run, put: (n) => put(b, n), leaving: () => leaving(c, s, 'over') })) { glow(c, s); c.been.add(c.v.at); return; } const trip = id && s.way !== 'side' && flight(c, s, id, main), old = leaving(c, s, over && !trip ? 'over' : 'under'), bye = () => old.remove();
    if (trip && s.poster && s.poster.el && s.way === 'in') s.poster.el.style.visibility = 'hidden'; if (trip && s.way === 'out') old.querySelectorAll(LAND).forEach((n) => { n.style.visibility = 'hidden'; });
    const fade = (n, a, z, ms, wait, more = {}) => run(c, n, [{ opacity: a, ...more.from }, { opacity: z, ...more.to }], { ms, wait, hold: !z }, z ? null : bye);
    if (phone && !trip && s.way !== 'side' && !less()) { /* a push: the new page slides over the old one, which steps back and darkens. Coming back is the same the other way round */
      const shade = make('mo-shade'), up = over ? old : main, down = over ? main : old; if (over) old.before(shade); else old.append(shade); up.setAttribute('data-mo-up', ''); const end = () => { up.removeAttribute('data-mo-up'); shade.remove(); bye(); };
      run(c, up, over ? [{ translate: '0' }, { translate: '100%' }] : [{ translate: '100%' }, { translate: '0' }], { ms: 420, hold: over }, end); run(c, down, over ? [{ translate: '-28%' }, { translate: '0' }] : [{ translate: '0' }, { translate: '-28%' }], { ms: 420, hold: !over }); run(c, shade, over ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], { ms: 420, hold: true });
    } else if (phone) { fade(old, 1, 0, trip ? 200 : 160, 0, trip ? { from: { scale: 1 }, to: { scale: s.way === 'in' ? .95 : 1.04 } } : {}); fade(main, 0, 1, trip ? 300 : 200, trip ? 50 : 0, trip ? { from: { scale: s.way === 'in' ? 1.03 : .96 }, to: { scale: 1 } } : {}); } else if (c.kind === 'tv') { /* As the app: both at once, and a small step to the side says which way */
      const step = s.way === 'side' ? 0 : s.way === 'out' ? -16 : 16; fade(old, 1, 0, 280, 0, { from: { translate: '0' }, to: { translate: `${-step}px` } }); fade(main, 0, 1, 280, 0, { from: { translate: `${step}px` }, to: { translate: '0' } }); } else {
      fade(old, 1, 0, 110, 0); fade(main, 0, 1, 260, 50, { from: { translate: s.way === 'side' ? '0 8px' : '0', scale: s.way === 'in' ? .985 : s.way === 'out' ? 1.012 : 1 }, to: { translate: '0 0', scale: 1 } }); }
    if (phone) run(c, p.querySelector('.ph-nav'), [{ opacity: 0 }, { opacity: 1 }], { ms: 240 }); glow(c, s); if (first && s.way !== 'out') arrive(c, b); else c.been.add(c.v.at);
  }
  /* The light changes slowly, the way it does when a film cuts to another scene */
  function glow(c, s) { const n = page(c).querySelector('.light'); if (c.kind === 'phone' || !s.light || s.light.isConnected || (!s.lit && !page(c).dataset.lit)) return; const w = make('page mo-old'); w.style.cssText = s.css; if (s.lit) w.dataset.lit = s.lit; w.append(s.light); layer(c, 'under').prepend(w); run(c, w, [{ opacity: 1 }, { opacity: 0 }], { ms: 420, hold: true, ease: 'soft' }, () => w.remove()); run(c, n, [{ opacity: 0 }, { opacity: 1 }], { ms: 420, ease: 'soft' }); }
  /* The poster somebody pressed goes to its place on the next page, and home again on the way back */
  function flight(c, s, id, where) {
    const b = s.b, all = [...where.querySelectorAll('.poster')].filter((n) => n.dataset.p === id), homes = (c.homes = c.homes || {}); if (less()) return false;
    const land = s.way === 'out' ? (all.filter((n) => inView(b, put(b, n), -20))).sort((x, y) => ((y.closest('[data-k]') || y).dataset.k === homes[id]) - ((x.closest('[data-k]') || x).dataset.k === homes[id]))[0] : all.find((n) => n.matches(LAND)), from = s.flying[id] || (s.way === 'out' ? s.hero && s.hero.r : (s.poster && s.poster.id === id && s.poster.r) || (s.hero && s.hero.r));
    if (!land || !from || (c.kind === 'phone' && c.v.at === 'request')) return false; if (s.way === 'in' && s.poster) homes[id] = s.poster.k;
    const to = put(b, land), full = land.closest('[data-land="full"], .ph-hero'), n = land.cloneNode(true); n.classList.add('mo-fly'); set(n, to); layer(c, 'top').append(n);
    run(c, n, [{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.w / to.w})`, opacity: s.way === 'out' && s.hero && s.hero.soft ? 0 : 1 }, ...(full || (s.way === 'out' && s.hero && s.hero.soft) ? [{ opacity: 1, offset: full ? .5 : .3 }] : []), { transform: 'none', opacity: full ? 0 : 1 }], { ms: 420, hold: true }, () => n.remove()); run(c, land, full ? [{ opacity: 0 }, { opacity: 1, offset: .5 }, { opacity: 1 }] : [{ opacity: 0 }, { opacity: 0 }], { ms: full ? 420 : 405 }); return true;
  }

  /* ---------- The same page with something changed: rows and posters go to their new place ---------- */
  const near = (n, set) => { for (let e = n.parentElement; e; e = e.parentElement) if (set.has(e)) return e; return null; };
  function slide(c, s) {
    const b = s.b, now = [...c.el.querySelectorAll(TRACK)].filter(tracked), keys = new Set(now.map((n) => n.dataset.k)), gone = new Map(), shift = new Map(), fresh = new Set(); let news = 0, bye = 0; const left = new Set([...s.rects.keys()].filter((x) => !x.isConnected));
    for (const [n, r] of s.rects) if (!n.isConnected && !gone.has(n.dataset.k)) gone.set(n.dataset.k, r); now.forEach((n) => { const a = moves.get(n); if (a) a.cancel(); }); const at = new Map(now.map((n) => [n, put(b, n)])), opened = c.v.sheet && s.m.sheet !== c.v.sheet.id;
    if (s.poster && !s.nav) { const land = now.length && [...page(c).querySelectorAll('.me-hero .poster')].find((n) => n.dataset.p === s.poster.id); if (land && !s.rects.has(land.closest('[data-k]'))) flight(c, s, s.poster.id, page(c)); }
    for (const n of now) {
      const r = at.get(n), up = near(n, shift), old = s.rects.get(n) || gone.get(n.dataset.k); if (near(n, fresh) || (opened && n.closest('.over'))) continue;
      if (old) { const [ux, uy] = up ? shift.get(up) : [0, 0], x = old.x - r.x, y = old.y - r.y, dx = x - ux, dy = y - uy; shift.set(n, [x, y]); if (Math.abs(dx) + Math.abs(dy) < 1 || (!inView(b, r) && !inView(b, old))) continue;
        if (!s.rects.has(n) && n.matches('.row, .ph-item, .ph-req') && !less()) { carry(c, n, old, r); continue; } const a = anim(n, [{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { ms: 360 }); if (a) moves.set(n, a); }
      else { fresh.add(n); if (inView(b, r, 0) && news < 14) anim(n, n.matches('.me-hero') ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: '0 10px', scale: .985 }, { opacity: 1, translate: '0 0', scale: 1 }], { ms: 280, wait: n.matches('.me-hero') ? 0 : Math.min(news++, 8) * 18 + 40 }); }
    }
    for (const [n, r] of s.rects) if (!n.isConnected && !keys.has(n.dataset.k) && !near(n, left) && !n.closest('.sheet') /* it leaves with its sheet */ && inView(b, r, 0) && bye++ < 10) { const w = make(n.matches('.row, .ph-item, .ph-req') ? 'rows mo-ghost' : 'mo-ghost'); set(w, r); w.append(mute(n)); layer(c, c.kind === 'phone' ? 'over' : 'under').append(w); anim(w, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: .97 }], { ms: 150, hold: true }, () => w.remove()); }
    glow(c, s);
  }
  /* A row that changes groups is lifted out of the one and set down in the other */
  function carry(c, n, old, r) { const w = make('rows mo-carry'), copy = mute(n.cloneNode(true)); set(w, r); w.append(copy); layer(c, 'over').append(w); anim(w, [{ translate: `${old.x - r.x}px ${old.y - r.y}px`, scale: 1 }, { scale: 1.015, offset: .35 }, { translate: '0 0', scale: 1 }], { ms: 420, hold: true }, () => w.remove()); moves.set(n, anim(n, [{ opacity: 0 }, { opacity: 0 }], { ms: 405 })); c.lift = [old.x - r.x, old.y - r.y]; }

  /* ---------- Sheets, alerts and messages: they come on a spring and leave faster ---------- */
  function overlays(c, s) {
    const v = c.v, m = s.m, el = c.el, phone = c.kind === 'phone', low = phone || el.offsetWidth <= 720, [sheet, ask, toast] = [1, 2, 3].map((i) => el.children[i]), id = v.sheet && v.sheet.id;
    if (m.sheet !== (id || null)) { const old = s.kids[0].filter((n) => !n.isConnected); if (old.length) out(c, old, low, c.dragged || 0, s.kidScroll); c.dragged = 0; const n = sheet.querySelector('.sheet'); if (n) { anim(n, low ? [{ translate: '0 102%' }, { translate: '0 0' }] : [{ opacity: 0, translate: '0 26px', scale: .955 }, { opacity: 1, translate: '0 0', scale: 1 }], { ms: low ? 420 : 300, ease: low ? 'glide' : 'snap', calm: [{ opacity: 0 }, { opacity: 1 }] }); if (!m.sheet) anim(sheet.querySelector('.dim'), [{ opacity: 0 }, { opacity: 1 }], { ms: 220, ease: 'soft' }); } }
    if (m.ask !== !!v.ask) { if (v.ask) { anim(ask.querySelector('.alert'), [{ opacity: 0, scale: 1.09 }, { opacity: 1, scale: 1 }], { ms: 300, ease: 'snap' }); anim(ask.querySelector('.dim'), [{ opacity: 0 }, { opacity: 1 }], { ms: 200, ease: 'soft' }); } else out(c, s.kids[1].filter((n) => !n.isConnected), false, 0, []); }
    const t = v.toast && v.toast.text; if (m.toast !== t) { const n = toast.firstElementChild, top = toast.offsetTop < el.offsetHeight / 3; if (n && t && m.toast && s.pill) { /* the pill stays, only its words and its width change */ anim(n, [{ width: `${s.pill}px` }, { width: `${n.offsetWidth}px` }], { ms: 250, ease: 'glide' }); for (const x of n.children) anim(x, [{ opacity: 0 }, { opacity: 1 }], { ms: 180, ease: 'soft' }); } else if (n && t) anim(n, [{ opacity: 0, translate: `0 ${top ? -12 : 12}px` }, { opacity: 1, translate: '0 0' }], { ms: 250, ease: 'glide' }); else if (s.kids[2].length) { const w = make('toasts mo-gone'); w.append(...s.kids[2].filter((x) => !x.isConnected).map(mute)); layer(c, 'top').append(w); w.style.bottom = 'auto'; w.style.top = `${toast.offsetTop - (top || !w.firstChild ? 0 : w.firstChild.offsetHeight)}px`; anim(w, [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: `0 ${top ? -6 : 6}px` }], { ms: 160, hold: true, ease: 'soft' }, () => w.remove()); } }
  }
  function out(c, nodes, low, from, scroll) {
    if (!nodes.length) return; const w = make('mo-gone'); nodes.forEach((n) => w.append(mute(n))); layer(c, 'top').append(w); back(scroll); const n = w.querySelector('.sheet, .alert'), dim = w.querySelector('.dim'), end = () => w.remove(); if (dim) anim(dim, [{ opacity: 1 }, { opacity: 0 }], { ms: 190, hold: true, ease: 'soft' }, n ? null : end); if (n) anim(n, low ? [{ translate: `0 ${from}px` }, { translate: '0 104%' }] : [{ opacity: 1, scale: 1 }, { opacity: 0, scale: .965 }], { ms: low ? 240 : 140, hold: true, ease: 'leave', calm: [{ opacity: 1 }, { opacity: 0 }] }, end);
  }

  /* ---------- Small things: thumbs, ticks, frames, numbers, mistakes, waiting ---------- */
  function details(c, s) {
    const b = s.b, el = c.el, still = less();
    for (const [g, r] of s.thumbs) { if (!g.isConnected || !r) continue; const on = g.querySelector('[aria-pressed="true"], [aria-current]'); if (!on) continue; const n = put(b, on), dx = r.x + r.w / 2 - n.x - n.w / 2, dy = r.y - n.y; if (Math.abs(dx) + Math.abs(dy) > 1 && !still) anim(on, [{ translate: `${dx}px ${dy}px`, scale: `${r.w / n.w} 1` }, { translate: '0 0', scale: '1 1' }], { ms: 340, ease: 'snap', on: '::before' }); }
    for (const n of el.querySelectorAll('.page [aria-checked="true"], .over [aria-checked="true"]')) if (s.ticks.get(n) === 'false' && !n.matches('.toggle')) anim(n.querySelector('.me-tick .i') || n.querySelector(':scope > .i:last-child'), [{ scale: .3, rotate: '-14deg' }, { scale: 1, rotate: '0deg' }], { ms: 340, ease: 'pop' });
    for (const n of el.querySelectorAll('.page .frames[data-f], .over .frames[data-f]')) { const was = s.frames.get(n.dataset.f), is = +n.dataset.n; if (was === undefined || is <= was || !inView(b, put(b, n))) continue; if (is === 5) ready(c, n); else [...n.children].slice(was, is).forEach((x, i) => anim(x.firstElementChild, [{ scale: '1.22 1.4' }, { scale: '1 1' }], { ms: 420, wait: i * 60, ease: 'pop' })); }
    for (const n of el.querySelectorAll('.page .field.wrong, .over .field.wrong')) { const i = n.querySelector('input'); if (i && (!s.wrong.has(i.dataset.model) || (s.press && !s.typed && !n.contains(s.press.el) && s.press.el.matches('.main')) || (s.press && s.press.el === i))) nudge(n); }
    const more = el.querySelectorAll(BAD).length > s.bad; for (const { n, r } of s.busy) { const same = n.isConnected && !n.classList.contains('busy') && c.words && n.textContent.trim() === c.words; if ((!n.isConnected || !n.classList.contains('busy')) && !more && !same && !s.nav) done(c, r); } if (s.press && s.press.el.isConnected && s.press.el.classList.contains('busy')) c.words = s.press.text;
    if (!still && !s.nav) changed.forEach(([n, a, z]) => roll(c, b, n, a, z));
  }
  const nudge = (n) => { if (off()) return; anim(n.querySelector('.box'), [0, -7, 6, -4, 2, 0].map((x) => ({ translate: `${x}px 0` })), { ms: 340, ease: 'soft' }); anim(n.querySelector('.err'), [{ opacity: 0 }, { opacity: 1 }], { ms: 180, ease: 'soft' }); };
  /* It worked: a tick where the button was. If its row is on the way to another group, the tick rides along */
  function done(c, r, by) { const n = make('mo-done', M.icon('check')), [x, y] = by || [0, 0]; set(n, { x: r.x - x + r.w / 2 - 19, y: r.y - y + r.h / 2 - 19, w: 38, h: 38 }); layer(c, 'top').append(n); if (by) anim(n, [{ translate: `${x}px ${y}px` }, { translate: '0 0' }], { ms: 420 }); anim(n.firstChild, [{ scale: .2, rotate: '-24deg' }, { scale: 1, rotate: '0deg' }], { ms: 420, wait: 40, ease: 'pop' }); anim(n, [{ scale: .5, opacity: 0 }, { scale: 1.06, opacity: 1, offset: .22 }, { scale: 1, opacity: 1, offset: .7 }, { scale: .9, opacity: 0 }], { ms: 760, hold: true, ease: 'soft', calm: [{ opacity: 1 }, { opacity: 1 }, { opacity: 0 }] }, () => n.remove()); }
  /* Ready happens once: light runs through all five frames, the last one opens, and the room and the poster catch it */
  function ready(c, n) {
    const b = frame(c), r = put(b, n), id = (M.req(c.W, n.dataset.f) || SHOW).title, big = n.classList.contains('big'), beam = make('mo-beam', '<i></i>'); [...n.children].forEach((x, i) => anim(x.firstElementChild, [{ scale: 1 }, { scale: big ? '1.05 1.2' : '1.15 1.45', offset: .3 }, { scale: 1 }], { ms: 420, wait: 40 + i * 55 })); if (less()) return;
    set(beam, { x: r.x - 4, y: r.y - 4, w: r.w + 8, h: (big ? 32 : r.h) + 8 }); layer(c, 'top').append(beam); anim(beam.firstChild, [{ translate: '-110%' }, { translate: '210%' }], { ms: 620, wait: 150, hold: true, ease: 'soft' }, () => beam.remove()); if (big) anim(n.lastElementChild.querySelector('.i'), [{ scale: 0 }, { scale: 1 }], { ms: 480, wait: 280, ease: 'pop' });
    [...page(c).querySelectorAll('.poster')].filter((x) => x.dataset.p === id && inView(b, put(b, x), 0)).slice(0, 3).forEach((x) => anim(x, [{ translate: '-70% -40%', opacity: 0 }, { opacity: 1, offset: .4 }, { translate: '70% 40%', opacity: 0 }], { ms: 780, wait: 160, on: '::before', ease: 'soft' })); if (big && page(c).dataset.lit) { const w = make('mo-bloom'); w.style.cssText = page(c).getAttribute('style'); layer(c, 'over').append(w); anim(w, [{ opacity: 0 }, { opacity: 1, offset: .35 }, { opacity: 0 }], { ms: 1100, hold: true, ease: 'soft' }, () => w.remove()); }
  }
  /* Digits roll. The new text is there at once; the digits that differ are hidden with a highlight while their copies turn over */
  const hidden = window.Highlight && window.CSS && CSS.highlights ? new Highlight() : null; if (hidden) CSS.highlights.set('mo-roll', hidden);
  function roll(c, b, n, a, z) {
    const p = n.parentElement; if (!hidden || !p || !c.el.contains(p) || a.replace(/\d+/g, '#') !== z.replace(/\d+/g, '#') || !/\d/.test(z) || !(/\d%/.test(z) || p.closest('em, .num, [data-roll], [role="status"]')) || p.closest('.ph-status, time, .mo-fx')) return;
    const was = a.match(/\d+/g), css = getComputedStyle(p); let i = 0; const rg = document.createRange();
    for (const m of z.matchAll(/\d+/g)) { const o = was[i++]; if (o === m[0]) continue; const one = o.length === m[0].length, up = +m[0] >= +o ? 1 : -1; for (const [t, f, at] of one ? [...m[0]].map((d, k) => [d, o[k], m.index + k]) : [[m[0], o, m.index]]) { if (t === f) continue; const g = rg.cloneRange(); g.setStart(n, at); g.setEnd(n, at + t.length); const q = put(b, g); if (!inView(b, q, 0)) return; hidden.add(g);
      const w = set(make('mo-roll', `<span>${f}</span><span>${t}</span>`), q); Object.assign(w.style, { fontFamily: css.fontFamily, fontSize: css.fontSize, fontWeight: css.fontWeight, fontStretch: css.fontStretch, fontVariantNumeric: 'tabular-nums', letterSpacing: css.letterSpacing, color: css.color, lineHeight: `${q.h}px` }); layer(c, 'top').append(w); anim(w.firstChild, [{ translate: '0 0', opacity: 1 }, { translate: `0 ${-70 * up}%`, opacity: 0 }], { ms: 240, hold: true }); anim(w.lastChild, [{ translate: `0 ${70 * up}%`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { ms: 320, hold: true }, () => { w.remove(); hidden.delete(g); }); } }
  }

  /* ---------- Fingers and pointers ---------- */
  function wire(c) {
    c.wired = true; const el = c.el; let d = null, t = null, asked = 0;
    /* A phone sheet follows the finger and closes when it is let go far enough down, or fast enough */
    el.addEventListener('pointerdown', (e) => { const n = e.target.closest('.sheet'), low = c.kind === 'phone' || el.offsetWidth <= 720; if (!n || !low || off() || e.button || n.closest('.mo-fx') || e.target.closest('input, select, a')) return; if (e.target.closest('.in') && (e.pointerType !== 'mouse' || n.querySelector('.in').scrollTop > 0 || e.target.closest('button'))) return; d = { n, y: e.clientY, z: frame(c).z, at: 0, last: [[e.timeStamp, e.clientY]] }; });
    el.addEventListener('pointermove', (e) => { if (!d) return; const y = (e.clientY - d.y) / d.z; if (!d.a) { if (y < 5) return; el.setPointerCapture(e.pointerId); el.setAttribute('data-mo-drag', ''); d.a = d.n.animate([{ translate: '0 0' }, { translate: '0 1000px' }], { duration: 1000, fill: 'both' }); d.a.pause(); } d.at = Math.max(0, y); d.a.currentTime = d.at; d.last = [...d.last.slice(-4), [e.timeStamp, e.clientY]]; });
    const stop = (e) => { e.stopPropagation(); e.preventDefault(); }, drop = () => { if (!d) return; const x = d; d = null; el.removeAttribute('data-mo-drag'); if (!x.a) return; const [t0, y0] = x.last[0], [t1, y1] = x.last.at(-1), fast = (y1 - y0) / Math.max(1, t1 - t0) > .6, far = x.at > Math.min(150, x.n.offsetHeight * .3);
      el.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 0); if ((far || fast) && c.v.sheet) { c.dragged = x.at; c.run('close'); setTimeout(() => x.a.cancel(), 60); } else { x.a.cancel(); anim(x.n, [{ translate: `0 ${x.at}px` }, { translate: '0 0' }], { ms: 380, ease: 'snap' }); } };
    el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop);
    /* Rolling digits lie on top of the page, so they are done at once when it scrolls under them */
    el.addEventListener('scroll', () => el.querySelectorAll('.mo-roll span').forEach((n) => n.getAnimations().forEach((a) => a.finish())), { capture: true, passive: true });
    /* On the web a poster leans towards the pointer and catches the light there */
    if (c.kind !== 'web') return; const rest = () => { if (!t) return; const { n, a, l, now } = t; t = null; a.cancel(); l.cancel(); anim(n, [{ transform: lean(now) }, { transform: lean([0, 0, 1]) }], { ms: 420 }); }, lean = ([x, y, s]) => `perspective(640px) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 8).toFixed(2)}deg) scale(${s.toFixed(4)})`;
    const step = () => { asked = 0; if (!t) return; let left = 0; t.now = t.now.map((v, i) => { const d2 = t.to[i] - v; left += Math.abs(d2); return v + d2 * .2; }); const [x, y, s] = t.now; t.a.effect.setKeyframes([{ transform: lean(t.now) }, { transform: lean(t.now) }]); const l = [{ translate: `${x * 26}% ${y * 26}%`, opacity: (s - 1) * 15 }]; t.l.effect.setKeyframes([l[0], l[0]]); if (left > .002) asked = requestAnimationFrame(step); };
    el.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || off() || less() || e.buttons) { if (t) rest(); return; } const host = e.target.closest('.card, .me-hero .me-stand, [data-land]:not([data-land="full"], .poster)'), n = host && host.querySelector('.poster'); if (!n || host.closest('.mo-fx')) { rest(); return; } if (!t || t.n !== n) { rest(); const held = { duration: 1, fill: 'both' }; t = { n, now: [0, 0, 1], a: n.animate([{ transform: 'none' }, { transform: 'none' }], held), l: n.animate([{ opacity: 0 }, { opacity: 0 }], { ...held, pseudoElement: '::before' }) }; } const r = n.getBoundingClientRect(); t.to = [Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1)), Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1)), n.offsetWidth > 180 ? 1.015 : 1.035]; if (!asked) asked = requestAnimationFrame(step); }); el.addEventListener('pointerleave', rest);
  }

  M.motion = { before, after, text, nudge, done, ready, anim };

  /* ---------- See how movo moves: every moment with a button to play it again. Nothing here is part of the product ---------- */
  const SHOW = { id: 'mo-show', title: 'dune' }, WALL = ['coco', 'her', 'amelie', 'interstellar', 'get-out', 'paddington-2'], LIST = ['arrival', 'past-lives', 'whiplash', 'la-la-land', 'parasite'], STEPS = [['approved'], ['searching'], ['found'], ...[8, 31, 56, 79, 96].map((p) => ['downloading', p]), ['importing'], ['ready']];
  const PLAY = {
    fly: (c) => { c.go('title', { id: 'dune' }); home(c, 'title', 1500); }, push: (c) => { c.go('request', { id: 'r3' }); home(c, 'request', 1300); },
    tabs: (c) => { c.root('library'); home(c, 'library', 1100); }, shelf: (c) => { c.been && c.been.delete('discover'); c.root('discover'); home(c, 'discover', 1700); },
    sheet: (c) => c.open('mo-sheet'), alert: (c) => c.ask({ title: 'Remove Dune?', text: 'Nothing is removed. This only shows how a question arrives.', ok: 'Remove', danger: true, do: 'mo.play:none' }), toast: (c) => c.toast('This is a message'), none: () => {},
    ready: (c) => { const turn = c.f.moTurn = (c.f.moTurn || 0) + 1; c.f.moReq = { ...SHOW, state: 'asked', pct: 0 }; STEPS.forEach(([state, pct = 0], i) => c.later(420 * (i + 1), (x) => { if (x.f.moTurn === turn) x.f.moReq = { ...SHOW, state, pct }; })); },
    wait: (c) => { c.f.moWait = 'busy'; c.later(1300, (x) => { x.f.moWait = 'ok'; }); }, wrong: (c) => { const again = c.f.moBad; c.f.moBad = true; if (again) requestAnimationFrame(() => c.el.querySelectorAll('.page .field.wrong').forEach(nudge)); },
    mix: (c) => { const l = c.f.moList || LIST; c.f.moList = [l[3], l[0], l[4], l[2], l[1]].filter(Boolean); }, less: (c) => { const l = c.f.moList || LIST; c.f.moList = l.length < 5 ? [...l.slice(0, 1), LIST.find((x) => !l.includes(x)), ...l.slice(1)] : l.filter((_, i) => i !== 1); },
    wall: (c) => { const turn = c.f.moWallTurn = (c.f.moWallTurn || 0) + 1; c.f.moWall = 0; WALL.forEach((_, i) => c.later(240 + i * 170, (x) => { if (x.f.moWallTurn === turn) x.f.moWall = i + 1; })); },
    title: (c) => { const n = c.el.querySelector('.page [data-scroll]'), to = (top) => n.scrollTo({ top, behavior: less() || off() ? 'auto' : 'smooth' }); to(0); setTimeout(() => to(150), 700); setTimeout(() => to(0), 1900); },
  };
  /* Back by itself, unless somebody has already gone elsewhere */
  const home = (c, at, ms) => c.later(ms, (x) => { if (x.v.at !== at || x.v.sheet) return; if (x.v.stack.length) x.back(); else { x.root('motion'); x.scrollTo = x.f.moTop || 0; } });
  M.act('mo.play', (c, k) => { c.f.moTop = c.top(); PLAY[k](c); }); M.act('mo.flip', (c, k) => { c.f[k] = !c.f[k]; }); M.act('mo.world', (c, k) => { c.W[k] = !c.W[k]; }); M.act('mo.ok', (c, id) => { c.f.moOk = [...(c.f.moOk || []), id]; }); M.act('mo.undo', (c) => { c.f.moOk = []; });
  M.sheet('mo-sheet', { title: 'A sheet', size: 's', render: (c) => `<p class="soft no-lead">It rises on a spring and leaves faster than it came. ${c.kind === 'phone' ? 'Pull it down by the bar at the top to put it away.' : 'In a narrow window it comes from the bottom, and you can pull it down.'}</p>` });
  function moments(c) {
    const { row, group, btn, poster, esc, frames, say, field, seg, toggle } = M, f = c.f, phone = c.kind === 'phone', play = (k, label, text = 'Play') => `<button class="b" data-do="mo.play:${k}" data-same="1" aria-label="${text}: ${label}">${M.icon('play')}<span>${text}</span></button>`, line = (k, icon, title, sub) => row({ k: `mo-${k}`, icon, title, sub, trail: play(k, title) });
    const r = f.moReq || { ...SHOW, state: 'asked', pct: 0 }, list = f.moList || LIST, ok = f.moOk || [], ask = [['past-lives', 'Past Lives'], ['arrival', 'Arrival']], want = (on) => ask.filter(([id]) => ok.includes(id) === on).map(([id, t]) => row({ k: `mo-a-${id}`, img: poster(id, { quiet: true, c: 's' }), title: t, sub: on ? 'Approved' : 'Áron asks for it', trail: on ? '' : btn('Approve', `mo.ok:${id}`, { icon: 'check', label: `Approve ${t}` }) }));
    return group([row({ title: 'Less movement', sub: 'What people get who have asked their device to reduce motion', trail: toggle(c.W.calm, 'mo.world:calm', 'Less movement') }), row({ title: 'Play slowly', sub: 'Four times slower, to look closely', trail: toggle(c.W.slow, 'mo.world:slow', 'Play slowly') })])
      + group([row({ k: 'mo-fly', img: poster('dune', { quiet: true, c: 's' }), title: 'The poster comes along', sub: 'It flies to its place on the title page, and home again on the way back', trail: play('fly', 'The poster comes along') }), phone ? line('push', 'next', 'Going deeper', 'The new page slides over the old one, which steps back') : '', line('tabs', 'library', phone ? 'Changing tabs' : 'Changing sections', 'One page fades through to the other'), line('shelf', 'discover', 'Seeing Discover for the first time', 'Posters come in one after another. Only the first time'), phone ? line('title', 'updown', 'Scrolling', 'The large title travels into the bar') : ''], { head: 'From page to page' })
      + `<section class="group" data-k="g-frames"><h2>Five frames</h2><div class="mo-card">${frames(r, { big: true })}<p><span>${esc(say(r).text)}</span>${play('ready', 'Asked until ready')}</p></div><p class="foot">Light goes through the frame movo is working on. When it's ready, light runs through all five, once.</p></section>`
      + group([line('sheet', 'more', 'A sheet', phone ? 'Pull it down to put it away' : 'Comes on a spring, leaves faster'), line('alert', 'warn', 'A question', 'For what can\'t be taken back'), line('toast', 'info', 'A message', 'Comes, waits and goes by itself')], { head: 'On top of a page' })
      + group(want(false).length ? want(false) : [row({ k: 'mo-none', title: 'Nothing waits', trail: btn('Put them back', 'mo.undo') })], { head: 'Approving', k: 'mo-wait' }) + (ok.length ? group(want(true), { head: 'On its way', k: 'mo-way' }) : '')
      + `<section class="group" data-k="g-list"><h2>Lists</h2><div class="mo-list">${list.map((id) => `<div class="card" data-k="mo-l-${id}">${poster(id, { quiet: true })}</div>`).join('')}</div><div class="acts">${play('mix', 'the list in another order', 'Reorder')}${play('less', 'one poster', list.length < 5 ? 'Bring one back' : 'Take one away')}</div>${phone ? '' : '<p class="foot">Move the pointer over a poster. It leans towards you and catches the light.</p>'}</section>`
      + group([row({ k: 'mo-wait', title: 'A button that waits', sub: f.moWait === 'ok' ? 'It turned into a tick' : 'It shows progress, then a tick', trail: f.moWait === 'busy' ? btn('Testing', '', { off: true }) : play('wait', 'A button that waits', f.moWait === 'ok' ? 'Test again' : 'Test') }), row({ title: 'A switch', trail: toggle(f.moSw, 'mo.flip:moSw', 'A switch') }), `<button class="row" role="checkbox" aria-checked="${!!f.moTick}" data-do="mo.flip:moTick"><span class="body"><b>A tick</b></span><span class="me-tick" aria-hidden="true">${f.moTick ? M.icon('check') : ''}</span></button>`], { head: 'Small answers' })
      + seg('A choice', [['day', 'Day'], ['week', 'Week'], ['month', 'Month']], f.moSeg || 'day', 'set:moSeg')
      + `<div class="mo-wrong">${field(c, 'moAt', 'An entry that is wrong', { value: '192.168.1', error: f.moBad ? 'This address isn\'t complete. It needs four numbers.' : '' })}${play('wrong', 'An entry that is wrong', 'Check')}</div>`
      + `<section class="group" data-k="g-wall"><h2>Setup's wall</h2><div class="mo-wall">${WALL.map((id, i) => `<span data-k="mo-w${i}">${i < (f.moWall ?? WALL.length) ? poster(id, { quiet: true }) : ''}</span>`).join('')}</div><div class="acts">${play('wall', 'Setup\'s wall')}</div><p class="foot">While movo reads the folders, each empty frame turns into a film it found.</p></section>`;
  }
  for (const kind of ['web', 'phone']) M.view(kind, 'motion', { title: 'How movo moves', parent: 'discover', light: () => ['dune', .7], render: moments });
  M.case({ id: 'motion', group: 'Everyday', title: 'See how movo moves', say: 'Press Play next to a moment, in the browser or on the phone. Switch on Less movement to compare.', world: 'home', screens: [{ kind: 'web', as: 'nora', at: 'motion' }, { kind: 'phone', as: 'nora', at: 'motion' }] });
})();
