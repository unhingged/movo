/* Watching in the browser. The film, the words and the actions are those of play.js, the lists those of the phone (play-phone.js), so there is one source for all of
   them. The places are those of a phone that lies across: close and small window at the top left, loudness and full screen at the top right, the three large ones in the
   middle, title and pill above the bar, words below it. The first half says what the pill, the menus, the words and Info say on every screen of the player.
   The same as web/src/slices/play in the real app, with the same markup. Looks: play-web.css. */
(function () {
  const M = window.Movo, P = M.play, { esc, btn, icon } = M, T = M.title, F = P.fresh, H = P.Hand.prototype, I = window.MovoIcons, { b, chapters, time, mins } = P;
  I.wave = I.wave || '<path d="M3 10.500v3M7.500 7v10M12 3.500v17M16.500 8v8M21 10.500v3"/>';

  /* ---------- What every screen of the player shares ---------- */
  /* What Info says. A number is never made into another one, so each keeps what it is counted in */
  F.about = (p) => {
    const x = p.x, e = x.e, W = p.c.W, t = T(x.id), f = (window.MovoFacts || {})[x.id] || {}, key = W.omdb && W.omdb.key && W.omdb.on !== false;
    return { title: t.t, line: F.line(p), pic: P.still(x.id, e), say: t.s, facts: [`${t.y}`, mins(x.len), f.age === undefined ? '' : f.age ? `${f.age}+` : 'All ages', t.g.join(', ')].filter(Boolean),
      scores: [f.imdb && W.imdb !== false && [f.imdb.toFixed(1), 'of 10', 'IMDb'], f.rt && key && [`${f.rt}%`, 'of critics', 'Rotten Tomatoes'], f.mc && key && [`${f.mc}`, 'of 100', 'Metacritic']].filter(Boolean) };
  };
  /* The quiet line at the title of an episode. What is read out says it in full */
  F.line = (p) => { const { e, s, n } = p.x; return e ? `S${s} E${n} · ${e.name}` : ''; };
  /* The phone's one list, cut where its headings are. on: what this screen is called */
  F.menu = (p, k, on) => {
    const all = H.choices.call(p, p.like).replace(/This (phone|iPad|TV) can/, `This ${on} can`), at = (h) => all.indexOf(`<h4>${h}</h4>`), [sound, speed] = [at('Sound'), at('Speed')];
    return { subs: all.slice(0, sound), sound: all.slice(sound, speed), speed: all.slice(speed) }[k] || '';
  };
  F.MENUS = [['speed', 'gauge', 'Speed and picture'], ['sound', 'wave', 'Sound'], ['subs', 'captions', 'Subtitles']];
  /* The words below the bar: [what opens, what it says]. Chapters only for a film that has some */
  F.words = (p) => { const x = p.x; return [['info', 'Info'], x.e ? ['eps', 'Episodes'] : chapters(x).length > 1 && ['eps', 'Chapters'], P.after(p.c.W, x.id, x.s, x.n) && ['next', 'Next episode']].filter(Boolean); };
  F.info = (p) => { const a = F.about(p); return `<span class="wp-shot"><img src="${a.pic}" alt=""></span><div class="wn-what"><p class="wn-facts">${a.facts.map((x) => `<span>${esc(x)}</span>`).join('')}</p><p class="wn-say">${esc(a.say)}</p>${a.scores.length ? `<p class="wn-scores">${a.scores.map(([v, of, who]) => `<span><b>${v}</b> ${of}<small>${who}</small></span>`).join('')}</p>` : ''}</div>${btn('From the beginning', 'wp.first', { icon: 'undo' })}`; };
  /* Says at the menu whether there is more further down */
  F.more = (n) => { const i = n.querySelector('.in'); if (i) n.toggleAttribute('data-more', i.scrollHeight - i.scrollTop - i.clientHeight > 6); };
  P.act('first', (p) => { p.panel = ''; p.want = 'wp.toggle'; p.seek(0); });

  /* ---------- The browser ---------- */
  const MENU = ['speed', 'sound', 'subs'], LOW = ['info', 'eps'], KEY = { subs: 'S', sound: 'A', info: 'I', eps: 'E', next: 'N' }, tip = (t, k) => `<i class="wp-tip" aria-hidden="true">${t}${k ? `<kbd>${k}</kbd>` : ''}</i>`, SHOWS = { look: 'speed', picture: 'speed', parts: 'eps' };
  class Web extends P.Player {
    constructor(c) { super(c); this.el.classList.add('wn', 'wn-web'); }
    get menu() { return MENU.includes(this.panel); } get low() { return LOW.includes(this.panel); }
    /* show and peek: for a picture on a board */
    open(o) { this.lent = null; const k = SHOWS[o.show] || o.show; super.open({ ...o, show: [...MENU, ...LOW].includes(k) ? k : '' }); if (o.peek) { this.pull = +o.peek; this.n('.wp-bar').dataset.on = ''; this.live(); setTimeout(() => { if (this.x) this.peek(this.pull); }, 60); } }

    build() {
      const x = this.x, e = x.e, name = esc(T(x.id).t); this.last = this.menuWas = this.lowWas = this.infoWas = null; this.el.setAttribute('aria-label', `${name}, playing`);
      this.el.innerHTML = `<div class="wp-picture"><div class="wd-reel"></div></div><p class="wp-subs" aria-hidden="true"></p><button class="wp-press" data-do="wp.press" tabindex="-1" aria-hidden="true"></button>${this.apart}
        <div class="wp-ui"><div class="wp-shade"></div>
          <header>${b('Close', 'close', 'close', { cap: 'Esc', c: 'wn-glass' })}${b('Small window', 'pip', 'small', { cap: 'P', key: 'p', c: 'wn-glass' })}<span class="ww-gap"></span>
            <span class="ww-loud wn-glass">${b('Sound off', 'mute', 'sound', { cap: 'M', key: 'm', c: 'wp-mute' })}<span class="wp-vol"><input type="range" min="0" max="100" aria-label="Volume"></span></span>${b('Full screen', 'full', 'full', { cap: 'F', key: 'f', c: 'wp-full wp-end-r wn-glass' })}</header>
          <div class="wp-mid">${b('Ten seconds back', 'jump:-10', 'back10', { cap: '←', key: 'ArrowLeft', c: 'wp-ten wn-glass' })}${b('Pause', 'toggle', 'pause', { cap: 'Space', key: 'Space', c: 'wp-play wn-glass' })}${b('Ten seconds on', 'jump:10', 'on10', { cap: '→', key: 'ArrowRight', c: 'wp-ten wn-glass' })}</div>
          <div class="ww-low"><div class="ww-head"><div class="ww-top"><div class="wp-title"><b>${name}</b><small>${e ? `<span>${esc(F.line(this))}</span>` : ''}<span class="wp-ends"></span></small></div>
              <div class="wn-pill wn-glass" role="group" aria-label="Speed, sound and subtitles">${F.MENUS.map(([k, ic, says]) => b(says, `panel:${k}`, ic, { cap: KEY[k], key: (KEY[k] || '').toLowerCase(), a: 'aria-haspopup="dialog" aria-expanded="false"', c: `wp-p${k} wp-end-r` })).join('')}</div></div>
            ${this.rail}
            <div class="wn-words">${F.words(this).map(([k, says]) => `<button class="wn-word wn-glass wp-p${k}" data-do="wp.${k === 'next' ? 'on' : `panel:${k}`}" data-word="${k}" aria-keyshortcuts="${KEY[k].toLowerCase()}" ${k === 'next' ? '' : 'aria-expanded="false"'}>${says}${tip(says, KEY[k])}</button>`).join('')}</div></div>
            <div class="ww-shelf"></div><div class="wn-about"></div></div></div>
        <aside class="wn-menu wn-glass thick" role="dialog" hidden></aside>${this.over}`;
      for (const q of ['.wp-skip', '.wp-next', '.wp-jump', '.wp-say']) this.n(q).classList.add('wn-glass'); this.n('.wp-next').classList.add('thick');
      this.bar(); const v = this.n('.wp-vol input'); v.addEventListener('input', () => { this.like.vol = v.value / 100; this.like.mute = this.like.vol === 0; this.paint(); }); const s = this.n('.ww-shelf'); this.n('.wn-menu').addEventListener('scroll', () => F.more(this.n('.wn-menu')), true); s.addEventListener('scroll', () => this.ends_(), true); this.tall(); this.paint();
    }
    /* What the words need, and what comes from below or by itself. Somebody can have larger text, in Safari and Firefox even only the text */
    tall() {
      if (this.eye) this.eye.disconnect(); const put = (k, v) => this.el.style.setProperty(k, `${Math.ceil(v)}px`), high = (n) => (n && n.offsetHeight) || 0;
      this.size = () => { if (!this.x) return; put('--low-is', high(this.n('.ww-head'))); if (this.low) { const up = this.panel === 'info' ? this.n('.wn-about').scrollHeight : high(this.n('.ww-shelf')); put('--up-is', up); this.el.toggleAttribute('data-tight', this.el.clientHeight - high(this.n('.ww-low')) - up < 60); } put('--over-is', high(this.n('.wp-next')) || high(this.n('.wp-skip'))); };
      this.eye = new ResizeObserver(() => this.size()); for (const q of ['.ww-head', '.ww-shelf', '.wn-about', '.wp-next', '.wp-skip']) this.eye.observe(this.n(q)); this.size();
    }
    /* The small picture above the pointer, a little past the ends of the bar when it has to */
    get beyond() { return 56; }

    paint() {
      const f = document.activeElement; super.paint(); if (!this.x) return; const el = this.el;
      /* The three large buttons go while the small window is open, so the keyboard goes to the way back, and from there to the middle again */ const far = this.n('.wp-apart'), mid = this.n('.wp-mid'); if (f && this.pip && mid.contains(f)) far.querySelector('.b').focus({ preventScroll: true }); else if (f && !this.pip && far.contains(f)) mid.querySelector('.wp-play').focus({ preventScroll: true });
      el.toggleAttribute('data-menu', this.menu && !this.wrong); el.toggleAttribute('data-low', this.low && !this.wrong); el.querySelectorAll('.wn-pill .wp-b').forEach((n, i) => n.setAttribute('aria-expanded', MENU[i] === this.panel)); el.querySelectorAll('.wn-word').forEach((n) => { if (n.dataset.word !== 'next') n.setAttribute('aria-expanded', n.dataset.word === this.panel); }); }
    /* Today's panel stays away. What is wrong and the waiting still come from there */
    more() { const p = this.panel; this.panel = ''; try { super.more(); } finally { this.panel = p; } const w = this.n('.wp-wrong'); if (w) w.classList.add('wn-glass', 'thick'); this.menu_(); this.low_(); }
    menu_() {
      const n = this.n('.wn-menu'), k = this.panel, on = this.menu && !this.wrong; n.hidden = !on; if (!on) { this.menuWas = null; return; } const html = F.menu(this, k, 'browser'); if (html === this.menuWas) return;
      const f = document.activeElement, stood = [...n.querySelectorAll('button')].indexOf(f), to = f && n.contains(f) ? f.dataset.do : '', old = n.querySelector('.in'), top = old && this.menuOf === k ? old.scrollTop : 0, first = !this.menuWas || this.menuOf !== k; this.menuWas = html; this.menuOf = k; n.innerHTML = `<div class="in">${html}</div>`; n.setAttribute('aria-label', F.MENUS.find((m) => m[0] === k)[2]); n.style.setProperty('--from', `${(MENU.length - 1 - MENU.indexOf(k)) * 46 + 26}px`); n.classList.toggle('new', first); n.firstElementChild.scrollTop = top; F.more(n);
      const back = first ? n.querySelector('[aria-checked="true"], [aria-pressed="true"]') || n.querySelector('button') : to && (n.querySelector(`[data-do="${CSS.escape(to)}"]`) || [...n.querySelectorAll('button')].at(stood) || n.querySelector('button')); if (back) back.focus({ preventScroll: true });
    }
    /* Below the words: the chapters or episodes in a row, or what this is */
    low_() {
      const s = this.n('.ww-shelf'), a = this.n('.wn-about'), k = this.wrong ? '' : this.panel, f = document.activeElement; if (!this.low && f && (s.contains(f) || a.contains(f))) this.el.focus({ preventScroll: true });
      if (k === 'info') { const html = F.info(this); if (html !== this.infoWas) { this.infoWas = html; a.innerHTML = html; } if (this.lowOf !== k) setTimeout(() => { const n = a.querySelector('button'); if (n && this.panel === k) n.focus({ preventScroll: true }); }, 0); }
      if (k === 'eps') { const html = `<div class="ww-row">${this.x.e ? this.episodes(this.c.W) : this.scenes()}</div>${[['-1', 'back', 'Earlier ones'], ['1', 'next', 'Later ones']].map(([by, ic, says]) => `<button class="ww-go wn-glass" data-do="wp.row:${by}" data-by="${by}" aria-label="${says}" tabindex="-1">${icon(ic)}</button>`).join('')}`, first = this.lowOf !== k; if (html !== this.lowWas) { const r = s.querySelector('.ww-row'), at = r ? r.scrollLeft : 0, to = f && s.contains(f) ? f.dataset.do : ''; this.lowWas = html; s.innerHTML = html; s.firstElementChild.scrollLeft = at; const back = to && (s.querySelector(`[data-do="${CSS.escape(to)}"]`) || [...s.querySelectorAll('.wp-ep')].pop()); if (back) back.focus({ preventScroll: true }); }
        if (first) { const r = s.firstElementChild, on = r.querySelector('[aria-current]') || r.querySelector('.wp-ep'); if (on) { r.scrollLeft = Math.max(0, on.offsetLeft - on.offsetWidth - 40); setTimeout(() => { if (this.panel === k) on.focus({ preventScroll: true }); }, 0); } } this.ends_(); }
      this.lowOf = k; if (k) this.size();
    }
    /* Whether there is more on this side of the row */
    ends_() { const r = this.n('.ww-row'); if (r) this.el.querySelectorAll('.ww-go').forEach((n) => { n.hidden = n.dataset.by < 0 ? r.scrollLeft < 8 : r.scrollLeft > r.scrollWidth - r.clientWidth - 8; }); }

    /* Subtitles that somebody moved, and those that are only there until one is back where one was */
    live() { const x = this.x, k = this.like; if (!x) return; const at = x.at, was = k.sub, lent = this.lent && !was && at < this.lent; if (this.lent && at >= this.lent + 1) this.lent = null; if (lent) k.sub = 'English'; x.at = Math.max(0, at - (k.shift || 0) * .5); try { super.live(); } finally { k.sub = was; x.at = at; } if (k.shift) { const t = this.el.querySelectorAll('.wp-t'), now = this.pull !== undefined ? this.pull * x.len : at; t[0].textContent = time(now); t[1].textContent = `-${time(x.len - now)}`; } this.el.toggleAttribute('data-lent', !!lent); }

    keys(e) {
      if (!this.x || !this.el.isConnected || e.metaKey || e.ctrlKey || e.altKey || !(this.c.el.contains(e.target) || e.target === document.body)) return; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, own = { s: 'subs', a: 'sound', i: 'info', e: 'eps' }[k];
      if (own) { e.preventDefault(); if (!this.wrong && this.n(`.wp-p${own}`)) this.c.run(`wp.panel:${own}`); return; } if (this.panel && /^Arrow/.test(k)) { e.preventDefault(); this.steer(k.slice(5)); return; } super.keys(e);
    }
    /* The arrows inside what is open: up and down in a menu, left and right in a row */
    steer(k) {
      const a = document.activeElement, by = k === 'Left' || k === 'Up' ? -1 : 1, across = k === 'Left' || k === 'Right', to = (n) => { if (n) { n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }, next = (l) => to(l[l.indexOf(a) + by]);
      if (this.menu) { const l = [...this.n('.wn-menu').querySelectorAll('.wp-pick, button.wp-find, .seg, .wp-when')], i = l.findIndex((n) => n === a || n.contains(a)), box = l[i]; if (across) { if (box && box !== a) next([...box.querySelectorAll('button')]); return; } const n = l[i < 0 ? 0 : i + by]; to(n && (n.matches('button') ? n : n.querySelector('[aria-pressed="true"]') || n.querySelector('button'))); return; }
      const words = [...this.el.querySelectorAll('.wn-word')], here = [...this.el.querySelectorAll(this.panel === 'eps' ? '.ww-row button' : '.wn-about button')], w = words.includes(a); if (across) next(w ? words : here); else if (k === 'Up' && !w) to(words.find((n) => n.dataset.word === this.panel)); else if (k === 'Down' && w) to(here.find((n) => n.matches('[aria-current]')) || here[0]);
    }
  }
  for (const k of ['episodes', 'scenes', 'choices', 'found', 'words', 'finds', 'find', 'ep', 'jump', 'peeked', 'rail']) Object.defineProperty(Web.prototype, k, Object.getOwnPropertyDescriptor(H, k));
  P.act('row', (p, by) => { const r = p.n('.ww-row'); if (r) r.scrollBy({ left: +by * r.clientWidth * .8, behavior: p.el.closest('.calm') || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
  F.web = Web; Object.assign(P, { Web });
})();
