/* Apple's corner: it begins earlier than a circle and runs softly into the straight side. The app draws it on an iPhone, an iPad and an Apple TV,
   so their frames have it here too. The browser app and Android keep the round one, and so does everything in a browser without `corner-shape`.
   The superellipse that comes closest to Apple's has 1.23 times the radius: it is never further away than a 300th of the radius. On something low
   there isn't that much room, then it takes what there is, and a circle or a capsule stays one. An element carries it as data-mo-curve, because a
   redraw keeps only those. */
(function () {
  const M = window.Movo; if (!M || !M.Surface || !CSS.supports('corner-shape', 'superellipse(1.7)')) return;
  const rules = document.head.appendChild(document.createElement('style')).sheet, made = new Set(), seen = new WeakMap(), wait = new Set(), SIDES = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft']; let turn = 0;
  const apple = (s) => (s.kind === 'tv' ? s.el.dataset.tv !== 'android' : s.kind === 'phone' ? s.el.dataset.os !== 'android' : !!s.pad);
  const radii = (e, part) => { const c = getComputedStyle(e, part); return SIDES.map((k) => { const v = c[`border${k}Radius`]; return /^[\d.]+px$/.test(v) ? parseFloat(v) : -1; }); };
  /* The name of the corner an element gets, or nothing where a round one is right */
  const corner = (e, w, h) => {
    const r = radii(e), top = Math.max(...r); if (top < 2 || r.some((x) => x && x !== top)) return '';
    const high = (r[0] && r[3]) || (r[1] && r[2]) ? h / 2 : h, wide = (r[0] && r[1]) || (r[2] && r[3]) ? w / 2 : w, far = Math.min(top * 1.23, high, wide); if (far < top * 1.03) return '';
    const bend = Math.log2(-1 / Math.log2(1 - .2898 * top / far)), with_ = ['::before', '::after'].filter((part) => radii(e, part).every((x, i) => x === r[i]));
    const id = `${r.map((x) => (x ? far.toFixed(1) : 0)).join(' ')} ${bend.toFixed(2)}${with_.join('')}`; if (made.has(id)) return id; made.add(id);
    rules.insertRule(`${['', ...with_].map((part) => `[data-mo-curve="${id}"]${part}`).join(', ')} { border-radius: ${r.map((x) => (x ? `${far.toFixed(2)}px` : 0)).join(' ')} !important; corner-shape: superellipse(${bend.toFixed(3)}); }`, rules.cssRules.length); return id;
  };
  const pass = () => {
    turn = 0; const fresh = [];
    for (const s of wait) { if (!s.el.isConnected) continue; const yes = apple(s), dev = s.el.parentElement; for (const e of [...(dev && dev.classList.contains('device') ? [dev] : []), s.el, ...s.el.querySelectorAll('*')]) { if (!(e instanceof HTMLElement)) continue;
      if (!yes) { if (e.dataset.moCurve) { delete e.dataset.moCurve; seen.delete(e); } continue; }
      const w = e.offsetWidth, h = e.offsetHeight, k = `${e.className}|${e.getAttribute('style') || ''}|${w}|${h}`; if (w && h && seen.get(e) !== k) { seen.set(e, k); fresh.push([e, w, h]); } } }
    wait.clear(); if (!fresh.length) return;
    /* Read as the stylesheets have it, all at once, and only then write */
    rules.disabled = true; const ids = fresh.map((x) => corner(...x)); rules.disabled = false;
    fresh.forEach(([e], i) => { if (ids[i]) e.dataset.moCurve = ids[i]; else delete e.dataset.moCurve; });
  };
  const draw = M.Surface.prototype.draw;
  M.Surface.prototype.draw = function () { draw.call(this); wait.add(this); if (!turn) turn = requestAnimationFrame(pass); };
})();
