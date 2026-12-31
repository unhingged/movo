/* Pulled down past its top, the big picture of a page grows and stays at the top of the screen, as in the app on iPhone and iPad (src/kit/Stretch.tsx). Android stretches its pages by itself.
   Safari lets a page bounce, and then this only follows. With a mouse the page is held and drawn down. */
(() => {
  const TOP = '.mv.phone[data-os="iphone"] .ph .me-lead, .mv.phone[data-os="iphone"] .ph .ti-top, .mv.pad .me-lead, .mv.pad .ti-top', FAR = 74;
  const scroller = (n) => { for (let e = n.parentElement; e; e = e.parentElement) if (/(auto|scroll)/.test(getComputedStyle(e).overflowY)) return e; return null; };
  const topOf = (s) => [...s.querySelectorAll(TOP)].find((t) => t.getBoundingClientRect().height > 0);
  const sign = (s) => { const at = s.parentElement; let n = at.querySelector(':scope > .pull-sign'); if (!n) { n = document.createElement('i'); n.className = 'spin pull-sign'; n.setAttribute('aria-hidden', 'true'); at.append(n); const b = s.getBoundingClientRect(), a = at.getBoundingClientRect(), z = a.width / at.offsetWidth || 1; n.style.left = `${(b.left - a.left + b.width / 2) / z}px`; } return n; };
  /* by: how far the page is below its top. held: the page doesn't move by itself, so it is moved here */
  const put = (s, by, held, busy) => {
    const top = topOf(s), room = top && top.querySelector('.me-room, .ti-room'); if (!room) return;
    const more = by + Math.min(by, 12); top.toggleAttribute('data-pull', by > 0);
    room.style.transformOrigin = by > 0 ? '50% 100%' : ''; room.style.scale = by > 0 ? String(1 + more / room.offsetHeight) : '';
    // The bar at the top of the iPad stays where it is
    if (held) { [...s.children].forEach((c) => { c.style.translate = by > 0 ? `0 ${by}px` : ''; }); s.querySelectorAll('.topbar').forEach((b) => { b.style.translate = by > 0 && b.parentElement !== s ? `0 ${-by}px` : ''; }); }
    const n = by > 0 || busy ? sign(s) : s.parentElement.querySelector(':scope > .pull-sign'); if (n) { if (by > 0 || busy) n.style.opacity = String(busy ? 1 : Math.min(1, Math.max(0, (by - 18) / (FAR - 18)))); else n.remove(); }
  };
  document.addEventListener('scroll', (e) => { const s = e.target; if (s.nodeType !== 1 || s.pulled) return; const by = Math.max(0, -s.scrollTop); if (by || s.bounced) { s.bounced = by > 0; put(s, by, false); } }, { capture: true, passive: true });

  const back = (s, from, to, busy, then) => { const t0 = performance.now(), long = 420, step = (t) => { const k = Math.min(1, (t - t0) / long), e = 1 - (1 - k) ** 4; put(s, from + (to - from) * e, true, busy); if (k < 1) requestAnimationFrame(step); else then(); }; requestAnimationFrame(step); };
  let d = null;
  document.addEventListener('selectstart', (e) => { if (d) e.preventDefault(); });
  document.addEventListener('dragstart', (e) => { if (d) e.preventDefault(); });
  document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button || d) return; const top = e.target.closest?.(TOP), s = top && scroller(top); if (!s || s.scrollTop > 0 || s.pulled) return; d = { s, x: e.clientX, y: e.clientY, z: s.getBoundingClientRect().width / s.offsetWidth || 1, id: e.pointerId, on: false, by: 0 }; });
  document.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return; const x = e.clientX - d.x, y = (e.clientY - d.y) / d.z;
    if (!d.on) { if (Math.abs(x) > 10 || y < -6) { d = null; return; } if (y < 12) return; d.on = d.s.pulled = true; d.s.setPointerCapture?.(d.id); }
    const h = d.s.clientHeight, f = Math.max(0, y - 12); d.by = (1 - 1 / (f * .55 / h + 1)) * h; put(d.s, d.by, true);
  });
  const end = (e) => {
    if (!d || e.pointerId !== d.id) return; const x = d; d = null; if (!x.on) return;
    // Letting go over a button isn't a press
    const no = (c) => { c.stopPropagation(); c.preventDefault(); }; addEventListener('click', no, true); setTimeout(() => removeEventListener('click', no, true), 40);
    const home = () => back(x.s, x.by, 0, false, () => { put(x.s, 0, true); x.s.pulled = false; });
    if (x.by < FAR) home(); else back(x.s, x.by, FAR - 14, true, () => setTimeout(() => { x.by = FAR - 14; home(); }, 700));
  };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
})();
