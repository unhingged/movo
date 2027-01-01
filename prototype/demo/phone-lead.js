/* The featured title under a finger. The one beside it is drawn as a second copy and shines through the more, the further the finger goes. Both pictures
   follow by a quarter of its way, and nothing pushes anything away. Words and buttons go at once and come back when a title has landed. Let go, and it
   goes on to the next one or back. By itself, and with the dots, one lies down on the other: member.js says when, phone-more.css how.
   The app does it the same way: src/phone/find/lead.tsx, the numbers are in turn.ts. */
(function () {
  const M = window.Movo, root = document.documentElement, S = M.Surface.prototype, draw = S.draw;
  const calm = () => root.dataset.motion !== 'on', lead = (c) => c.el.querySelector('.page .me-lead');
  /* p: how much of the width the finger has gone. new: how much of the new picture is there. old: the one under it goes once it is covered, so nothing of the page shines through */
  const WHOLE = .62, AWAY = .25, FAR = .24, melt = (p) => ({ new: Math.min(1, p / WHOLE) ** 1.5, old: 1 - Math.min(1, Math.max(0, (p - WHOLE) / AWAY)) });
  /* The same block for another title, with the light of that one */
  function beside(c, id, side) {
    const ghost = Object.create(c, { f: { value: { ...c.f, star: id, was: '', next: '', leaving: '' } }, later: { value: () => {} }, leads: { value: true } }), box = document.createElement('div'); box.innerHTML = M.phone.featured(ghost);
    const n = box.firstElementChild, l = M.lightOf(id); n.querySelectorAll('.me-dots, .ph-flip, [aria-live]:not(.me-say)').forEach((x) => x.remove()); n.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
    n.classList.add('ph-beside'); n.inert = true; n.setAttribute('aria-hidden', 'true'); n.dataset.side = side; if (l) Object.entries(l).forEach(([k, v]) => n.style.setProperty(`--${k}`, v)); lead(c).append(n); return n;
  }
  function wire(c) {
    const el = c.el; let d = null; const put = (x) => { const n = lead(c), w = el.clientWidth, far = w > 700 ? 20 : FAR * w /* a wide screen shows nearly all of the picture, so there is little left at its sides */, p = Math.min(1, Math.abs(x) / w), m = melt(p); if (!n) return; const set = (e, seen, go) => { e.style.setProperty('--seen', seen); e.style.setProperty('--go', `${go}px`); }; set(n, m.old, Math.sign(x) * p * far); n.querySelectorAll(':scope > .ph-beside').forEach((g) => { const side = +g.dataset.side, on = side === -Math.sign(x); set(g, on ? m.new : 0, side * (on ? 1 - p : 1) * far); }); };
    /* Nothing of them can be pressed or is read aloud as long as they are gone */ const hush = (on) => { const s = lead(c) && lead(c).querySelector(':scope > .me-say'); if (s) s.inert = on; };
    const clear = () => { const n = lead(c); if (!n) return; n.removeAttribute('data-row'); n.removeAttribute('data-to'); n.removeAttribute('data-gone'); hush(false); n.style.removeProperty('--seen'); n.style.removeProperty('--go'); n.querySelectorAll('.ph-beside').forEach((x) => x.remove()); };
    const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
    /* Also after a redraw in the middle of it */
    const hang = () => { if (!d || !d.to || !lead(c) || c.el.querySelector('.ph-beside')) return; beside(c, d.to.next, 1); beside(c, d.to.prev, -1); lead(c).setAttribute('data-row', d.lands ? 'land' : 'drag'); lead(c).toggleAttribute('data-gone', performance.now() - d.t > 90); hush(true); put(d.x); }; c.leadHang = hang;
    el.addEventListener('pointerdown', (e) => { const n = e.target.closest('.page .me-lead'), r = n && el.getBoundingClientRect(), z = r && (r.width / el.offsetWidth || 1); if (!n || d || e.button || c.v.sheet || c.v.ask || window.MovoCheck || (c.v.stack.length && (e.clientX - r.left) / z < 27)) return; d = { x0: e.clientX, y0: e.clientY, z, id: e.pointerId, last: [[e.timeStamp, e.clientX]], x: 0, on: false }; }, true);
    el.addEventListener('pointermove', (e) => {
      if (!d || d.lands || e.pointerId !== d.id) return; const x = (e.clientX - d.x0) / d.z, y = (e.clientY - d.y0) / d.z;
      if (!d.on) { if (Math.abs(y) > 12) { d = null; return; } if (Math.abs(x) < 10) return; d.on = true; d.t = performance.now(); d.x0 = e.clientX; el.setPointerCapture(e.pointerId); const ids = [...lead(c).querySelectorAll('.me-dots button')].map((b) => b.dataset.do.split(':')[1]), at = ids.indexOf(M.star(c)); d.to = ids.length > 1 && !calm() ? { next: ids[(at + 1) % ids.length], prev: ids[(at + ids.length - 1) % ids.length] } : null; if (d.to) hang(); return; }
      d.x = Math.max(-el.clientWidth, Math.min(el.clientWidth, x)); d.last = [...d.last.slice(-4), [e.timeStamp, e.clientX]]; if (d.to) put(d.x);
    });
    /* Before member.js hears it: there a swipe only counts once it is over */
    const end = (e) => {
      if (!d || d.lands || e.pointerId !== d.id) return; if (!d.on) { d = null; return; } const x = d; if (!x.to) { d = null; return; }
      e.stopPropagation(); el.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 0);
      const [t0, a] = x.last[0], [t1, b] = x.last.at(-1), speed = (b - a) / Math.max(1, t1 - t0), step = e.type === 'pointercancel' ? 0 : Math.abs(speed) > .35 && Math.sign(speed) === Math.sign(x.x) ? -Math.sign(speed) : Math.abs(x.x) > el.clientWidth * .4 ? -Math.sign(x.x) : 0, n = lead(c); d.lands = true;
      n.setAttribute('data-row', 'land'); n.setAttribute('data-to', step); put(d.x = -step * el.clientWidth);
      setTimeout(() => { d = null; if (step) { Object.assign(c.f, { star: step > 0 ? x.to.next : x.to.prev, was: '', next: '', leaving: '', stay: '1', turn: c.f.turn || 0 }); lead(c)?.setAttribute('data-row', 'there'); c.draw(); c.onworld(); lead(c)?.setAttribute('data-row', 'there'); requestAnimationFrame(() => requestAnimationFrame(clear)); } else clear(); }, 340);
    };
    el.addEventListener('pointerup', end, true); el.addEventListener('pointercancel', end, true);
  }
  S.draw = function () { const out = draw.apply(this, arguments); if (this.kind === 'phone' && !this.leadWired) { this.leadWired = true; wire(this); } if (this.leadHang) this.leadHang(); return out; };
})();
