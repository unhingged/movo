/* A movie or a series. The page answers, in this order: can I watch it now, how do I get it, which episodes are here, and
   for whoever runs movo, what to do about the files. One drawing for the web and the phone. It replaces the `title` views of
   member.js and phone.js. Episodes come from episodes.js, their pictures from stills/. */
(function () {
  const M = Movo, { esc, icon, btn, group, row, note, many } = M, D = M.do, T = M.title, DAY = 86400000, HERE = new URL('.', document.currentScript.src).href, EPS = window.MovoEpisodes || {};
  const ph = (c) => c.kind === 'phone', viewer = (c) => !c.me || c.me.role === 'viewer', boss = (W) => esc(M.list(W.people.filter((p) => p.role === 'owner').map((p) => p.name)) || 'the person who runs movo'), q4 = (q) => (q === '2160p' ? '4K' : q), cap = (s) => s[0].toUpperCase() + s.slice(1);
  const live = (W, id) => W.requests.find((r) => r.title === id && !['ready', 'declined'].includes(r.state)), plays = (W) => W.player && W.player.state === 'ok', far = (c) => ph(c) && M.phone.away(c);

  /* ---------- Days ---------- */
  const iso = (W) => new Date(W.now).toISOString().slice(0, 10), ms = (d) => Date.parse(`${d}T00:00:00Z`), fmt = (d, o) => new Date(ms(d)).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
  const day = (W, d) => { const n = Math.round((ms(d) - ms(iso(W))) / DAY); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n < 7 ? `on ${fmt(d, { weekday: 'long' })}` : `on ${date(W, d)}`; };
  const date = (W, d) => fmt(d, { day: 'numeric', month: 'long', ...(d.slice(0, 4) === iso(W).slice(0, 4) ? {} : { year: 'numeric' }) });

  /* ---------- Episodes. st: here, way (asked for), soon (not out yet), gap (the season is here, this one isn't), none ---------- */
  M.eps = (W, id, s) => {
    const h = W.have[id], r = live(W, id), today = iso(W), has = h && h.seasons && h.seasons.includes(s), gaps = (h && h.gaps && h.gaps[s]) || [], asked = r && (!r.seasons || r.seasons.includes(s));
    return ((EPS[id] || { seasons: [] }).seasons[s - 1] || []).map(([name, d, min, pic], i) => { const n = i + 1, out = d <= today, on = asked && (!(r.eps || {})[s] || r.eps[s].includes(n)); return { s, n, name, date: d, min, pic, st: has && out && !gaps.includes(n) ? 'here' : !out ? 'soon' : on ? 'way' : has ? 'gap' : 'none' }; });
  };
  const count = (W, id, s) => M.eps(W, id, s).reduce((o, e) => ({ ...o, [e.st]: o[e.st] + 1, all: o.all + 1 }), { here: 0, way: 0, soon: 0, gap: 0, none: 0, all: 0 });
  const each = (id) => T(id).eps.map((_, i) => i + 1), next = (W, id) => each(id).flatMap((s) => M.eps(W, id, s)).find((e) => e.st === 'soon'), holes = (W, id) => each(id).flatMap((s) => M.eps(W, id, s)).filter((e) => e.st === 'gap'), absent = (W, id) => each(id).filter((s) => { const k = count(W, id, s); return !k.here && k.none; });
  const runs = (a) => (a.length > 2 && a.every((n, i) => !i || n === a[i - 1] + 1) ? `${a[0]} to ${a.at(-1)}` : M.list(a.map(String))), named = (a) => `season${a.length > 1 ? 's' : ''} ${runs(a)}`;
  /* New episodes: movo gets them by itself, and tells whoever wants to hear about them */
  const follow = (W, id) => { W.follow = W.follow || {}; return W.follow[id] || { get: !!W.have[id] && !absent(W, id).length, tell: [] }; };
  /* A download brings whole seasons or single episodes. What it didn't bring stays a hole */
  (M.landed = M.landed || []).push((W, r, old) => {
    const h = W.have[r.title]; h.sound = M.sound(r.rel); h.subs = M.subs(r.rel); if (r.swap && old) h.size = T(r.title).kind === 'series' ? old.size : r.rel.size; if (T(r.title).kind !== 'series') return;
    const gaps = { ...((old || {}).gaps || {}) }; (r.seasons || each(r.title)).forEach((s) => { const all = T(r.title).eps[s - 1], n = Array.from({ length: all }, (_, i) => i + 1), had = old && old.seasons.includes(s) ? n.filter((x) => !(gaps[s] || []).includes(x)) : [], got = (r.eps || {})[s] || n, left = n.filter((x) => !had.includes(x) && !got.includes(x)); if (left.length) gaps[s] = left; else delete gaps[s]; }); h.gaps = gaps;
  });

  /* ---------- What the copy is, or would be ---------- */
  const OWN = { parasite: 'Korean', 'past-lives': 'Korean', 'spirited-away': 'Japanese', shogun: 'Japanese', amelie: 'French', 'portrait-lady-fire': 'French' }, first = (id) => OWN[id] || 'English';
  const heard = (id, l) => [...new Set(l.map((x) => (x === 'English' ? first(id) : x)))], voice = (W, id) => heard(id, W.have[id].sound || ['English', ...(id.length % 2 ? ['Hungarian'] : [])]), read = (W, id) => W.have[id].subs || ['English', 'Hungarian'];
  const wanted = (id, o = {}) => ({ id: 'none', title: id, by: [], state: 'asked', seasons: null, skip: [], ...o }), label = (x) => [q4(x.q), /HDR/.test(x.codec) ? 'HDR' : '', { 'WEB-DL': 'from a streaming service', BluRay: 'from disc', Remux: 'untouched disc copy' }[x.src]].filter(Boolean).join(', ');
  const spec = (k, v, s) => `<div class="ti-spec" data-k="sp-${k}"><dt>${k}</dt><dd>${v}<small>${s}</small></dd></div>`;
  const specs = (c, id) => { const W = c.W, t = T(id), h = W.have[id], r = live(W, id), f = h ? null : r && r.rel ? { rel: r.rel, size: r.rel.size } : viewer(c) ? {} : M.forecast(W, r || wanted(id)); if (!h && !f.rel) return ''; const q = h ? h.q : f.rel.q, hdr = !h && /HDR/.test(f.rel.codec), size = h ? h.size : f.size, sound = h ? voice(W, id) : heard(id, M.sound(f.rel)), lack = W.quality.langs.find((x) => x !== 'English' && !sound.includes(x));
    return `<section class="group" data-k="specs"><h2>${h ? 'Your copy' : r ? 'What is coming' : 'What you\'d get'}</h2><dl class="ti-specs">${spec('Picture', `${q4(q)}${hdr ? ', HDR' : ''}`, q === '2160p' ? 'Sharp on a big TV' : q === '1080p' ? 'Sharp on most TVs' : 'Fine on a phone or tablet')}${spec('Sound', esc(M.list(sound)), sound.length > 1 ? 'You choose in Jellyfin' : lack ? `No ${lack} sound` : 'The original')}${spec('Subtitles', esc(M.list(h ? read(W, id) : M.subs(f.rel))), 'On or off in Jellyfin')}${spec('Size', M.gb(size), t.min ? `${Math.floor(t.min / 60)} h ${t.min % 60} min` : many(t.eps.reduce((a, b) => a + b, 0), 'episode'))}</dl></section>`; };

  /* ---------- The answer: one sentence, and one more if it helps ---------- */
  function answer(c, id) {
    const W = c.W, t = T(id), h = W.have[id], r = live(W, id), s = r && M.say(r), others = r ? r.by.filter((x) => !c.me || x !== c.me.id).map((x) => esc(M.who(W, x).name)) : [], mine = r && c.me && r.by.includes(c.me.id);
    const by = !r || !r.by.length ? '' : mine ? (others.length ? `You and ${M.list(others)} asked for it.` : 'You asked for it.') : `${M.list(others)} asked for it.`;
    if (h && t.kind === 'series') {
      const gone = holes(W, id), no = absent(W, id), nx = next(W, id), here = each(id).filter((x) => count(W, id, x).here), all = here.reduce((n, x) => n + count(W, id, x).here, 0), way = r ? `${cap(named(r.seasons || each(id)))}: ${s.text.toLowerCase()}.` : '', soon = nx ? `Episode ${nx.n} of season ${nx.s} comes ${day(W, nx.date)}.` : '';
      if (gone.length) return { tone: 'need', icon: 'warn', head: `${many(gone.length, 'episode')} ${gone.length === 1 ? 'is' : 'are'} missing`, sub: way || `${gone.every((e) => e.s === gone[0].s) ? `Episode${gone.length > 1 ? 's' : ''} ${runs(gone.map((e) => e.n))} of season ${gone[0].s}` : `In ${named([...new Set(gone.map((e) => e.s))])}`}. The rest is here.` };
      const part = r ? Object.entries(r.eps || {}).filter(([x]) => (h.gaps || {})[x]) : [], k = part.reduce((n, [, l]) => n + l.length, 0);
      if (k) return { tone: s.tone, icon: s.icon, head: `${many(k, 'missing episode')} ${r.state === 'asked' ? 'asked for' : 'on the way'}`, sub: `${part.map(([x, l]) => `Episode${l.length > 1 ? 's' : ''} ${runs(l)} of season ${x}`).join(', ')}: ${s.text.toLowerCase()}. The rest is here.` };
      if (no.length || r) return { tone: 'ready', icon: 'checkcircle', head: `${cap(named(here))} ${here.length > 1 ? 'are' : 'is'} here`, sub: way || `${cap(named(no))} ${no.length > 1 ? 'aren\'t' : 'isn\'t'}. ${soon}` };
      return { tone: 'ready', icon: 'checkcircle', head: nx ? 'Every episode so far is here' : `All ${all} episodes are here`, sub: soon };
    }
    if (h) return { tone: 'ready', icon: 'checkcircle', head: 'Ready to watch', sub: r ? `A better copy is on its way. ${esc(s.text)}.` : `In ${q4(h.q)}, with ${esc(M.list(voice(W, id)))} sound.` };
    if (r) return { tone: s.tone, icon: s.icon, head: esc(s.text), sub: `${by}${r.state === 'asked' ? ` ${c.admin ? 'You decide.' : `${boss(W)} decides.`}` : r.state === 'downloading' && !r.stuck ? ` Ready in ${M.mins(M.minsLeft(r))}.` : ''}`, r };
    if (viewer(c)) return { tone: 'off', icon: 'library', head: 'Not in the library', sub: `You can look around and watch. ${boss(W)} can let you ask for titles.` };
    const f = M.forecast(W, wanted(id)), yes = c.admin || c.me.auto ? '' : `, once ${boss(W)} says yes`; return { tone: 'off', icon: 'library', head: 'Not in the library yet', sub: f.rel ? `${t.kind === 'series' ? `All ${many(t.eps.length, 'season')} would take ${M.gb(f.size)}` : `movo found it in ${q4(f.rel.q)}, ${M.gb(f.size)}`}. Ready in ${M.mins(f.mins)}${yes}.` : 'No good copy is out there right now. Ask, and movo keeps looking.' };
  }

  /* ---------- What can be done. The first one is the main button ---------- */
  function acts(c, id) {
    const W = c.W, t = T(id), h = W.have[id], r = live(W, id), mine = r && c.me && r.by.includes(c.me.id), l = [], series = t.kind === 'series', off = far(c), no = series && h ? absent(W, id) : [], gone = series && h ? holes(W, id) : [], get = c.admin ? 'Get' : 'Ask for', again = W.requests.some((x) => x.title === id && x.state === 'declined' && c.me && x.by.includes(c.me.id));
    if (h) l.push(['Watch in Jellyfin', `${ph(c) ? 'phone' : 'member'}.watch:${id}`, { icon: 'play', off: !plays(W) }]);
    if (!viewer(c)) {
      if (r && c.admin && r.state === 'asked') l.push(['Approve', `rq.approve:${r.id}`, { icon: 'check', off }]);
      if (r && (c.admin || mine)) l.push([c.admin ? 'Open the request' : 'See how it\'s going', `ti.request:${r.id}`, {}]);
      if (r && !mine && !c.admin) l.push(['Ask for it too', `open:ask:id:${id}`, { icon: 'plus', off }]);
      if (!r && !h) l.push([c.admin ? 'Get it' : again ? 'Ask again' : 'Ask for it', `open:ask:id:${id}`, { icon: c.admin ? 'download' : 'plus', off }]);
      if (!r && gone.length) l.push([`${c.admin ? 'Look for' : 'Ask for'} ${gone.length === 1 ? 'it' : gone.length === 2 ? 'both' : `all ${gone.length}`}`, `ti.gaps:${id}`, { icon: 'search', off }]);
      else if (!r && no.length) l.push([no.length < 3 ? `${get} ${named(no)}` : `${get} more seasons`, `ti.ask:${id}:${no.length === 1 ? no[0] : ''}`, { icon: 'plus', off }]);
      if (mine && !c.admin && !ph(c) && ['asked', 'approved', 'searching', 'nothing'].includes(r.state)) l.push(['Withdraw', `member.withdraw:${r.id}`, {}]);
    }
    const why = off && !viewer(c) ? 'Asking has to wait until this phone reaches movo.' : h && !plays(W) ? (W.player ? 'Jellyfin doesn\'t answer right now, so this can\'t be played yet.' : 'No player is connected yet. The file is safe in the library.') : '';
    return `${l.length ? `<div class="${ph(c) ? 'ph-stack' : 'acts'}">${l.map(([text, act, o], i) => btn(text, act, { ...o, c: `${i ? '' : 'main '}${ph(c) ? 'big wide' : ''}` })).join('')}</div>` : ''}${why ? `<p class="${ph(c) ? 'ph-under' : 'me-why'}">${why}</p>` : ''}`;
  }
  M.act('ti.request', (c, id) => { if (ph(c)) c.run(`phone.request:${id}`); else c.go('request', { id }); });
  M.act('ti.ask', (c, id, s) => { if (s) c.f.se = { id, on: [+s] }; c.open('ask', { id }); });
  /* Only the missing episodes, or one of them */
  M.act('ti.gaps', (c, id, s, n) => { const W = c.W, l = typeof s === 'string' ? [{ s: +s, n: +n }] : holes(W, id), eps = {}; l.forEach((e) => { eps[e.s] = [...(eps[e.s] || []), e.n]; }); const r = D.ask(W, c.me.id, id, { seasons: Object.keys(eps).map(Number) }); if (!r) { c.toast(`No asks left this ${c.me.limit.per}`); return; } r.eps = { ...(r.eps || {}), ...eps }; c.toast(r.state === 'asked' ? `${M.list(W.people.filter((p) => p.role === 'owner').map((p) => p.name))} gets a message` : `movo looks for ${l.length === 1 ? `episode ${l[0].n}` : `${l.length} episodes`}`); });
  M.act('ti.person', (c, name) => { c.f.q = name; c.go('search'); });

  /* ---------- Seasons and episodes ---------- */
  /* Opens where something is going on: a hole, a download, or the season that is running now */
  const start = (W, id) => (W.have[id] && each(id).flatMap((s) => M.eps(W, id, s)).find((e) => ['gap', 'way', 'soon'].includes(e.st)) || { s: 1 }).s, chosen = (c, id) => (c.f.ti && c.f.ti.id === id ? c.f.ti.s : start(c.W, id));
  M.act('ti.season', (c, id, s) => { c.f.ti = { id, s: +s, all: false }; }); M.act('ti.all', (c, id) => { c.f.ti = { id, s: chosen(c, id), all: !(c.f.ti && c.f.ti.all) }; });
  M.act('ti.watch', (c, id, s, n) => { const e = M.eps(c.W, id, +s)[n - 1]; if (ph(c)) { c.go('watch', { id }); return; } M.wire(c.W, 'Jellyfin', '/web/#/details?id=…', 'open', `Opens episode ${n} of season ${s} in Jellyfin's own web app`); c.toast(`Jellyfin opens with "${e.name}"`); });
  const ticks = (l, r) => `<span class="ti-ticks ${l.length > 24 ? 'many' : ''}" aria-hidden="true">${l.map((e, i) => `<i class="${e.st}" style="--i:${Math.min(i, 24)};--p:${e.st === 'way' && r && r.pct ? r.pct : 0}%"></i>`).join('')}</span>`;
  const short = (k) => (k.here === k.all ? 'All here' : k.here ? `${k.here} of ${k.all} here` : k.way ? 'On its way' : k.soon === k.all ? 'Not out yet' : 'Not here');
  function episode(c, id, e) {
    const W = c.W, can = e.st === 'here' && plays(W), r = live(W, id), when = e.st === 'soon' ? `Comes ${day(W, e.date)}` : `${date(W, e.date)}, ${e.min} min`, t = { here: 'Here', way: r ? M.say(r).text : '', soon: 'Not out yet', gap: 'Missing', none: 'Not here' }[e.st];
    const trail = e.st === 'way' ? M.pill(M.say(r).tone, r.state === 'downloading' && !r.stuck ? `${Math.round(r.pct)}%` : r.state === 'asked' ? 'Asked' : r.stuck ? 'Delayed' : 'On its way', M.say(r).icon) : e.st === 'gap' ? (viewer(c) || r ? M.pill('need', 'Missing', 'warn') : btn(c.admin ? 'Look for it' : 'Ask for it', `ti.gaps:${id}:${e.s}:${e.n}`, { off: far(c), label: `${c.admin ? 'Look for' : 'Ask for'} episode ${e.n}` })) : '';
    const inner = `<span class="ti-still">${e.pic ? `<img src="${HERE}stills/${id}-${e.s}-${e.n}.webp" alt="" loading="lazy" onerror="this.remove()">` : ''}<em>${e.n}</em>${can ? `<span class="ti-play">${icon('play')}</span>` : ''}</span><span class="body"><b>${esc(e.name)}</b><small>${when}</small></span>${trail ? `<span class="trail">${trail}</span>` : ''}`;
    return can ? `<button class="row ti-ep here" data-k="e-${e.s}-${e.n}" data-do="ti.watch:${id}:${e.s}:${e.n}" aria-label="${esc(`Watch episode ${e.n}, ${e.name}. ${when}`)}">${inner}</button>` : `<div class="row ti-ep ${e.st}" data-k="e-${e.s}-${e.n}"><span class="ti-sr">Episode ${e.n}, ${t}. </span>${inner}</div>`;
  }
  function seasons(c, id) {
    const W = c.W, t = T(id), s = chosen(c, id), l = M.eps(W, id, s), k = count(W, id, s), r = live(W, id), h = W.have[id], open = c.f.ti && c.f.ti.id === id && c.f.ti.all, far1 = l.length > 14 && !open, list = far1 ? l.slice(0, 12) : l, y = [...new Set(l.map((e) => e.date.slice(0, 4)))]; if (!l.length) return '';
    const strip = t.eps.length > 1 ? `<div class="ti-strip" data-shelf="seasons" role="group" aria-label="Seasons">${each(id).map((x) => { const e = M.eps(W, id, x), kk = count(W, id, x); return `<button class="ti-season" data-k="se-${x}" data-do="ti.season:${id}:${x}" aria-pressed="${x === s}" ${x === s ? `data-show="${id}-${x}"` : ''} aria-label="Season ${x}, ${short(kk)}"><b>Season ${x}</b>${ticks(e, r)}<small class="${kk.gap ? 'need' : ''}">${kk.gap ? `${kk.gap} missing` : short(kk)}</small></button>`; }).join('')}</div>` : '';
    const ask = !viewer(c) && !r && k.none && !k.here && (!h || absent(W, id).length > 1) && t.eps.length > 1 ? btn(`${c.admin ? 'Get' : 'Ask for'} season ${s}`, `ti.ask:${id}:${s}`, { icon: 'plus', off: far(c) }) : '';
    return `<section class="group ti-eps" data-k="eps"><h2 class="ti-h">${t.eps.length > 1 ? 'Seasons' : 'Episodes'}</h2>${strip}<header><p>${many(l.length, 'episode')}, ${y.length > 1 ? `${y[0]} to ${y.at(-1)}` : y[0]}${t.eps.length > 1 ? '' : `. ${short(k)}`}</p>${ask}</header><div class="rows" data-k="list-${s}">${list.map((e) => episode(c, id, e)).join('')}</div>${l.length > 14 ? btn(far1 ? `Show all ${l.length} episodes` : 'Show fewer', `ti.all:${id}`, { c: `ti-all ${ph(c) ? 'big wide' : ''}` }) : ''}</section>`;
  }
  function coming(c, id) {
    const W = c.W, on = (EPS[id] || {}).status === 'Running', f = follow(W, id), nx = next(W, id); if (!on || !W.have[id] || !c.me) return '';
    return group([c.admin ? `<div class="row"><span class="body"><b>Get new episodes automatically</b><small>As soon as each one is out in good quality</small></span>${M.toggle(f.get, `ti.follow:${id}:get`, 'Get new episodes automatically')}</div>` : '', `<div class="row"><span class="body"><b>Tell me when a new one is here</b><small>${W.push && W.push.on ? 'On your phone' : 'In movo'}</small></span>${M.toggle(f.tell.includes(c.me.id), `ti.follow:${id}:tell`, 'Tell me when a new one is here')}</div>`], { head: 'New episodes', foot: nx ? `Next: episode ${nx.n}, "${esc(nx.name)}", ${day(W, nx.date)}.${!c.admin && f.get ? ' movo gets it automatically.' : ''}` : 'More is announced, but there is no date yet.' });
  }
  M.act('ti.follow', (c, id, k) => { const f = follow(c.W, id), me = c.me.id; c.W.follow[id] = k === 'get' ? { ...f, get: !f.get } : { ...f, tell: f.tell.includes(me) ? f.tell.filter((x) => x !== me) : [...f.tell, me] }; });

  /* ---------- Something is wrong with it, and a better copy ---------- */
  const WRONG = { lang: ['The language is wrong', 'It isn\'t in a language I understand'], subs: ['Subtitles are missing', 'Or they are out of step'], bad: ['Bad picture or sound', 'It stutters, is blurry or too quiet'], other: ['It\'s something else', 'Another film or episode'] }, trouble = (W, id) => (W.problems || []).filter((x) => x.title === id);
  M.sheet('ti-wrong', { size: 's', title: 'What is wrong?', main: (c, p) => ({ label: c.admin ? (p.k === 'other' ? 'Say what it is' : 'Find another copy') : 'Send', do: `ti.wrong:${p.id}`, off: false }), render: (c, p) => `<p class="soft rq-lead">${c.admin ? (p.k === 'other' ? 'Then movo files it under the right title.' : 'movo then looks for a copy without this problem.') : `${boss(c.W)} gets a message and can find another copy.`}</p><div class="rows" role="radiogroup" aria-label="What is wrong">${Object.entries(WRONG).map(([k, [a, b]]) => `<button class="row rq-radio" role="radio" aria-checked="${(p.k || 'lang') === k}" data-do="ti.what:${k}"><span class="body"><b>${a}</b><small>${b}</small></span>${icon('check')}</button>`).join('')}</div><div class="rq-gap"></div>` });
  M.act('ti.what', (c, k) => { c.v.sheet.p.k = k; });
  M.act('ti.wrong', (c, id) => { const k = c.v.sheet.p.k || 'lang', W = c.W; if (c.admin && k === 'other') { c.go('check', { title: id }); return; } if (c.admin) { c.open('ti-better', { id, k }); return; } W.problems = [...(W.problems || []).filter((x) => x.title !== id || x.by !== c.me.id), { id: `w${W.now}-${id}`, title: id, k, by: c.me.id, at: W.now }]; W.people.filter(M.isAdmin).forEach((a) => M.tell(W, a.id, 'problem', { id: '', title: id }, `${c.me.name}: ${WRONG[k][0].toLowerCase()}`)); c.close(); c.toast('Sent. You hear when there is another copy.'); });
  M.act('ti.fine', (c, id) => { const W = c.W, was = W.problems; W.problems = was.filter((x) => x.title !== id); c.toast('Marked as fine', (w) => { w.problems = was; }); });
  M.troubles = (W) => (W.problems || []).map((x) => ({ ...x, text: WRONG[x.k][0], name: M.who(W, x.by).name }));
  const rank = (q, codec) => ({ '720p': 1, '1080p': 2, '2160p': 3 }[q] || 0) + (/HDR/.test(codec || '') ? .5 : 0);
  M.sheet('ti-better', { size: 'm', title: 'Find another copy', render: (c, p) => {
    const W = c.W, id = p.id, h = W.have[id], t = T(id), s = t.kind === 'series' ? chosen(c, id) : 0; if (!h) return ''; const all = M.offers(W, wanted(id, s ? { seasons: [s] } : {}), { lang: p.k === 'lang' ? 'Hungarian' : '' }).filter((x) => x.ok && (p.k || rank(x.q, x.codec) >= rank(h.q))).slice(0, 4);
    return `<p class="soft rq-lead">${s ? `For season ${s}. ` : ''}You have ${q4(h.q)}, ${M.gb(h.size)}, with ${esc(M.list(voice(W, id)))} sound. It stays until the new one is complete.</p>${all.length ? group(all.map((x) => `<div class="row" data-k="${x.id}"><span class="body"><b>${esc(label(x))}</b><small>${M.gb(x.size)}, ${esc(M.list(heard(id, M.sound(x))))} sound, ready in ${M.mins(M.minsLeft({ rel: x }))}</small></span>${btn('Get this', `ti.swap:${id}:${x.id}:${s}`, { label: `Get ${label(x)}, ${M.gb(x.size)}` })}</div>`), { head: p.k === 'lang' ? 'With Hungarian sound' : 'What the indexers have' }) : note('run', 'Nothing better right now', p.k === 'lang' ? 'No copy with Hungarian sound is out there. movo looks again every few hours.' : 'You have the best copy movo can find.')}`; } });
  M.act('ti.swap', (c, id, rel, s) => { const W = c.W, x = M.offers(W, wanted(id, +s ? { seasons: [+s] } : {})).find((y) => y.id === rel), r = D.ask(W, c.me.id, id, { seasons: +s ? [+s] : null }); if (!x || !r) return; r.swap = true; D.take(W, r.id, x); W.problems = (W.problems || []).filter((y) => y.title !== id); c.close(); c.toast(`Getting the ${q4(x.q)} one, ${M.gb(x.size)}`); });
  function care(c, id) {
    const W = c.W, h = W.have[id]; if (!h || !c.me) return ''; const wrong = trouble(W, id).some((x) => x.by === c.me.id), busy = live(W, id), tags = h.tags || M.tagsFor(W, T(id), { q: h.q });
    if (!c.admin) return group([row({ icon: 'warn', title: wrong ? 'You said something is wrong' : 'Something is wrong with it', sub: wrong ? `${boss(W)} knows about it` : 'Language, subtitles, picture or sound', do: wrong ? '' : `open:ti-wrong:id:${id}` })]);
    return group([row({ icon: 'folder', title: 'Folder and tags', sub: `<span class="ti-path">${esc(h.path)}</span>${esc(tags.map((k) => ((M.TAGS || {})[k] || {}).name || cap(k)).join(', '))}`, do: `open:fi-fix:id:${id}` }), busy ? '' : row({ icon: 'refresh', title: 'Find another copy', sub: `You have ${q4(h.q)}, ${M.gb(h.size)}`, do: `open:ti-better:id:${id}` }), busy ? '' : row({ icon: 'warn', title: 'Something is wrong with it', sub: 'Language, subtitles, picture or sound', do: `open:ti-wrong:id:${id}` }), row({ icon: 'trash', title: 'Remove from the library', sub: `Frees ${M.gb(h.size)}. Added ${M.ago(W, h.added).toLowerCase()}`, do: `member.remove:${id}` })], { head: 'Looking after it', foot: 'Only people who run movo see this.' });
  }

  /* ---------- The page ---------- */
  const names = (s) => s.split(',').map((x) => x.trim()).map((n) => `<button class="ti-name" data-do="ti.person:${esc(n)}">${esc(n)}</button>`).join('');
  const years = (t) => { const e = EPS[t.id]; if (!e) return `${t.y}`; const last = e.seasons.at(-1).at(-1)[1].slice(0, 4); return e.status === 'Ended' ? (last === String(t.y) ? `${t.y}` : `${t.y} to ${last}`) : `Since ${t.y}`; };
  const facts = (t) => `<p class="me-facts"><span>${years(t)}</span><span>${t.kind === 'series' ? many(t.eps.length, 'season') : `${Math.floor(t.min / 60)} h ${t.min % 60} min`}</span><span>${t.g.join(', ')}</span><span class="me-rate">${icon('star')}<span>${t.r.toFixed(1)}<i class="me-sr"> out of 10</i></span></span></p>`;
  const say = (c, id) => { const a = answer(c, id); return `<div class="ti-answer ${a.tone}" data-k="answer" role="status">${icon(a.icon)}<div><b>${a.head}</b>${a.sub ? `<p>${a.sub}</p>` : ''}${a.r ? M.frames(a.r, { big: true }) : ''}</div></div>`; };
  function render(c) {
    const W = c.W, id = c.v.p.id, t = T(id), phone = ph(c); if (!t) return M.empty('film', 'This title is gone', 'It may have been removed from the movie database.', btn('Go to Discover', 'root:discover', { c: 'main' }));
    const h = W.have[id], r = live(W, id), last = W.requests.find((x) => x.title === id && c.me && x.by.includes(c.me.id)), no = !r && !h && last && last.state === 'declined' ? last : null, like = M.titles.filter((x) => x.id !== id && x.g.some((g) => t.g.includes(g))).sort((a, b) => b.g.filter((g) => t.g.includes(g)).length - a.g.filter((g) => t.g.includes(g)).length).slice(0, 8).map((x) => x.id), wrong = c.admin ? trouble(W, id) : [];
    const said = (no ? note('fail', 'This was declined', no.why ? `${boss(W)} wrote: ${esc(no.why)}` : `No reason was given. ${boss(W)} can tell you more.`) : '') + (wrong.length ? note('need', `${esc(M.who(W, wrong[0].by).name)}: ${WRONG[wrong[0].k][0].toLowerCase()}`, 'movo can look for a copy without this problem.', btn('Find another copy', `ti.fix:${id}:${wrong[0].k}`) + btn('It\'s fine', `ti.fine:${id}`)) : '');
    const people = `<dl class="ti-people"><div><dt>${t.kind === 'series' ? 'Created by' : 'Directed by'}</dt><dd>${names(t.by)}</dd></div><div><dt>With</dt><dd>${names(t.cast)}</dd></div></dl>`, body = `${said}${t.kind === 'series' ? seasons(c, id) + coming(c, id) : ''}${specs(c, id)}${M.parts.subs(c, id)}${care(c, id)}`;
    if (phone) return `<div class="ph-hero" data-land="full">${M.poster(id, { quiet: true })}</div><div class="ph-head ti-head"><h1>${esc(t.t)}</h1>${facts(t)}${say(c, id)}${acts(c, id)}</div>${M.phone.bell(c)}<div class="ph-pad"><p class="ph-lead">${esc(t.s)}</p></div>${body}<section class="group"><h2>Who made it</h2><div class="rows ti-made">${people}</div></section>${M.phone.shelf(c, 'More like this', like)}`;
    return `<section class="me-hero ti-hero" data-k="h-${id}"><div class="me-stand"><i class="me-lamp" style="background-image:url('${HERE}posters/${id}.jpg')"></i>${M.poster(id, { quiet: true })}</div><div class="me-say"><h1>${esc(t.t)}</h1>${facts(t)}${say(c, id)}${acts(c, id)}<p class="me-sum">${esc(t.s)}</p>${people}</div></section><div class="ti-below">${body}</div>${M.parts.shelf(c, 'like', 'More like this', like)}`;
  }
  M.act('ti.fix', (c, id, k) => c.open('ti-better', { id, k }));
  for (const kind of ['web', 'phone']) M.view(kind, 'title', { ...M.views[kind].title, render });

  /* ---------- Use cases ---------- */
  const v = () => ({ stack: [{ at: 'discover', p: {} }] }), both = (id) => [{ kind: 'web', as: 'nora', at: 'title', p: { id }, v: v() }, { kind: 'phone', as: 'aron', at: 'title', p: { id }, v: v() }], own = (W, id, o = {}) => { const t = T(id); W.have[id] = { q: '1080p', size: 9 * t.eps.length, path: `/media/Series/${t.t} (${t.y})`, added: W.now - 40 * DAY, seasons: each(id), missing: [], ...o }; };
  M.case({ id: 'ti-series', group: 'Everyday', title: 'See which episodes are here', say: 'Season 1 of Severance is here, season 2 isn\'t. Each small mark is one episode. Press the seasons, play an episode, then ask for season 2 on the phone.', world: 'home', screens: both('severance') });
  M.case({ id: 'ti-new', group: 'Everyday', title: 'Follow a series that is still running', say: 'Only Murders in the Building has a new season. See what is out, what comes next and when, and let movo tell you.', world: 'home', before: (W) => own(W, 'only-murders'), screens: both('only-murders') });
  M.case({ id: 'ti-movie', group: 'Everyday', title: 'See what you\'d get before you ask', say: 'Dune isn\'t here yet. The page says how good it would be, how big and how soon. Ask on the phone, then approve on the left.', world: 'home', screens: both('dune') });
  M.case({ id: 'ti-wrong', group: 'When something breaks', title: 'Say that something is wrong with a film', say: 'Áron\'s copy of Coco has a problem. Scroll down on the phone and say what is wrong. Nóra sees it on the left and finds another copy.', world: 'home', screens: both('coco') });
  M.case({ id: 'ti-gap', group: 'When something breaks', title: 'Two episodes are missing', say: 'Season 3 of The Bear has two holes. The marks show where. Look for both, or for one of them, then press Skip ahead.', world: 'home', before: (W) => own(W, 'the-bear', { gaps: { 3: [4, 7] } }), screens: both('the-bear') });
})();
