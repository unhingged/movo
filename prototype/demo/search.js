/* Search: from every page, forgiving, with the best match on top. The phone uses find() and says the same words.
   The first part tells how much what somebody typed is like a name. server/Movo.Catalogue/Near.cs and web/src/slices/catalogue/near.ts do the same. Change all three. */
(function () {
  const M = Movo, { esc, icon, btn, row } = M, T = M.title, many = M.many, STILLS = new URL('stills/', document.currentScript.src).href;

  /* ---------- How much two names are alike ---------- */
  const GOOD = .78, MAYBE = .68, FAIR = .62, SMALL = new Set('the a an and of az egy es le la les der die das el il movie film series sorozat'.split(' ')), PLAIN = { two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13', ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9', mister: 'mr', doctor: 'dr', saint: 'st' }, LETTERS = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', ł: 'l', ı: 'i', '&': ' and ', '+': ' and ' };
  const fold = (text) => String(text || '').toLowerCase().normalize('NFD').replace(/['’‘`]|\p{Mn}/gu, '').replace(/[ßæœøđðłı&+]/g, (c) => LETTERS[c]).replace(/[^\p{L}\p{Nd}]+/gu, ' ').trim();
  const sound = (w) => w.replaceAll('ph', 'f').replaceAll('ck', 'k').replaceAll('y', 'i').replaceAll('w', 'v').replace(/(\D)\1/g, '$1'), digits = (w) => w.replace(/\D/g, ''), slips = (w) => (w.length < 4 ? 0 : w.length < 8 ? 1 : w.length < 13 ? 2 : 3);
  const name = (text) => { const words = fold(text).split(' ').filter(Boolean), some = words.filter((w) => !SMALL.has(w)), main = (some.length ? some : words).map((w) => PLAIN[w] ?? w); return { text, all: words.map((w) => PLAIN[w] ?? w), main, sounds: main.map(sound), joined: main.join('') }; };
  /* How many letters are wrong, missing, too many or swapped. -1 when that is more than this */
  function far(p, q, most) {
    if (Math.abs(p.length - q.length) > most) return -1; let old = [], line = Array.from({ length: q.length + 1 }, (_, j) => j);
    for (let i = 1; i <= p.length; i++) { const next = [i]; for (let j = 1; j <= q.length; j++) { next[j] = Math.min(next[j - 1] + 1, line[j] + 1, line[j - 1] + (p[i - 1] === q[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && p[i - 1] === q[j - 2] && p[i - 2] === q[j - 1]) next[j] = Math.min(next[j], old[j - 2] + 1); } if (Math.min(...next) > most) return -1; [old, line] = [line, next]; }
    return line[q.length] <= most ? line[q.length] : -1;
  }
  function one(p, heardP, q, heardQ) {
    if (p === q) return 1; if (q.startsWith(p)) return .9 + .09 * p.length / q.length; if (p.length < 4 || q.length < 3 || /\d/.test(p + q)) return 0; if (heardP === heardQ) return .93;
    const most = slips(p), other = p[0] === q[0] ? 0 : .06, d = far(heardP, heardQ, most); if (d > 0) return 1 - 1.2 * d / Math.max(p.length, q.length) - other;
    const e = heardP.length > 4 && heardQ.length > heardP.length ? far(heardP, heardQ.slice(0, heardP.length), most) : -1; return e > 0 ? .88 - 1.2 * e / p.length - other : 0;
  }
  /* [how much, whether it only fits because movo looked past a mistake] */
  function like(typed, to) {
    if (!typed.all.length || !to.all.length) return [0, false]; if (typed.all.join(' ') === to.all.join(' ')) return [1, false]; const p = typed.joined, q = to.joined; if (p === q) return [.98, false];
    const used = new Set(); let all = 0, got = 0, covered = 0, last = -1, turned = 0, slip = false;
    typed.main.forEach((w, i) => { let best = 0, at = -1; to.main.forEach((x, j) => { const s = used.has(j) ? 0 : one(w, typed.sounds[i], x, to.sounds[j]); if (s > best) [best, at] = [s, j]; }); if (at < 0 || !to.main[at].startsWith(w)) slip = true;
      const much = /\d/.test(w) ? Math.max(4, w.length) : w.length * (at < 0 && w.length < 4 ? .4 : 1); all += much; got += best * much; if (at < 0) return; used.add(at); covered += to.main[at].length; if (at < last) turned = 1; last = at; });
    const by = got / all * (.72 + .26 * covered / q.length) - .02 * turned; if (p.length < 4 || (to.main.length === 1 && typed.main.length === 1)) return [by, slip];
    const d = digits(p) === digits(q) ? far(p, q, slips(p)) : -1, whole = q.startsWith(p) ? .8 + .15 * p.length / q.length : d > 0 ? .97 - 1.1 * d / Math.max(p.length, q.length) : 0; return whole > by ? [whole, !q.startsWith(p)] : [by, slip];
  }
  /* "dune 2021", "severance s2", a link, a number */
  function read(typed, now = 2026) {
    const text = typed.trim().split(/\s+/).join(' '), whole = name(text), imdb = text.match(/\btt\d{7,9}\b/i), tmdb = text.match(/(?:themoviedb\.org\/|^)(movie|tv|tmdb)[/:] ?(\d{1,8})\b/i) || (/^\d{3,8}$/.test(text) ? [text, '', text] : null);
    if (imdb || tmdb) return { text, words: whole, whole, link: true, imdb: imdb && imdb[0].toLowerCase(), number: tmdb && +tmdb[2], kind: tmdb && { movie: 'movie', tv: 'series' }[tmdb[1].toLowerCase()] };
    let words = text, year, season; const s = words.match(/\bs(\d{1,2})(?: ?e\d{1,3})?$|\bseason (\d{1,2})$|(?<!\d)(\d{1,2})\. ?évad$|(?<!\p{L})évad (\d{1,2})$/iu); if (s && s.index) { words = words.slice(0, s.index).trim(); season = +s.slice(1).find(Boolean); }
    const y = [...words.matchAll(/\(?\b((?:18[7-9]|19\d|20[0-4])\d)\b\)?/g)].filter((m) => +m[1] <= now + 2).at(-1), rest = y && (words.slice(0, y.index) + words.slice(y.index + y[0].length)).replace(/^[ ,]+|[ ,]+$/g, ''); if (y && rest) { words = rest; year = +y[1]; }
    return { text, words: name(words), whole, year, season, link: false };
  }
  function fits(typed, names, when) {
    let best = { like: 0, name: '', slip: false };
    for (const n of names) { let [by, slip] = like(typed.words, n); if (typed.year) { const off = when == null ? 9 : Math.abs(when - typed.year); by *= when == null ? .9 : off === 0 ? 1 : off === 1 ? .97 : .8; const [all, also] = like(typed.whole, n); if (all > by) [by, slip] = [all, also]; } if (by > best.like) best = { like: by, name: n.text, slip }; }
    return best;
  }
  M.near = { GOOD, FAIR, fold, name, like, read, fits };

  /* ---------- What there is to find ---------- */
  /* What titles are called in Hungarian and in their own language */
  const ALSO = { 'knives-out': ['Tőrbe ejtve'], 'past-lives': ['Előző életek'], 'spirited-away': ['Chihiro Szellemországban', '千と千尋の神隠し'], arrival: ['Érkezés'], 'la-la-land': ['Kaliforniai álom'], 'everything-everywhere': ['Minden, mindenhol, mindenkor'], 'grand-budapest': ['A Grand Budapest Hotel'], 'paddington-2': ['Paddington 2.'], parasite: ['Élősködők', '기생충'], her: ['A nő'], 'little-women': ['Kisasszonyok'], 'fury-road': ['Mad Max: A harag útja'], 'blade-runner-2049': ['Szárnyas fejvadász 2049'], 'portrait-lady-fire': ['Portré a lángoló fiatal lányról', 'Portrait de la jeune fille en feu'], 'truman-show': ['Truman Show'], 'before-sunrise': ['Mielőtt felkel a nap'], amelie: ['Amélie csodálatos élete', 'Le Fabuleux Destin d\'Amélie Poulain'], dune: ['Dűne'], 'get-out': ['Tűnj el!'], interstellar: ['Csillagok között'], severance: ['Különválás'], 'slow-horses': ['Utolsó befutók'], 'the-bear': ['A mackó'], shogun: ['A sógun'], 'only-murders': ['Gyilkos a házban'] };
  const POOL = [...M.titles, ...M.soon]; /* films that aren't out yet can be found and asked for too */
  for (const t of POOL) t.also = ALSO[t.id] || [];
  const crew = (t) => `${t.by}, ${t.cast}`.split(', '), PEOPLE = [...new Set(M.titles.flatMap(crew))], with_ = (n) => M.titles.filter((t) => crew(t).includes(n)).sort((a, b) => b.r - a.r), kind = (t) => (t.kind === 'series' ? 'Series' : 'Movie');
  const rank = (t) => M.POPULAR.indexOf(t.id) + 1 || 99, famous = (n) => [...with_(n)].sort((a, b) => rank(a) - rank(b) || M.titles.indexOf(a) - M.titles.indexOf(b)); /* as the movie database orders what somebody is known for */
  const NAMES = new Map(POOL.map((t) => [t.id, [t.t, ...t.also].map(name)])), FACES = PEOPLE.map((n) => [n, name(n)]), LETTER = name;
  const inGenre = (g) => M.titles.filter((t) => t.kind === g || t.g.includes(g)).sort((a, b) => b.r - a.r || a.kind.localeCompare(b.kind) || rank(a) - rank(b)), WIDE = { shogun: '-wide.jpg', 'slow-horses': '-wide.jpg', 'the-bear': '-wide.jpg', 'only-murders': '-wide.jpg', severance: '-wide.jpg', andor: '-wide.jpg', interstellar: '-wide.jpg', dune: '-wide.jpg', 'grand-budapest': '-wide.jpg', bluey: '.wide.webp', arcane: '.wide.webp' }, called = (g) => ({ movie: 'Movies', series: 'Series' })[g] || g,
    /* The picture of a tile to browse: a wide one, or the poster of a title without one */
    tile = (id) => (WIDE[id] ? `<img src="${STILLS}${id}${WIDE[id]}" alt="" loading="lazy" onerror="this.remove()">` : M.poster(id, { quiet: true })), tiles = (g, shown) => { const all = inGenre(g).map((t) => t.id), id = all.find((x) => WIDE[x] && !shown.has(x)) || all.find((x) => !shown.has(x)) || all[0]; shown.add(id); return all.length ? tile(id) : ''; };
  /* What fits comes first. When nothing does, what was meant, and movo says so */
  function find(W, q, o = {}) {
    const typed = read(q || ''), none = { titles: [], people: [], via: [], near: [] }; if (!fold(typed.text)) return null; const only = o.in || '', here = (t) => !!W.have[t.id], may = (t) => (only === 'library' ? here(t) : only === 'people' ? false : !only || t.kind === only);
    if (typed.link) { const t = POOL.find((x) => (typed.number ? x.tmdb === typed.number && (!typed.kind || x.kind === typed.kind) : false)); return { ...none, link: true, titles: t && may(t) ? [t] : [] }; }
    const order = (l) => l.sort((a, b) => b.like + (here(b.t || {}) ? .03 : 0) - a.like - (here(a.t || {}) ? .03 : 0)), all = order(POOL.filter(may).map((t) => ({ t, ...fits(typed, NAMES.get(t.id), t.y) }))), faces = only && only !== 'people' ? [] : order(FACES.map(([n, x]) => ({ n, ...fits({ ...typed, year: 0, words: typed.whole }, [x]) })));
    const right = (x) => !x.slip && x.like >= FAIR, least = [...all, ...faces].some((x) => x.like >= GOOD) ? GOOD : MAYBE, meant = (x) => x.like >= least, plain = [...all, ...faces].some(right); let titles = all.filter(right), people = faces.filter(right), instead = '', did = '';
    if (!plain && !o.exact) { titles = all.filter(meant); people = faces.filter(meant); const [t, f] = [titles[0], people[0]]; if (t || f) { instead = f && (!t || f.like > t.like) ? f.n : t.name; if (f && t) { if (f.like > t.like) titles = titles.filter((x) => x.like > f.like - .05); else people = people.filter((x) => x.like > t.like - .05); } } }
    else if (!o.exact) { const top = [...titles, ...people].reduce((n, x) => Math.max(n, x.like), 0), other = [...all, ...faces].find((x) => x.slip && x.like > top + .08 && x.like >= GOOD); if (other) did = other.name; }
    const exact = people[0] && people[0].like >= .98 && !titles.length ? people[0].n : '', via = exact ? with_(exact).map((t) => ({ t })) : only ? [] : people.slice(0, 5).flatMap(({ n }) => famous(n).slice(0, 3).map((t) => ({ t, by: n }))).map((x, _, l) => ({ t: x.t, by: l.filter((y) => y.t === x.t).map((y) => y.by) })).filter((x, i, l) => !titles.some((y) => y.t === x.t) && l.findIndex((y) => y.t === x.t) === i);
    const first = titles[0]; return { titles: titles.map((x) => x.t), people: people.map((x) => x.n), via, exact, instead, did, called: first && first.name !== first.t.t && !instead ? first.name : '', season: first && first.t.kind === 'series' ? typed.season : 0, near: titles.length || people.length ? [] : all.filter((x) => x.like >= .5).slice(0, 6).map((x) => x.t) };
  }
  const recent = (c) => ((c.W.recent = c.W.recent || {})[c.me ? c.me.id : ''] ||= []), keep = (c, q) => { q = (q || '').trim(); if (!q) return; const l = recent(c), old = l.findIndex((x) => fold(x) === fold(q)); if (old >= 0) l.splice(old, 1); l.unshift(q); l.length = Math.min(l.length, 6); M.wire(c.W, 'TMDB', `GET /3/search/multi?query=${encodeURIComponent(q)}`, 200, `Looks up "${q}" in the movie database`); };
  M.search = { find, unseen: (c) => unseen(c), recent, keep, TASTE: ['movie', 'series', 'Comedy', 'Drama', 'Sci-fi', 'Mystery', 'Family', 'Animation', 'Romance', 'Action'], inGenre, called, tiles, tried: (q) => `movo asked the movie database for titles and people${q ? ', also with other spellings' : ''}.` };

  /* ---------- The page ---------- */
  const IN = [['', 'All'], ['movie', 'Movies'], ['series', 'Series'], ['people', 'People'], ['library', 'In the library']], cap = '<kbd class="keycap" aria-hidden="true">/</kbd>';
  M.parts.entry = () => `<button class="me-find" data-do="member.search" aria-label="Search movies, series and people">${icon('search')}<span>Movies, series, people</span>${cap}</button>`;
  M.parts.look = (c) => `<span class="me-find">${icon('search')}<input data-model="lq" value="${esc(c.f.lq || '')}" placeholder="Find in the library" aria-label="Find in the library" autocomplete="off" spellcheck="false">${c.f.lq ? `<button data-do="member.found" aria-label="Clear the search">${icon('close')}</button>` : ''}</span>`;
  M.act('member.found', (c) => { c.f.lq = ''; const i = c.el.querySelector('.me-find input'); if (i) i.focus(); }); M.act('member.everywhere', (c) => { const q = c.f.lq; c.f.lq = ''; c.was = null; c.f.qx = ''; c.f.qin = ''; c.root('search', { q }); focus(c); });
  /* Before typing there is one search on this page, and Back brings each of them back */
  const sync = (c) => { const p = c.v.p; if (c.seen !== p) { c.seen = p; if ('q' in p) { c.f.q = p.q; c.f.qin = p.in || ''; } } }, words = (c) => (c.f.q || '').trim();
  const field = (c) => { sync(c); return `<span class="se-field">${icon('search')}<input data-model="q" data-enter="member.enter" value="${esc(c.f.q || '')}" placeholder="Movies, series, people" aria-label="Search movies, series and people" autocomplete="off" spellcheck="false" enterkeyhint="search">${c.f.q ? `<button data-do="member.clear" aria-label="Clear the search">${icon('close')}</button>` : cap}</span>`; };
  const stands = (c, t) => { const w = M.where(c.W, t.id); return w.k === 'none' ? (M.comes(c.W, t.id) ? `<small>${M.cinema(c.W, t.id)}</small>` : '') : `<small class="me-st ${w.tone}">${icon(w.icon)}<span>${esc(w.text)}</span></small>`; };
  const card = (c, t, sub) => `<button class="card se-hit" data-k="c-${t.id}" data-do="member.pick:${t.id}">${M.poster(t.id, { quiet: true })}<b>${esc(t.t)}</b><small>${sub || `${kind(t)}, ${t.y}`}</small>${stands(c, t)}</button>`;
  const grid = (c, head, l, sub, k) => (l.length ? `<section class="me-sec" data-k="se-${k || 'more'}">${head ? `<header><h2>${head}</h2></header>` : ''}<div class="shelf">${l.map((t) => card(c, t, sub && sub(t))).join('')}</div></section>` : '');
  const known = (n) => `Known for ${esc(M.list(famous(n).slice(0, 2).map((t) => t.t)))}`, face = (n) => row({ img: M.face({ id: n, name: n }), title: esc(n), sub: known(n), do: `member.name:${esc(n)}`, k: `p-${n}`, c: 'se-hit' });
  const best = (c, t, r) => { const w = M.where(c.W, t.id); return `<article class="se-best" data-k="b-${t.id}">${M.parts.stand(t.id)}<div><h2><button class="se-hit" data-do="member.pick:${t.id}">${esc(t.t)}</button></h2><p class="me-facts"><span>${kind(t)}</span><span>${t.y}</span><span>${t.g.join(', ')}</span>${t.r ? `<span class="me-rate">${icon('star')}<span>${t.r.toFixed(1)}<i class="me-sr"> out of 10</i></span></span>` : ''}${w.k === 'none' ? (M.comes(c.W, t.id) ? `<span>${M.cinema(c.W, t.id)}</span>` : '') : `<span class="me-st ${w.tone}">${icon(w.icon)}<span>${esc(w.text)}</span></span>`}</p>${r.called ? `<p class="se-also">Also called ${esc(r.called)}</p>` : ''}<p class="me-sum">${esc(t.s)}</p>${M.parts.acts(c, t.id, { more: true })}</div></article>`; };
  const person = (n, whole) => `<article class="se-best se-who" data-k="b-${esc(n)}">${M.face({ id: n, name: n })}<div><h2>${whole ? esc(n) : `<button class="se-hit" data-do="member.name:${esc(n)}">${esc(n)}</button>`}</h2><p class="se-also">${whole ? many(with_(n).length, 'title') : known(n)}</p></div></article>`;
  const bar = (c, all, said) => { const on = c.f.qin || ''; return `<div class="me-lib se-bar"><div class="seg" role="group" aria-label="Where to look">${IN.map(([k, t]) => { const n = all[k]; return `<button data-do="set:qin:${k}" aria-pressed="${k === on}" ${n === 0 ? 'class="none"' : ''}>${t}${n && k ? ` <i>${n}</i>` : ''}</button>`; }).join('')}</div><p class="soft" role="status">${said}</p></div>`; };
  function found(c, q) {
    const W = c.W, on = c.f.qin || '', exact = c.f.qx === q, all = find(W, q, { exact }), r = on ? find(W, q, { exact, in: on }) : all; if (!r) return start(c);
    if (c.v.p.person === q) return `<div class="se-top">${person(q, true)}</div>${grid(c, `With ${esc(q)}`, with_(q), null, 'via')}`;
    const n = { movie: all.titles.filter((t) => t.kind === 'movie').length, series: all.titles.filter((t) => t.kind === 'series').length, people: all.people.length, library: find(W, q, { exact, in: 'library' }).titles.length }, some = [r.titles.length && many(r.titles.length, 'title'), r.people.length && !r.exact && (r.people.length === 1 ? '1 person' : `${r.people.length} people`)].filter(Boolean);
    const said = r.instead ? `Showing results for <b>${esc(r.instead)}</b>. <button class="se-link" data-do="member.exact">Search for "${esc(q)}" instead</button>` : r.did ? `${M.list(some)}. Did you mean <button class="se-link" data-do="member.say:${esc(r.did)}">${esc(r.did)}</button>?` : M.list(some);
    if (!r.titles.length && !r.people.length) return `${bar(c, n, '<span class="me-sr">Nothing matches</span>')}<div class="se-none">${M.empty('search', `Nothing matches "${esc(q)}"`, r.link ? 'The movie database has no title with this link or number.' : on === 'library' ? 'It isn\'t in the library. Look everywhere, and you can ask for it.' : `${M.search.tried(!exact)} A link or a number from TMDB or IMDb finds a title for certain.`, `<div class="acts">${on ? btn('Look everywhere', 'set:qin:', { c: 'main' }) : ''}${exact && !on ? btn('Try other spellings', 'member.loose', { c: 'main' }) : ''}${btn('Clear the search', 'member.clear')}</div>`, 'strip')}</div>${grid(c, 'The nearest titles', r.near, null, 'near')}`;
    const [t, ...rest] = r.titles, who = r.exact ? [] : t ? r.people : r.people.slice(1);
    if (on === 'people') return `${bar(c, n, said)}<div class="rows se-all">${r.people.map((x) => face(x)).join('')}</div>`;
    return `${bar(c, n, said)}<div class="se-top ${who.length ? 'has' : ''}">${t ? best(c, t, r) : person(r.people[0], r.exact)}${who.length ? `<section class="me-sec se-people" data-k="se-people"><header><h2>${t ? 'People' : 'Others'}</h2>${who.length > 4 ? btn('Show all', 'set:qin:people', { c: 'plain' }) : ''}</header><div class="rows">${who.slice(0, 4).map((x) => face(x)).join('')}</div></section>` : ''}</div>${grid(c, r.instead || !rest.length ? '' : 'More titles', rest)}${grid(c, r.exact ? `With ${esc(r.exact)}` : 'With them in it', r.via.map((x) => x.t), r.exact ? null : (x) => `With ${esc(M.list(r.via.find((y) => y.t === x).by))}`, 'via')}`;
  }
  /* Before typing: what was looked for before, somewhere to browse, and what others watch */
  /* What is here and this person has watched nothing of, the newest first */
  const UNSEEN = 'Here, and you haven\'t seen them', unseen = (c) => (c.me && M.play ? Object.keys(c.W.have).filter((id) => !(c.W.gone && c.W.gone[id]) && M.play.fresh(M.play.look(c, id))).sort((a, b) => c.W.have[b].added - c.W.have[a].added).slice(0, 20) : []);
  function start(c) {
    const l = recent(c), shown = new Set(); /* no picture twice */
    return `${M.parts.shelf(c, 'unseen', UNSEEN, unseen(c)).replaceAll('class="card"', 'class="card se-hit"')}${l.length ? `<section class="me-sec" data-k="se-recent"><header><h2>Recent searches</h2>${btn('Clear', 'member.forget', { c: 'plain', label: 'Clear recent searches' })}</header><ul class="se-recent">${l.map((q, i) => `<li data-k="r-${esc(q)}"><button class="se-hit" data-do="member.again:${i}">${esc(q)}</button><button data-do="member.drop:${i}" aria-label="Remove ${esc(q)}">${icon('close')}</button></li>`).join('')}</ul></section>` : ''}
      <section class="me-sec" data-k="se-browse"><header><h2>Browse</h2></header><div class="se-genres">${M.search.TASTE.map((g) => { const all = M.titles.filter((t) => t.kind === g || t.g.includes(g)).map((t) => t.id), id = all.find((x) => WIDE[x] && !shown.has(x)) || all.find((x) => !shown.has(x)) || all[0]; shown.add(id); return all.length ? `<button class="se-hit" data-k="${g}" data-do="member.genre:${g}">${tile(id)}<b>${called(g)}</b></button>` : ''; }).join('')}</div></section>${M.parts.shelf(c, 'sepop', 'Popular now', M.POPULAR).replaceAll('class="card"', 'class="card se-hit"')}`;
  }
  const YEARS = Array.from({ length: 108 }, (_, i) => String(2027 - i));
  function genre(c, g) {
    const set = g === 'movie' || g === 'series', k = set ? g : c.f.gk || '', y = c.f.gy || '', s = +(c.f.gr || 0), l = inGenre(g).filter((t) => (!k || t.kind === k) && (!y || String(t.y) === y) && t.r >= s);
    return `<section class="me-sec se-genre"><header><h2>${called(g)}</h2><span class="soft" role="status">${many(l.length, 'title')}, best rated first</span><div class="me-narrow" role="group" aria-label="Filters">${set ? '' : M.seg('Kind', [['', 'All'], ['movie', 'Movies'], ['series', 'Series']], k, 'set:gk')}${M.parts.pick(c, 'gy', 'Year', [['', 'Any year'], ...YEARS.map((x) => [x, x])])}${M.parts.pick(c, 'gr', 'Rating', [['', 'Any rating'], ['6', '6 or better'], ['7', '7 or better'], ['8', '8 or better']])}</div></header>
      ${l.length ? `<div class="shelf">${l.map((t) => card(c, t)).join('')}</div>` : M.empty('filter', 'Nothing fits these filters', 'Try another year or rating.', btn('Show everything', 'member.wide'), 'strip')}</section>`;
  }
  const top = (c) => { sync(c); const q = words(c), r = q && find(c.W, q, { exact: c.f.qx === q, in: c.f.qin }); return r && r.titles[0] ? [r.titles[0].id, .95] : null; };
  M.view('web', 'search', { title: 'Search', nav: true, icon: 'search', order: 15, wide: true, enter: 'member.search', cap, light: top, tools: field, render: (c) => `<div class="se">${words(c) ? found(c, words(c)) : c.v.p.genre ? genre(c, c.v.p.genre) : start(c)}</div>` });

  /* ---------- What can be done ---------- */
  const input = (c) => c.el.querySelector('.se-field input'), focus = (c, all) => setTimeout(() => { const i = input(c); if (i) { i.focus({ preventScroll: true }); i.setSelectionRange(all ? 0 : i.value.length, i.value.length); } }, 0), hit = (c) => setTimeout(() => { const h = c.el.querySelector('.se .se-hit'); if (h) h.focus(); }, 0);
  const put = (c, q) => { c.f.q = q; c.f.qx = ''; }, push = (c, p) => { c.v.stack.push({ at: 'search', p: { ...c.v.p, q: c.f.q || '', in: c.f.qin }, top: c.top(), side: c.sides() }); c.v.p = p; c.scrollTo = 0; };
  M.act('member.search', (c, el) => { if (c.v.at === 'search' && el) c.root('search', { q: '' }); if (c.v.at !== 'search') { c.was = { at: c.v.at, p: c.v.p, stack: c.v.stack, top: c.top() }; c.root('search', { q: '' }); } focus(c, true); });
  M.act('member.enter', (c) => { if (!words(c)) return; keep(c, words(c)); hit(c); });
  M.act('member.clear', (c) => { put(c, ''); c.f.qin = ''; focus(c); });
  M.act('member.leave', (c) => { if (c.v.stack.length) c.back(); else if (c.was) { const w = c.was; c.was = null; c.v.stack = w.stack; c.v.at = w.at; c.v.p = w.p; c.scrollTo = w.top; } else c.root('discover'); });
  M.act('member.exact', (c) => { c.f.qx = words(c); focus(c); }); M.act('member.loose', (c) => { c.f.qx = ''; focus(c); }); M.act('member.say', (c, ...a) => { put(c, a.slice(0, -1).join(':')); focus(c); });
  M.act('member.pick', (c, id) => { const q = words(c), r = q && find(c.W, q); keep(c, q); if (r && r.season && r.titles[0].id === id && r.season <= T(id).eps.length) c.f.ti = { id, s: r.season, all: false }; c.go('title', { id }); });
  M.act('member.name', (c, n) => { keep(c, words(c)); push(c, { q: n, person: n }); }); M.act('member.genre', (c, g) => { c.f.gk = ''; c.f.gy = ''; c.f.gr = ''; push(c, { q: '', genre: g }); }); M.act('member.wide', (c) => { c.f.gk = ''; c.f.gy = ''; c.f.gr = ''; });
  M.act('member.again', (c, i) => { put(c, recent(c)[i]); focus(c); });
  M.act('member.drop', (c, i) => { const l = recent(c), [q] = l.splice(+i, 1); setTimeout(() => { const next = c.el.querySelectorAll('.se-recent li button:last-child'); (next[Math.min(+i, next.length - 1)] || input(c)).focus(); }, 0); c.toast(`"${q}" was removed`, () => l.splice(+i, 0, q)); });
  M.act('member.forget', (c) => { const l = recent(c), was = [...l]; l.length = 0; focus(c); c.toast('Recent searches cleared', () => l.push(...was)); });

  /* ---------- Keys ---------- */
  /* The nearest one in this direction. What isn't straight ahead counts double */
  function step(all, at, key) {
    const r = at.getBoundingClientRect(), down = key === 'ArrowDown', up = key === 'ArrowUp', gap = (a, b, x, y) => Math.max(0, a - y, x - b); let best = null, least = Infinity;
    for (const e of all) { if (e === at) continue; const b = e.getBoundingClientRect(), ahead = down ? b.top - r.bottom : up ? r.top - b.bottom : key === 'ArrowRight' ? b.left - r.right : r.left - b.right; if (ahead < -4) continue; const side = down || up ? gap(b.left, b.right, r.left, r.right) : gap(b.top, b.bottom, r.top, r.bottom); if (!(down || up) && side > 0) continue; const much = ahead + 2 * side + .01 * Math.abs(down || up ? b.left - r.left : b.top - r.top); if (much < least) [best, least] = [e, much]; }
    return best;
  }
  M.step = step; const TYPES = 'input, textarea, select, [contenteditable]';
  document.addEventListener('keydown', (e) => {
    const all = window.screens || [], c = all.find((x) => x.el.contains(document.activeElement)) || all.find((x) => x.kind === 'web'), at = e.target; if (!c || c.kind !== 'web' || e.defaultPrevented) return; const view = c.view(), page = c.v.at === 'search', act = (n) => { e.preventDefault(); c.run(n, null); };
    if (c.v.sheet || c.v.ask || !view || view.bare || !c.me) return;
    if ((e.key === '/' && !at.matches(TYPES) && !e.metaKey && !e.ctrlKey) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey)) { act('member.search'); return; }
    if (e.key === 'Escape' && at.dataset.model === 'lq' && c.f.lq) { act('member.found'); return; } if (!page || !c.el.contains(at)) return; const i = input(c), typing = at === i, on = at.closest('.se-hit');
    if (e.key === 'Escape') { act((c.f.q || '') ? 'member.clear' : 'member.leave'); return; }
    if (typing && e.key === 'ArrowDown') { const h = c.el.querySelector('.se .se-hit'); if (h) { e.preventDefault(); h.focus(); } return; }
    if (on && e.key.startsWith('Arrow')) { e.preventDefault(); const box = on.closest('.se-best') || on, next = step([...c.el.querySelectorAll('.se .se-hit')].map((x) => x.closest('.se-best') || x), box, e.key); if (next) (next.matches('.se-hit') ? next : next.querySelector('.se-hit')).focus(); else if (e.key === 'ArrowUp') i.focus(); return; }
    if (!typing && e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey && !at.matches(TYPES)) i.focus();
  }, true); /* before a sheet hears Escape and closes */

  /* ---------- Use cases ---------- */
  const web = (as, at, p) => [{ kind: 'web', as, at, p }], GROUP = 'Find something';
  M.case({ id: 'se-typo', group: GROUP, title: 'Find it with a typing mistake', say: 'Type "interstelar". movo says what it looked for instead, and finds the exact words too. Then try "különvalas s2" or "dune 2021".', world: 'home', screens: web('nora', 'search') });
  M.case({ id: 'se-get', group: GROUP, title: 'Ask for it right in the search', say: 'Áron types "dune". The best match is large and can be asked for at once.', world: 'home', screens: web('aron', 'discover') });
  M.case({ id: 'se-people', group: GROUP, title: 'Find a movie by who is in it', say: 'Type "ryan", open Ryan Gosling, and go back.', world: 'home', screens: web('nora', 'search') });
  M.case({ id: 'se-narrow', group: GROUP, title: 'Narrow a search down', say: 'Type "be", then look only at series, at people, and at what is in the library.', world: 'home', screens: web('nora', 'search') });
  M.case({ id: 'se-browse', group: GROUP, title: 'Browse without typing', say: 'Search twice, remove one of the recent searches and bring it back, then open a genre and narrow it by year.', world: 'home', screens: web('nora', 'search') });
  M.case({ id: 'se-none', group: GROUP, title: 'Nothing matches', say: 'Type nonsense, and a link that leads nowhere. movo says what it tried, and what comes nearest.', world: 'home', screens: web('nora', 'search') });
  M.case({ id: 'se-keys', group: GROUP, title: 'Search with the keyboard only', say: 'Press / on any page. The arrows go through the results, Enter opens one, Escape clears and then leaves.', world: 'home', screens: web('nora', 'requests') });
  M.case({ id: 'se-library', group: GROUP, title: 'Find something in the library', say: 'Type "amelie", "spirted" or a title that isn\'t here.', world: 'home', screens: web('nora', 'library') });
})();
