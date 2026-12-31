/* One request, whatever it looks like: what can be changed about it, what that would get, and every way to fulfil it.
   request-a.js, request-b.js and request-c.js only draw it, so the three designs can be compared on the same request. */
(function () {
  const M = Movo, { esc, icon, btn, note } = M, D = M.do, MIN = 60000;
  const T = (r) => M.title(r.title), log = (W, r, text) => r.log.push({ at: W.now, text }), kindOf = (r) => (T(r).kind === 'series' ? 'series' : 'movies');
  const snap = (c) => { const a = structuredClone(c.W.requests), n = structuredClone(c.W.notes); return (W) => { W.requests = a; W.notes = n; }; };

  /* ---------- The choices. Each one changes only this request, never the settings ---------- */
  M.CHOICES = {
    quality: { name: 'Quality', list: (W, r) => Object.entries(M.qualities(W)).map(([k, q]) => [k, q.name, q.say]) },
    lang: { name: 'Sound', list: () => [['', 'Any you use', 'English or Hungarian'], ['Hungarian', 'Hungarian', 'Only releases with Hungarian sound'], ['English', 'English', 'Only releases with English sound']] },
    when: { name: 'When', list: () => [['', 'Right away', 'As soon as you approve'], ['night', 'Tonight', 'Starts at 1:00, when nobody needs the internet']] },
    into: { name: 'Folder', list: (W, r) => [['', 'movo chooses', M.folderFor(W, M.tagsFor(W, T(r), r.rel)).path], ...W.folders.filter((f) => f.kind === kindOf(r)).map((f) => [f.id, f.path.split(/[\\/]/).pop(), f.path])] },
  };
  /* What this request asks for now, defaults filled in. seasons: numbers. eps: { season: [episodes] } when only some are wanted */
  M.wish = (W, r) => { const t = T(r); return { quality: M.qualityOf(W, r.title, r), own: !!r.quality, lang: r.lang || '', when: r.when || '', into: r.into || '', seasons: t.kind === 'series' ? r.seasons || t.eps.map((_, i) => i + 1) : null, eps: r.eps || {} }; };
  M.choice = (W, r, k) => { const now = M.wish(W, r)[k], l = M.CHOICES[k].list(W, r); return l.find(([v]) => v === now) || l[0]; };
  /* Until it is on its way, a request can still be changed. Afterwards only by taking another release */
  M.open4 = (r) => ['asked', 'approved', 'searching', 'nothing'].includes(r.state);

  /* ---------- What that would get ---------- */
  M.sound = (rel) => (/-(1|3)$/.test(rel.id || '') ? ['English', 'Hungarian'] : [rel.lang || 'English']);
  M.subs = (rel) => (/-(0|1|3)$/.test(rel.id || '') ? ['English', 'Hungarian'] : ['English']);
  /* Every release on offer, judged by this request's own choices. Best first; ok says if movo would take it, no and yes say why */
  /* The size of a release counts every season and episode that is asked for */
  const share = (W, r) => { const t = T(r), w = M.wish(W, r); if (!w.seasons) return 1; const first = t.eps[w.seasons[0] - 1] || 1, want = w.seasons.reduce((n, s) => n + (w.eps[s] ? w.eps[s].length : t.eps[s - 1] || 0), 0); return want / first; };
  M.offers = (W, r, o = {}) => {
    const w = { ...M.wish(W, r), ...o }, all = M.found(W, { ...r, quality: w.quality, seasons: o.season ? [o.season] : r.seasons });
    const n = o.season ? 1 : share(W, r); if (n !== 1) all.forEach((x) => { x.size = +(x.size * n).toFixed(1); });
    return all.map((x) => (w.lang && !M.sound(x).includes(w.lang) ? { ...x, ok: false, no: [...x.no, `No ${w.lang} sound`] } : x)).sort((a, b) => b.ok - a.ok || b.score - a.score);
  };
  /* { rel, size, mins, left, room, why }. rel is null when nothing fits. size counts every season and episode asked for */
  M.forecast = (W, r, o = {}) => {
    const all = M.offers(W, r, o), rel = all.find((x) => x.ok) || null, f = W.folders.find((x) => x.id === (o.into || r.into)) || W.folders.find((x) => x.kind === kindOf(r)) || { free: 0, total: 1, path: '' };
    if (!rel) return { rel: null, size: 0, mins: 0, left: f.free, room: f, why: !all.length ? 'No indexer answers, so movo can\'t look.' : `${M.many(all.length, 'release')} found, none fits.`, all };
    const size = rel.size; return { rel, size, mins: Math.max(1, Math.round((size * 1000) / M.SPEED / 60)), left: f.free - size, room: f, why: '', all };
  };
  M.mins = (n) => (n < 60 ? `about ${n} min` : `about ${Math.floor(n / 60)} h${n % 60 >= 5 ? ` ${Math.round((n % 60) / 5) * 5} min` : ''}`);
  /* Three ready-made answers. now: the one this request has. off: why it can't be taken */
  M.plans = (W, r) => ['small', 'tv', 'best'].map((k) => { const f = M.forecast(W, r, { quality: k }); return { k, name: { small: 'Small and quick', tv: 'Good on a TV', best: 'Best there is' }[k], say: M.QUALITY[k].say, now: M.wish(W, r).quality === k, off: !f.rel ? f.why : f.left < 0 ? 'Not enough room on the disk' : '', ...f }; });

  /* ---------- Changing it ---------- */
  const redo = (W, r) => { if (['approved', 'searching', 'nothing'].includes(r.state)) { r.none = r.none || r.state === 'nothing'; D.retry(W, r.id); } };
  const set = (c, r, k, v) => { if (!r || !M.open4(r)) return; r[k] = v || (k === 'quality' ? null : ''); const [, name] = M.choice(c.W, r, k); if (r.state !== 'asked') log(c.W, r, `${c.me.name} changed ${M.CHOICES[k].name.toLowerCase()} to ${name.toLowerCase()}`); redo(c.W, r); };
  M.act('rq.set', (c, id, k, v) => set(c, M.req(c.W, id), k, v));
  /* A pop-up button for one choice: <select> on the web and on the phone */
  M.pick = (c, r, k, o = {}) => { const now = M.wish(c.W, r)[k]; return `<span class="rq-pick"><select data-model="rq_${k}_${r.id}" data-do="rq.pick:${r.id}:${k}" aria-label="${esc(o.label || M.CHOICES[k].name)}" ${o.off ? 'disabled' : ''}>${M.CHOICES[k].list(c.W, r).map(([v, name]) => `<option value="${v}" ${v === now ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>${icon('updown')}</span>`; };
  M.act('rq.pick', (c, id, k, el) => set(c, M.req(c.W, id), k, el.value));
  const inHave = (W, r, s) => { const h = W.have[r.title]; return !!(h && h.seasons && h.seasons.includes(s)); };
  /* One season on or off. The last one stays, because a request for nothing is a declined request */
  M.act('rq.season', (c, id, s) => { const r = M.req(c.W, id), n = +s, l = M.wish(c.W, r).seasons; if (!M.open4(r) || inHave(c.W, r, n)) return; const next = l.includes(n) ? l.filter((x) => x !== n) : [...l, n].sort((a, b) => a - b); if (!next.length) { c.toast('A request needs at least one season'); return; } r.seasons = next; if (r.eps) delete r.eps[n]; redo(c.W, r); });
  M.act('rq.episode', (c, id, s, e) => { const r = M.req(c.W, id), n = +s, x = +e, all = Array.from({ length: T(r).eps[n - 1] }, (_, i) => i + 1), on = M.wish(c.W, r).seasons.includes(n), now = !on ? [] : (r.eps || {})[n] || all, next = now.includes(x) ? now.filter((y) => y !== x) : [...now, x].sort((a, b) => a - b); if (!M.open4(r) || inHave(c.W, r, n)) return; if (!next.length) { c.run(`rq.season:${id}:${n}`); return; } if (!on) r.seasons = [...M.wish(c.W, r).seasons, n].sort((a, b) => a - b); r.eps = { ...r.eps, [n]: next }; if (next.length === all.length) delete r.eps[n]; redo(c.W, r); });

  /* ---------- It grows while it waits for a yes ---------- */
  /* Whoever runs movo gets one new message in place of the old one, a minute after the last addition. It says what is asked for by then */
  const parts = (W, r) => { const w = M.wish(W, r); return (w.seasons || []).flatMap((s) => (w.eps[s] ? w.eps[s].map((e) => `${s}x${e}`) : [String(s)])); }, waits = (W, id) => W.requests.find((r) => r.title === id && r.state === 'asked');
  const more = (W, r, was) => parts(W, r).some((x) => !was.includes(x) && !was.includes(x.split('x')[0])), runs = (a) => (a.length > 2 && a.at(-1) - a[0] === a.length - 1 ? `${a[0]} to ${a.at(-1)}` : M.list(a.map(String)));
  const grew = (W, r, was, by) => { if (!r || r.state !== 'asked' || !more(W, r, was)) return; const g = r.grew || { was, by: [] }; r.grew = { was: g.was, by: [...g.by, by], at: W.now + MIN }; };
  const spoken = (W, r) => { const w = M.wish(W, r), all = w.seasons.filter((s) => !w.eps[s]), n = r.by.map((b) => M.who(W, b).name); return `${M.list(n)} ${n.length > 1 ? 'ask' : 'asks'} for ${M.list([...(all.length ? [`season${all.length > 1 ? 's' : ''} ${runs(all)}`] : []), ...w.seasons.filter((s) => w.eps[s]).map((s) => `episode${w.eps[s].length > 1 ? 's' : ''} ${runs(w.eps[s])} of season ${s}`)])} of ${T(r).t}`; };
  const asks = D.ask, tick = M.tick; D.ask = (W, by, id, o) => { const old = waits(W, id), was = old && parts(W, old), r = asks(W, by, id, o); if (old && r === old) grew(W, r, was, by); return r; };
  M.tick = (W, skip) => { let moved = tick(W, skip); W.requests.filter((r) => r.grew && W.now >= r.grew.at).forEach((r) => { const { was, by } = r.grew; delete r.grew; if (r.state !== 'asked' || !more(W, r, was)) return; moved = true; W.people.filter((p) => M.isAdmin(p) && by.some((b) => b !== p.id)).forEach((p) => { W.notes = W.notes.filter((n) => !(n.req === r.id && n.kind === 'asked' && n.to === p.id)); M.tell(W, p.id, 'asked', r, spoken(W, r)); W.notes[0].was = r.seasons; }); }); return moved; };
  ['rq.season', 'rq.episode'].forEach((k) => { const go = M.acts[k]; M.acts[k] = (c, id, ...x) => { const r = M.req(c.W, id), was = r && parts(c.W, r); go(c, id, ...x); grew(c.W, r, was, c.me.id); }; });

  /* ---------- A film from before movo ---------- */
  /* It goes only when somebody who runs movo says so on this page, only that one file, and only once the new one is in its place. W.have[id].mine is its name, and mineSize its size when both are here */
  const last = (W, id) => { const h = W.have[id]; return h && h.mine && !h.seasons ? { name: h.mine, path: `${h.path}/${h.mine}`, size: h.mineSize || h.size } : null; };
  M.old = last; M.oldOf = (W, r) => (r.state === 'ready' || r.swap || r.old ? last(W, r.title) : null); M.oldGoes = (o) => `movo deletes ${o.name}, ${M.gb(o.size)}, once the new one is in its place. This can't be undone. Subtitles you added yourself stay, and may not fit the new film.`;
  M.oldAsk = (c, id, why, go) => { const o = last(c.W, id); if (!o) return false; c.ask({ title: 'Replace the film you have?', text: `${why ? `${why} ` : ''}${M.oldGoes(o)}`, ok: 'Replace it', danger: true, do: go }); return true; };
  M.oldYes = (c, r) => { const o = M.oldOf(c.W, r); if (!o) return; r.old = { ...o, by: c.me.name }; log(c.W, r, `${c.me.name} said that ${o.name}, ${M.gb(o.size)}, goes when the new one is here`); };
  (M.landed = M.landed || []).push((W, r, old) => { if (!old || !old.mine || T(r).kind === 'series') return; const h = W.have[r.title], o = r.old; h.size = r.rel.size; delete r.old; if (o) { log(W, r, `${o.name}, ${M.gb(o.size)}, is deleted. ${o.by} said so`); M.wire(W, 'movo', `delete  ${o.path}`, 'ok', 'The new one is complete and in its place'); } else Object.assign(h, { mine: old.mine, mineSize: old.mineSize || old.size }); });
  M.act('rq.old', (c, id, k) => { const r = M.req(c.W, id), h = c.W.have[r.title], o = last(c.W, r.title); if (k === 'ask') { c.ask({ title: 'Delete the old one?', text: `movo deletes ${o.name}, ${M.gb(o.size)}. This can't be undone. Subtitles you added yourself stay, and may not fit the new film.`, ok: 'Delete it', danger: true, do: `rq.old:${id}:go` }); return; }
    r.both = ''; if (k !== 'go') { log(c.W, r, `${c.me.name} kept both copies`); c.toast('Both copies stay'); return; } delete h.mine; delete h.mineSize; log(c.W, r, `${o.name}, ${M.gb(o.size)}, is deleted. ${c.me.name} said so`); M.wire(c.W, 'movo', `delete  ${o.path}`, 'ok', 'The new one is complete and in its place'); c.toast('The old one is deleted'); });

  /* ---------- Fulfilling it ---------- */
  M.act('rq.approve', (c, id, plan) => { const r = M.req(c.W, id), undo = snap(c); if (!r || r.state !== 'asked') return; if (typeof plan === 'string') r.quality = plan; /* without a plan, the last argument is the button */ D.approve(c.W, c.me.id, id); if (r.when === 'night') { r.hold = c.W.now + 320 * MIN; log(c.W, r, 'Waits until 1:00'); } if (c.v.sheet) c.close(); c.toast(`Approved. ${M.list(r.by.map((b) => M.who(c.W, b).name))} will hear about it.`, undo); });
  M.act('rq.start', (c, id) => { const r = M.req(c.W, id); r.hold = 0; r.when = ''; log(c.W, r, `${c.me.name} started it now`); });
  /* A release from outside: a link, or a file that is already here */
  const bring = (c, r, rel, state, text) => { const undo = snap(c); if (r.state === 'asked') D.approve(c.W, c.me.id, r.id); Object.assign(r, { rel: { id: `own-${r.id}`, q: '1080p', src: 'BluRay', codec: 'x265', group: '', seeds: 40, days: 1, lang: 'English', site: 'hand', no: [], yes: [], ok: true, ...rel }, state, n: 0, pct: state === 'importing' ? 100 : 0, stuck: null, none: false, hold: 0, stall: false }); log(c.W, r, text); c.close(); c.toast(text, undo); };
  const LINK = /^magnet:\?.*xt=urn:btih:[a-z0-9]{32,40}/i, FILE = /^https?:\/\/\S+\.(torrent|nzb)(\?\S*)?$/i, SAMPLE = 'magnet:?xt=urn:btih:3f9a1c0e7b2d4a685c1e9f07b3d2a4c6e8f01b2d&dn=';
  const named = (r) => `${T(r).t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '.')}.${r.seasons ? `S${String(r.seasons[0]).padStart(2, '0')}` : T(r).y}.1080p.BluRay.x265-HARBOR`;
  M.sheet('rq-link', { size: 'm', title: 'Use a link', main: (c, p) => ({ label: 'Get it', do: `rq.link:${p.id}`, off: !(c.f.rq_link || '').trim() }), render: (c, p) => { const r = M.req(c.W, p.id); if (!r) return ''; const v = (c.f.rq_link || '').trim(), x = p.bad && !LINK.test(v) && !FILE.test(v);
    return `<p class="soft rq-lead">For a release you found yourself. movo downloads it, checks that it's ${esc(T(r).t)}, and files it like any other.</p>${M.guide([{ title: 'Open the page of the release', text: 'On the site where you found it.' }, { title: 'Copy its link', text: 'The magnet link, or the link of the download button. That one ends in .torrent or .nzb.' }, { title: 'Paste it here', html: M.field(c, 'rq_link', 'Link', { hint: 'magnet:?xt=…', enter: `rq.link:${p.id}`, error: x ? 'This isn\'t a magnet, .torrent or .nzb link. Copy the link itself, not the address of the page.' : '' }) + btn('Paste a sample', `rq.sample:${p.id}`, { c: 'plain' }) }])}`; } });
  M.act('rq.sample', (c, id) => { c.f.rq_link = `${SAMPLE}${named(M.req(c.W, id))}`; c.v.sheet.p.bad = false; });
  M.act('rq.link', (c, id) => { const v = (c.f.rq_link || '').trim(), r = M.req(c.W, id); if (!v) return; if (!LINK.test(v) && !FILE.test(v)) { c.v.sheet.p.bad = true; return; } const name = decodeURIComponent((v.match(/[?&]dn=([^&]+)/) || [])[1] || '') || named(r); c.f.rq_link = ''; bring(c, r, { name, size: 8.1 }, 'found', 'movo uses your link'); });
  /* Files in the downloads folder that no request belongs to */
  M.loose = (W, r) => { const dir = (W.paths || {}).done || '/media/downloads', n = named(r); return [{ name: `${n}.mkv`, dir, size: 7.9, fits: true, why: 'The name and the length fit' }, { name: `${T(r).t.split(' ')[0].toLowerCase()}_final.mkv`, dir, size: 1.4, fits: false, why: 'Only part of the name fits' }]; };
  M.sheet('rq-file', { size: 'm', title: 'Use a file you have', main: (c, p) => ({ label: 'Use this file', do: `rq.file:${p.id}`, off: false }), render: (c, p) => { const r = M.req(c.W, p.id); if (!r) return ''; const l = M.loose(c.W, r), now = +(p.n || 0);
    return `<p class="soft rq-lead">Nothing is downloaded. movo names the file, puts it in the library and tells ${esc(M.list(r.by.map((b) => M.who(c.W, b).name))) || 'nobody'}.</p><div class="rows" role="radiogroup" aria-label="Files in ${esc(l[0].dir)}">${l.map((x, i) => `<button class="row rq-radio" role="radio" aria-checked="${i === now}" data-do="rq.which:${i}"><span class="body"><b class="rq-break">${esc(x.name)}</b><small>${M.gb(x.size)}. ${x.why}</small></span>${icon('check')}</button>`).join('')}</div><p class="soft rq-lead rq-under">These are in ${esc(l[0].dir)} and belong to no request.</p>`; } });
  M.act('rq.which', (c, i) => { c.v.sheet.p.n = i; });
  M.act('rq.file', (c, id) => { const r = M.req(c.W, id), x = M.loose(c.W, r)[+(c.v.sheet.p.n || 0)]; bring(c, r, { name: x.name, size: x.size, yes: [x.why] }, 'importing', 'movo files the one you have'); });

  /* ---------- Asking back. The person answers with one press, and a yes changes the request ---------- */
  M.QUESTIONS = (W, r) => { const w = M.wish(W, r), out = []; if (w.seasons && w.seasons.length > 1) out.push({ k: 'first', text: `Is season ${w.seasons[0]} enough to start with?`, yes: `Season ${w.seasons[0]} is enough` }); if (w.quality !== 'small') out.push({ k: 'small', text: 'Is a smaller file fine for you?', yes: 'A smaller file is fine' }); if (!w.lang) out.push({ k: 'english', text: 'Is English sound fine for you?', yes: 'English sound is fine' }); out.push({ k: 'still', text: 'Do you still want to see it?', yes: 'Still wanted' }); return out; };
  M.asked = (r) => (r.talk || []).find((x) => !x.answer); /* the question that waits for an answer */
  M.sheet('rq-ask', { size: 's', title: (c, p) => { const r = M.req(c.W, p.id); return r && r.by.length ? `Ask ${esc(M.who(c.W, r.by[0]).name)}` : 'Ask'; }, main: (c, p) => ({ label: 'Send', do: `rq.send:${p.id}`, off: false }), render: (c, p) => { const r = M.req(c.W, p.id); if (!r) return ''; const l = M.QUESTIONS(c.W, r), now = p.k || l[0].k;
    return `<p class="soft rq-lead">They get it on their phone and answer yes or no. A yes changes the request by itself.</p><div class="rows" role="radiogroup" aria-label="Question">${l.map((q) => `<button class="row rq-radio" role="radio" aria-checked="${q.k === now}" data-do="rq.q:${q.k}"><span class="body"><b>${esc(q.text)}</b></span>${icon('check')}</button>`).join('')}</div><div class="rq-gap"></div>`; } });
  M.act('rq.q', (c, k) => { c.v.sheet.p.k = k; });
  M.act('rq.send', (c, id) => { const r = M.req(c.W, id), l = M.QUESTIONS(c.W, r), q = l.find((x) => x.k === c.v.sheet.p.k) || l[0], to = r.by[0]; r.talk = [...(r.talk || []), { from: c.me.id, to, ...q, at: c.W.now, answer: null }]; log(c.W, r, `${c.me.name} asked: ${q.text}`); M.tell(c.W, to, 'question', r, `${T(r).t}: ${q.text}`); c.close(); c.toast(`${M.who(c.W, to).name} gets the question`); });
  M.act('rq.answer', (c, id, a) => { const r = M.req(c.W, id), q = M.asked(r); if (!q) return; q.answer = a; log(c.W, r, `${c.me.name} answered: ${a === 'yes' ? q.yes : 'No'}`); if (a === 'yes') { if (q.k === 'first') { r.seasons = r.seasons ? [r.seasons[0]] : [1]; r.eps = {}; } if (q.k === 'small') r.quality = 'small'; if (q.k === 'english') r.lang = 'English'; redo(c.W, r); } M.tell(c.W, q.from, 'answer', r, `${c.me.name}, about ${T(r).t}: ${a === 'yes' ? q.yes : 'No'}`); c.W.notes.filter((n) => n.req === id && n.kind === 'question').forEach((n) => (n.read = true)); c.toast('Answer sent'); });
  /* The conversation, for any design. The one who was asked gets the two buttons */
  M.parts.talk = (c, r) => (r.talk || []).map((q) => `<div class="rq-talk" data-k="q-${q.at}-${q.k}">${M.face(M.who(c.W, q.from))}<div><p>${esc(q.text)}</p>${q.answer ? `<small class="rq-said">${M.face(M.who(c.W, q.to))}<span>${esc(M.who(c.W, q.to).name)}: ${esc(q.answer === 'yes' ? q.yes : 'No')}</span></small>` : c.me && c.me.id === q.to ? `<div class="acts">${btn('Yes', `rq.answer:${r.id}:yes`, { c: 'main' })}${btn('No', `rq.answer:${r.id}:no`)}</div>` : `<small>Waiting for ${esc(M.who(c.W, q.to).name)}</small>`}</div></div>`).join('');
  M.act('rq.note', (c, id) => { const r = M.req(c.W, id); const typed = c.f[`rq_note_${id}`]; if (typed === undefined) return; r.note = typed.trim(); c.toast(r.note ? 'Note saved' : 'Note removed'); });

  /* ---------- The page. request-page.js draws it. A title somebody else asked for keeps the short view of admin.js and phone.js ---------- */
  M.requestPage = null;
  for (const kind of ['web', 'phone']) { const old = M.views[kind].request; M.view(kind, 'request', { ...old, render: (c) => { const r = M.req(c.W, c.v.p.id); if (!r || !M.requestPage || (!c.admin && !r.by.includes(c.me && c.me.id))) return old.render(c); if (kind === 'phone') c.W.notes.filter((n) => n.req === r.id && n.to === (c.me || {}).id && !['asked', 'question'].includes(n.kind)).forEach((n) => (n.read = true)); return `<div class="rq rq-b">${M.requestPage(c, r)}</div>`; } }); }

  /* ---------- Use cases ---------- */
  const NOTES = { r1: 'For movie night on Friday, if it works out.', r2: 'Everyone at work talks about it.' };
  const none = (W) => { W.requests.splice(3, 0, { id: 'r5', title: 'aftersun', by: ['lili'], at: W.now - 1500 * MIN, state: 'nothing', pct: 0, seasons: null, quality: null, skip: [], none: true, stuck: { code: 'nothing', text: '7 found, none fits. movo looks again every few hours.' }, log: [{ at: W.now - 1500 * MIN, text: 'Lili asked for it' }, { at: W.now - 1490 * MIN, text: 'Nóra approved it' }, { at: W.now - 1489 * MIN, text: '7 releases, none good enough' }] }); }, done = (W) => { const r = M.req(W, 'r4'); r.rel = M.ranked(W, r.title).find((x) => x.ok); r.tags = M.tagsFor(W, T(r), r.rel); r.log.push({ at: r.at + 4 * MIN, text: 'Nóra approved it' }, { at: r.at + 5 * MIN, text: `Picked ${r.rel.name}: ${r.rel.yes.join(', ')}` }, { at: r.at + 12 * MIN, text: 'In the library' }); };
  const scene = (id, req, group, title, say, before, as = ['nora', 'nora']) => M.case({ id: `rq-${id}`, group, title, say, world: 'home', screens: ['web', 'phone'].map((kind, i) => ({ kind, as: as[i], at: 'request', p: { id: req }, v: { stack: [{ at: kind === 'web' || as[i] === 'nora' ? 'requests' : 'mine', p: {} }] } })), before: (W) => { if (before) before(W); Object.entries(NOTES).forEach(([x, text]) => { const r = M.req(W, x); if (r) r.note = text; }); } });
  M.filed = done; /* Parasite with everything that happened to it, for the board of the phone */
  const RUN = 'Running it', BREAKS = 'When something breaks';
  scene('series', 'r2', RUN, 'Change a request before you approve it', 'Lili and Áron ask for two seasons. Change the seasons, the quality or the sound and watch the bar at the bottom: it says what that gets, how big and how soon.');
  scene('movie', 'r1', RUN, 'Approve a movie, or get it another way', 'Approve is always in reach. Further down you choose the release yourself, paste a link or use a file you already have.');
  scene('asked', 'r2', RUN, 'The page of the person who asked', 'Ask Lili something on the left. Lili answers on the phone, and a yes changes the request.', null, ['nora', 'lili']);
  scene('moving', 'r3', RUN, 'Follow a download, or swap it', 'Blade Runner 2049 is on its way. Pause it, or press another release to see what it would get instead.');
  scene('done', 'r4', RUN, 'Get a better copy of something you have', 'Parasite is ready. Press a better one to compare it with yours.', done);
  scene('grows', 'r2', RUN, 'Somebody asks for more while it waits', 'Lili adds season 3. A minute later Nóra has one new message in place of the old one, and it says what is asked for now.', null, ['lili', 'nora']); M.cases.at(-1).screens[1] = { kind: 'phone', as: 'nora', at: 'inbox', v: { stack: [{ at: 'discover', p: {} }] } };
  scene('both', 'r4', BREAKS, 'Two copies are here, and movo asks', 'The film from before movo changed while the new one was on its way, so movo didn\'t touch it. Delete the old one, or keep both.', (W) => { done(W); Object.assign(W.have.parasite, { mine: 'Parasite 2019 720p Korean.mkv', mineSize: 4.1 }); M.req(W, 'r4').both = 'movo kept the film you had. It isn\'t the same file any more.'; });
  M.case({ id: 'rq-old', group: RUN, title: 'Replace a film you had before movo', say: 'Interstellar was here before movo. Find another copy, and movo says which file goes before you press.', world: 'home', before: (W) => { Object.assign(W.have.interstellar, { q: '1080p', size: 6.2, sound: ['English'], mine: 'Interstellar 2014 1080p English.mkv' }); }, screens: [{ kind: 'web', as: 'nora', at: 'title', p: { id: 'interstellar' }, v: { stack: [{ at: 'library', p: {} }] } }] });
  scene('nothing', 'r5', BREAKS, 'Nothing good enough is out there', 'Seven releases of Aftersun, and none fits. Press Allow a small file to see what that gets, then Get this one now.', none);
})();
