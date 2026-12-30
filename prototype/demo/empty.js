/* Empty pages. M.empty(icon, title, text, act, look): "room" is the round room of covers, "grey" the same in black and white, "film" the
   strip of lines, "strip" a short one for filters, searches and windows. Without a look it stays plain: errors, locks, things that are gone.
   Loaded right after core.js, so that every part of the prototype gets this M.empty. The styles are in empty.css, classes start with em-. */
(function () {
  const M = window.Movo, HERE = new URL('.', document.currentScript.src).href, plain = M.empty, root = document.documentElement, times = (n, f) => Array.from({ length: n }, (_, i) => f(i));

  /* The covers are the twelve beside the sign-in (member.js): what the world watches this week. movo keeps them for that page anyway, so an
     empty page never asks for a picture. It never shows what somebody here asked for, watched or has */
  const WALL = ['dune', 'spirited-away', 'severance', 'amelie', 'interstellar', 'bluey', 'grand-budapest', 'parasite', 'arcane', 'her', 'coco', 'fury-road'];
  M.wall = () => WALL;
  /* Twelve places, as on that wall. With fewer covers they stand far apart, and the places between them stay grey */
  const places = () => { const l = M.wall(), n = Math.min(l.length, 12); return times(12, (i) => ((i * n) % 12 < n ? l[Math.floor((i * n) / 12)] : '')); }, src = (id) => `${HERE}posters/${id}.jpg`;

  /* A ring has 24 places, so every cover hangs there twice, and the lower ring is half a round ahead: what is above isn't below */
  const ring = (all, ahead, k) => `<div class="em-wall ${k}" aria-hidden="true"><div><div class="em-ring">${times(24, (i) => { const id = all[(i + ahead) % 12]; return `<i style="--i:${i}">${id ? `<img src="${src(id)}" alt="" onload="this.dataset.moOn = ''" onerror="this.remove()">` : ''}</i>`; }).join('')}</div></div></div>`;

  /* 72 lines: every cover is three of its own columns of colour, twice, each time others. Below them the same lines in grey */
  const WIDE = [15, 9, 21, 7, 12, 18, 6, 14, 10, 24, 8, 13], COLUMN = [20, 46, 70, 32, 58, 11]; let sum = 0;
  const LINES = times(72, (i) => { const w = WIDE[(i * 5) % 12]; sum += w; return { at: sum - w, w, of: Math.floor(i / 3) % 12, x: COLUMN[(i % 3) + (i < 36 ? 0 : 3)], g: (i * 7) % 10 }; }), part = (n) => `${+((n / sum) * 100).toFixed(3)}%`;
  const GREY = `linear-gradient(90deg, ${LINES.map((l) => `var(--g${l.g}) ${part(l.at)} ${part(l.at + l.w)}`).join(', ')})`, lines = (all) => `<i class="em-lines" style="background-image:${GREY}"><canvas width="${sum * 3}" height="80" data-of="${all.join(' ')}"></canvas></i>`;
  /* A cover, 90 columns wide and ten rows high, so nothing is left of it but where its colours are */
  const cut = (from, h) => { const c = Object.assign(document.createElement('canvas'), { width: 90, height: h }), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, 90, h); return c; };
  const small = new Map(), shrink = (id) => { if (!small.has(id)) { const i = new Image(); i.src = src(id); small.set(id, i.decode().then(() => cut(cut(i, 40), 10)).catch(() => null)); } return small.get(id); };
  const paint = async (c) => { const of = c.dataset.of; if (c.of === of) return; c.of = of; const all = await Promise.all(of.split(' ').map((id) => id && shrink(id))); if (c.of !== of || !all.some(Boolean)) return; const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; LINES.forEach((l) => { if (all[l.of]) g.drawImage(all[l.of], l.x, 0, 1, 10, l.at * 3, 0, l.w * 3, c.height); }); c.setAttribute('data-mo-on', ''); };

  const LOOKS = {
    room: (words) => { const all = places(); return `${ring(all, 0, '')}<div class="em-say">${words}</div>${ring(all, 6, 'low')}`; },
    film: (words) => { const one = lines(places()); return `<div class="em-band" aria-hidden="true"><div class="em-reel">${one.repeat(4)}</div></div><div class="em-say">${words}</div>`; },
    strip: (words) => `<div class="em-short" aria-hidden="true">${lines(places())}</div><div class="em-say">${words}</div>`,
  };
  M.empty = (ic, title, text, act = '', look = '') => (look ? `<div class="em em-${look}" data-k="em">${LOOKS[look === 'grey' ? 'room' : look](`<h2>${title}</h2><p>${text}</p>${act}`)}</div>` : plain(ic, title, text, act));

  /* The room turns once in four minutes, the strip goes about 4 points a second. Both go on where they were, and stand while nobody sees them */
  const MOVES = { 'em-ring': [{ rotate: ['y 0deg', 'y -360deg'] }, 240000], 'em-reel': [{ translate: ['0', '-25%'] }, 350000] }, going = new Map(), few = matchMedia('(prefers-reduced-motion: reduce)'), calm = () => few.matches || root.dataset.motion === 'less' || root.dataset.motion === 'off';
  const rest = () => going.forEach((a, n) => { const still = !n.isConnected || document.hidden || calm() || !!n.closest('.page[inert], .em-rest'); if (still !== (a.playState === 'paused')) a[still ? 'pause' : 'play'](); if (!n.isConnected) going.delete(n); });
  const wake = (el) => { el.querySelectorAll('.em-lines canvas').forEach(paint); el.querySelectorAll('.em-ring, .em-reel').forEach((n) => { if (going.has(n)) return; const [frames, duration] = MOVES[n.className], a = n.animate(frames, { duration, iterations: Infinity }); a.currentTime = calm() ? 0 : performance.now(); going.set(n, a); }); rest(); };
  M.emptyRest = rest; document.addEventListener('visibilitychange', rest); few.addEventListener('change', rest);
  const draw = M.Surface.prototype.draw; M.Surface.prototype.draw = function () { draw.call(this); wake(this.el); };
})();
