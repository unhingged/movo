/* The dead end check, after moviees' and hydrate's. It starts every use case, presses every control it can see, goes on from
   wherever that led, and reports: errors, controls that do nothing, are too small, covered, unnamed or cut off, text that
   runs over, more than one main button, and places with no way on. It works from what is drawn. Run by tools/demo-check.sh. */
window.MovoWalk = async function (o = {}) {
  const st = Movo.stage, problems = new Map(), seen = new Set(), per = o.per || 420, part = /^\d+of\d+$/.test(o.only || '') ? o.only.split('of').map(Number) : null, only = o.only; let presses = 0, places = 0, errs = [];
  const bad = (kind, where, what) => { const k = `${kind}|${where}|${what}`; if (!problems.has(k)) problems.set(k, { kind, where, what }); };
  window.addEventListener('error', (e) => errs.push(e.message)); const ce = console.error; console.error = (...a) => errs.push(a.join(' '));
  const drawAll = () => st.screens.forEach((s) => { try { s.draw(); } catch (e) { errs.push(`${e.message} ${(e.stack.split('\n')[1] || '').replace(/.*demo\//, '').replace(')', '')}`); } });
  /* Waiting steps run at once, in order, so a test that takes three seconds on screen takes none here */
  const queue = []; Movo.Surface.prototype.later = function (ms, fn) { const W = this.W; queue.push(() => { if (this.W === W && this.el.isConnected) { fn(this); this.onworld(); } }); };
  const settle = async () => { for (let i = 0; i < 260 && queue.length; i++) queue.shift()(); queue.length = 0; await null; await null; drawAll(); };
  const plain = (v) => JSON.stringify(v, (k, x) => (typeof x === 'function' ? 'fn' : k === 'toast' ? (x ? x.text : null) : x)), snap = () => ({ w: JSON.stringify(st.world.W), s: st.screens.map((c) => [plain({ ...c.v, toast: null }), plain(c.f)]) });
  const load = async (x) => { queue.length = 0; st.world.W = JSON.parse(x.w); st.screens.forEach((c, i) => { c.v = JSON.parse(x.s[i][0]); c.f = JSON.parse(x.s[i][1]); }); drawAll(); };
  const name = (el) => (el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].textContent) || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50);
  const type = (el) => { el.value = el.type === 'password' ? 'Longenough1' : el.type === 'email' || /mail/i.test(el.dataset.model) ? 'nora@example.com' : /url|address/i.test(el.dataset.model) ? 'http://192.168.1.20:8080' : 'Dune'; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const layer = (c) => [...c.el.querySelectorAll('[aria-modal]')].at(-1) || c.el, where = (c, id) => `${id} ${c.kind}/${c.v.at}${c.v.sheet ? ` sheet ${c.v.sheet.id}` : ''}${c.v.ask ? ' alert' : ''}`;
  const place = (c, i, id) => `${id}|${i}|${c.v.as}|${c.v.at}|${c.v.sheet && c.v.sheet.id}|${!!c.v.ask}|${[...layer(c).querySelectorAll('button,input,select')].map((e) => `${(e.dataset.do || e.dataset.model || '').split(':')[0]}${e.disabled ? '-' : ''}`).filter((x, n, a) => a.indexOf(x) === n).join()}`;
  const inRow = (el, top) => { for (let e = el.parentElement; e && e !== top; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX) && !e.hasAttribute('data-scroll')) return true; return false; };
  /* The player keeps its parts in the page and hides them, and it has a state of its own that isn't in c.v */
  const shown = (e) => !e.closest('.wp') || e.checkVisibility({ visibilityProperty: true }), film = () => st.screens.map((c) => (c.wp && c.wp.x ? c.wp.el.outerHTML : '')).join();
  /* A button may be smaller for the eye than for the finger: a ::before that lies all around it counts. How much wider and higher that makes it */
  const around = (el) => { const s = getComputedStyle(el, '::before'), [l, r, t, b] = [s.left, s.right, s.top, s.bottom].map((v) => -parseFloat(v)); return s.content !== 'none' && s.position === 'absolute' && s.pointerEvents !== 'none' && getComputedStyle(el).position !== 'static' && [l, r, t, b].every((v) => v >= 0) ? [l + r, t + b] : [0, 0]; };
  function look(c, id) {
    const box = layer(c), w = where(c, id), r0 = c.el.getBoundingClientRect(), z = Math.min(r0.width, r0.height) / Math.min(c.el.offsetWidth, c.el.offsetHeight) || 1 /* a phone can lie */, phone = c.kind === 'phone' || c.pad, min = phone ? 43 : 27, mains = [...box.querySelectorAll('.b.main')].filter((e) => !e.closest('.row, [data-many], [inert]') && shown(e));
    if (mains.length > 1) bad('two main buttons', w, mains.map(name).join(' / ')); if (/undefined|NaN|\[object|null,/.test(box.innerText)) bad('broken text', w, (box.innerText.match(/.{0,30}(undefined|NaN|\[object|null,).{0,20}/) || [''])[0]); if (/\u2014/.test(box.innerText)) bad('em dash', w, box.innerText.match(/.{0,20}\u2014.{0,20}/)[0]);
    for (const el of box.querySelectorAll('button, input, select, a[href]')) { if (el.closest('[data-swipe]')) continue; const n = name(el), r = el.getBoundingClientRect(), [wide, high] = around(el), W = r.width / z + wide, H = Math.max(r.height + high * z, el.closest('.box') ? el.closest('.box').getBoundingClientRect().height : 0) / z; if (!r.width || el.closest('.dim')) continue; if (!n && !el.placeholder && !el.closest('[aria-hidden="true"]')) bad('no name', w, el.outerHTML.slice(0, 80)); if (el.className !== 'toggle' && (W < min || H < (el.closest('.seg') ? Math.min(min, 36) : min))) bad('too small', w, `${n} is ${Math.round(W)} by ${Math.round(H)}`); if (el.dataset.do === undefined && el.dataset.model === undefined && el.nodeName === 'BUTTON' && !el.disabled) bad('does nothing', w, n); }
    for (const el of box.querySelectorAll('b, p, h1, h2, h3, span, small, label')) { if (!el.children.length && el.textContent.trim() && !el.closest('[aria-hidden="true"]')) { const r = el.getBoundingClientRect(), hs = inRow(el, c.el); if (r.width && !hs && (r.right > r0.right + 2 || r.left < r0.left - 2)) bad('cut off', w, el.textContent.trim().slice(0, 50)); } }
    const sc = c.el.querySelector('[data-scroll]'); if (sc && sc.scrollWidth > sc.clientWidth + 1) bad('scrolls sideways', w, `${sc.scrollWidth - sc.clientWidth}px`);
  }
  for (const cs of Movo.cases.filter((x, i) => (part ? i % part[1] === part[0] : !only || x.id === only))) {
    try { st.start(cs); } catch (e) { bad('does not start', cs.id, `${e.message} ${(e.stack.split('\n')[1] || '').replace(/.*demo\//, '').replace(')', '')}`); continue; }
    await settle(); const todo = [[snap(), 0]]; let used = 0; if (errs.length) { bad('error', cs.id, errs.join(' | ').slice(0, 200)); errs = []; }
    st.screens.forEach((c, i) => { seen.add(place(c, i, cs.id)); look(c, cs.id); places++; });
    while (todo.length && used < per) {
      const [at, depth] = todo.shift(); await load(at); let before = null;
      for (let i = 0; i < st.screens.length; i++) { const c = st.screens[i], ctl = [...layer(c).querySelectorAll('[data-do], input[data-model], select[data-model]')].filter((e) => !e.disabled && !e.closest('[inert], [data-swipe]') && !e.classList.contains('dim') && shown(e)), done = new Set();
        if (!ctl.length && !c.v.toast) bad('dead end', where(c, cs.id), 'nothing to press');
        /* A form with several empty fields only goes on when all of them are filled, so that is a step of its own */
        const blank = () => [...layer(c).querySelectorAll('input[data-model]:not([type="checkbox"])')].filter((e) => !e.value && !e.disabled && !e.closest('[inert]')), form = blank().map((e) => e.dataset.model);
        if (form.length > 1) { for (const m of form) { const el = blank().find((e) => e.dataset.model === m); if (el) { type(el); await settle(); } } const p = `${place(c, i, cs.id)}|filled`; if (!seen.has(p)) { seen.add(p); places++; look(c, cs.id); if (depth < 7) todo.push([snap(), depth + 1]); } }
        for (let k = 0; k < ctl.length && used < per; k++) { const probe = ctl[k], kind = (probe.dataset.do || probe.dataset.model).split(':')[0] + (probe.closest('.row') ? 'r' : ''); if (done.has(kind) && k > 14) continue; done.add(kind);
          await load(at); const el = [...layer(c).querySelectorAll('[data-do], input[data-model], select[data-model]')].filter((e) => !e.disabled && !e.closest('[inert], [data-swipe]') && !e.classList.contains('dim') && shown(e))[k]; if (!el) continue; const n = name(el), w0 = where(c, cs.id); if (before === null) before = plain(snap()); presses++; used++; const was = film(); if (window.gc && presses % 20 === 0) window.gc(); /* what is over is thrown away, otherwise one browser needs gigabytes */
          if (el.nodeName === 'INPUT') type(el); else if (el.nodeName === 'SELECT') { el.selectedIndex = (el.selectedIndex + 1) % el.options.length; el.dispatchEvent(new Event('input', { bubbles: true })); } else el.click();
          const toast = st.screens.some((s) => s.v.toast); await settle(); if (errs.length) { bad('error', w0, `${n}: ${errs.join(' | ').slice(0, 180)}`); errs = []; }
          const now = snap(), same = plain(now) === before && film() === was; if (same && !toast && el.nodeName === 'BUTTON' && el.getAttribute('aria-pressed') !== 'true' && el.getAttribute('aria-checked') !== 'true' && !/slide:|^wp\.full$/.test(el.dataset.do || '') && !el.hasAttribute('aria-current') && el.getAttribute('aria-disabled') !== 'true' && !el.dataset.same) bad('nothing changes', w0, n);
          st.screens.forEach((s, j) => { const p = place(s, j, cs.id); if (!seen.has(p)) { seen.add(p); places++; look(s, cs.id); if (depth < 7) todo.push([now, depth + 1]); } }); } }
    }
  }
  console.error = ce; return { cases: Movo.cases.filter((x, i) => (part ? i % part[1] === part[0] : !only || x.id === only)).length, places, presses, width: innerWidth, problems: [...problems.values()] };
};
