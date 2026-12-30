/* The four designs for empty pages that were not chosen: A, B, E and F. Only the board uses them (prototype/empty.html), and it loads this after
   demo/empty.js, which has the two that were chosen. Without c.v.em nothing changes. Classes start with eo-.
   A design gets what an empty page always had (icon, title, text, button) and the covers movo has at hand: many, two or none. */
(function () {
  const M = window.Movo, HERE = new URL('..', document.currentScript.src).href, { esc, icon } = M, plain = M.empty;

  /* ---------- What the designs draw with ---------- */
  const COVERS = {
    many: ['spirited-away', 'dune', 'la-la-land', 'paddington-2', 'interstellar', 'grand-budapest', 'arrival', 'coco', 'little-women', 'severance', 'amelie', 'palm-springs', 'past-lives', 'shogun', 'truman-show', 'bluey', 'before-sunrise', 'arcane', 'her', 'the-bear', 'everything-everywhere', 'aftersun'],
    two: ['spirited-away', 'la-la-land'], none: [] };
  /* Wide pictures for the design with a subtitle. x and y say what stays in view when a phone cuts the sides off */
  const WIDE = { 'slow-horses': ['-wide.jpg', 40, 26, 'Slow Horses'], severance: ['-wide.jpg', 52, 40, 'Severance'], 'the-bear': ['-wide.jpg', 78, 14, 'The Bear'], 'only-murders': ['-wide.jpg', 73, 4, 'Only Murders in the Building'], arcane: ['.wide.webp', 50, 60, 'Arcane'], bluey: ['.wide.webp', 52, 30, 'Bluey'], shogun: ['-wide.jpg', 82, 24, 'Shōgun'] };
  const STILL = { downloads: 'slow-horses', requests: 'severance', mine: 'the-bear', library: 'only-murders', filter: 'shogun', search: 'arcane', indexers: 'slow-horses', notes: 'bluey' }, PAIR = ['slow-horses', 'severance'];
  const list = (c) => COVERS[c.v.em.n] || [], pic = (id, k = '') => `<img class="${k}" src="${HERE}posters/${id}.jpg" alt="" decoding="async" onerror="this.remove()">`;
  /* The two colours movo knows of every cover before the picture is there. Without a cover: the grey of a projector with no film */
  const tint = (id) => { const l = (id && M.lightOf(id)) || { h1: 260, c1: .012, h2: 80, c2: .012 }; return `--h1:${l.h1};--c1:${l.c1};--h2:${l.h2};--c2:${l.c2}`; };
  const words = (t, x) => `<h2>${t}</h2><p>${x}</p>`, times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');

  /* ---------- The designs. Everything that isn't words or a button is hidden from a screen reader ---------- */
  const DRAW = {
    /* A. A cover turned to the wall: only its light can be seen, around the edges */
    A(c, o) {
      const l = c.v.em.n === 'many' ? ['dune', 'paddington-2', 'palm-springs', 'little-women', 'severance'] : list(c), n = l.length;
      return `<div class="eo-wall" aria-hidden="true" data-n="${n}" style="--n:${n}">${(n ? l : ['']).map((id, i) => `<i class="eo-lamp" style="--i:${i};${tint(id)}">${id ? `<span class="eo-far">${pic(id)}</span><span class="eo-rim">${pic(id)}</span>` : '<span class="eo-far"></span><span class="eo-rim"></span>'}</i>`).join('')}<b class="eo-back">${icon(o.ic)}</b></div><div class="eo-say">${o.words}${o.act}</div>`;
    },
    /* B. movo's five frames, as large as covers. The one this page is about stands open */
    B(c, o) {
      const l = list(c), at = { requests: 0, mine: 0, indexers: 2, downloads: 3, library: 4, notes: 4 }[o.page], by = [1, 3, 7, 5, 9];
      return `<div class="eo-five ${at === undefined ? 'none' : ''}" aria-hidden="true" style="--at:${at ?? 9}">${M.FRAMES.map((f, i) => { const id = l.length ? l[(l.length > 2 ? by[i] : i) % l.length] : ''; return `<span class="${i === at ? 'now' : i < at ? 'done' : 'next'}" style="--i:${i}"><i style="${tint(id)}">${i === at ? icon(o.ic) : id ? pic(id) : ''}</i><em>${f}</em></span>`; }).join('')}</div><div class="eo-say">${o.words}${o.act}</div>`;
    },
    /* E. A film still, and the message is its subtitle */
    E(c, o) {
      const l = c.v.em.n, id = l === 'none' ? '' : l === 'two' ? PAIR[['requests', 'library', 'search', 'notes'].includes(o.page) ? 1 : 0] : STILL[o.page] || 'slow-horses', w = WIDE[id];
      return `<figure class="eo-still ${id ? '' : 'none'}"><div class="eo-shot" aria-hidden="true" style="${w ? `--x:${w[1]}%;--y:${w[2]}%;` : ''}${tint(id)}">${id ? `<img src="${HERE}stills/${id}${w[0]}" alt="" decoding="async" onerror="this.remove()">` : ''}</div><h2><span>${o.title}</span></h2></figure><div class="eo-say"><p>${o.text}</p>${o.act}${w ? `<small>Picture: ${esc(w[3])}</small>` : ''}</div>`;
    },
    /* F. The cinema before the film. The message stands on the screen, and its light falls on the empty seats */
    F(c, o) {
      const l = list(c).filter((id) => !['spirited-away'].includes(id) || c.v.em.n === 'two').slice(0, 4), n = l.length, takes = (f) => (n ? l : ['']).map((id, i) => `<i class="eo-take" style="--i:${i};${tint(id)}">${f(id)}</i>`).join('');
      return `<div class="eo-room" aria-hidden="true" data-n="${n}">${takes(() => '<u></u>')}<s></s><s></s><s></s>${takes(() => '<s></s><s></s><s></s>')}</div><div class="eo-screen" data-n="${n}"><div aria-hidden="true">${takes(() => '')}</div>${o.words}</div><div class="eo-say">${o.act}</div>`;
    },
  };

  /* ---------- Which empty page this is. Errors, locks and things that are gone aren't in here and stay as they are ---------- */
  const which = (ic, t) => (ic === 'download' && /^Nothing is/.test(t) ? 'downloads' : ic === 'requests' && !/gone|off for you/.test(t) ? (/^(No requests|Nobody)/.test(t) ? 'requests' : 'mine') : ic === 'library' ? 'library' : ic === 'filter' ? 'filter' : ic === 'search' ? 'search' : ic === 'indexers' && /yet$/.test(t) ? 'indexers' : ic === 'indexers' && /to ask$/.test(t) ? 'ask' : ic === 'bell' ? 'notes' : '');
  /* Sentences that can be better. Everything else keeps the words it has */
  const BETTER = {
    mine: ['No requests yet', 'Ask for a movie or a series, and you can follow it here until it\'s ready.'],
    search: [null, 'movo also tried other spellings. A link or a number from TMDB or IMDb finds a title for certain.'],
    notes: ['No notifications yet', null] };
  let now = null; const draw = M.Surface.prototype.draw;
  M.Surface.prototype.draw = function () { const was = now; now = this; try { return draw.call(this); } finally { now = was; } };
  M.empty = (ic, title, text, act = '', look = '') => {
    const c = now, page = c && c.v.em && which(ic, title); if (!page) return plain(ic, title, text, act, look);
    const b = BETTER[page] || [], small = c.v.em.small || page === 'ask' || !!c.v.sheet, d = small ? 'A' : c.v.em.d, o = { ic, page, act: act && /class="acts"/.test(act) ? act : `<div class="acts">${act}</div>`, title: b[0] || title, text: b[1] || text }; o.words = words(o.title, o.text);
    return `<section class="eo eo-${d} ${small ? 'eo-small' : ''}" data-k="eo-${d}-${page}">${DRAW[d](c, o)}</section>`;
  };
})();
