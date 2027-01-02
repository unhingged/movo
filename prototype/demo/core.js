/* movo's prototype. One world (what the server knows) and any number of screens on it, web or phone, each signed in as
   somebody. A screen is drawn from the world and its own small state; every control names one action (data-do).
   The parts live in their own files: setup.js, connect.js, admin.js, member.js, phone.js. See README.md for the contract. */
(function () {
  const TITLES = window.MovoTitles, SOON = window.MovoSoon || [], BY = Object.fromEntries([...TITLES, ...SOON].map((t) => [t.id, t])), ICONS = window.MovoIcons;
  const HERE = new URL('.', document.currentScript.src).href, MIN = 60000, GB = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)} TB` : `${n < 10 ? n.toFixed(1) : Math.round(n)} GB`);
  const Movo = window.Movo = { titles: TITLES, soon: SOON, title: (id) => BY[id], views: { web: {}, phone: {} }, sheets: {}, acts: {}, parts: {}, cases: [], shell: {}, do: {} };
  const esc = Movo.esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  Movo.gb = GB;
  Movo.icon = (k, label) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>${ICONS[k] || ICONS.circle}</svg>`;
  const icon = Movo.icon;
  /* Where something stands in the window. Safari answers in the scale of the phone's frame, the others in the one of the window */
  Movo.rect = (el) => { const r = el.getBoundingClientRect(); if ('currentCSSZoom' in el) return r; let z = 1; for (let n = el; n && n.style; n = n.parentElement) z *= +n.style.zoom || 1; return new DOMRect(r.x * z, r.y * z, r.width * z, r.height * z); };
  Movo.list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
  Movo.many = (n, one, more) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more || one + 's'}`;

  /* ---------- Small pieces every screen shares ---------- */
  Movo.poster = (id, o = {}) => { const t = BY[id]; return `<span class="poster ${o.c || ''}" data-p="${id}" style="--h:${[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7)}"><b aria-hidden="true">${esc(t.t)}</b><img src="${HERE}posters/${id}.jpg" alt="${o.quiet ? '' : esc(t.t)}" loading="lazy" onerror="this.remove()">${o.in || (Movo.over ? Movo.over(id, o) : '')}</span>`; }; /* Movo.over: what lies on a cover of the phone and tablet app, from play-phone.js */
  /* The five frames: where a title is on its way home. The one thing that looks the same everywhere in movo. */
  const FRAMES = ['Asked', 'Approved', 'Found', 'Downloading', 'Ready'], AT = { asked: 0, approved: 1, searching: 1, nothing: 1, found: 2, downloading: 3, importing: 3, ready: 4, declined: 0 };
  Movo.FRAMES = FRAMES;
  Movo.frames = (r, o = {}) => { const n = AT[r.state] ?? 0, full = r.state === 'ready'; return `<span class="frames ${o.big ? 'big' : ''} ${Movo.say(r).tone} ${full ? 'full' : ''}" data-f="${esc(r.id)}" data-n="${full ? 5 : n}" role="img" aria-label="${esc(Movo.say(r).text)}">${FRAMES.map((f, i) => `<span class="${i < n || full ? 'done' : i === n ? 'now' : ''}" style="--p:${i === 3 && r.state === 'downloading' ? r.pct : i <= n ? 100 : 0}%"><i>${o.big && (i < n || full) ? icon(i === 4 ? 'play' : 'check') : ''}</i>${o.big ? `<em>${f}</em>` : ''}</span>`).join('')}</span>`; };
  /* One sentence and one tone for every state, so the web, the phone and a notification never disagree */
  Movo.say = (r) => {
    if (r.hold) return { tone: 'run', icon: 'clock', text: r.out ? `Starts on ${new Date(r.hold).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' })}` : 'Starts tonight at 1:00' };
    if (r.stuck) return { tone: 'need', icon: 'warn', text: { nothing: 'Nothing good enough yet', stalled: 'Stalled', client: 'Waiting for the download app', space: 'Not enough space', check: 'Needs your check', sites: 'No indexer answers' }[r.stuck.code] || 'Needs a look' };
    return { asked: { tone: 'need', icon: 'clock', text: 'Waiting for approval' }, approved: { tone: 'run', icon: 'check', text: 'Approved' }, searching: { tone: 'run', icon: 'search', text: 'Looking for it' }, found: { tone: 'run', icon: 'check', text: 'Found a good one' }, downloading: { tone: 'run', icon: 'download', text: `Downloading, ${Math.round(r.pct)}%` }, importing: { tone: 'run', icon: 'folder', text: `Adding to the library${r.copy == null ? '' : `, ${Math.floor(r.copy)}%`}` }, ready: { tone: 'ready', icon: 'play', text: 'Ready to watch' }, declined: { tone: 'fail', icon: 'close', text: 'Declined' } }[r.state];
  };
  Movo.pill = (tone, text, ic) => `<span class="tag ${tone}">${ic ? icon(ic) : ''}${esc(text)}</span>`;
  Movo.status = (r) => { const s = Movo.say(r); return Movo.pill(s.tone, s.text, s.icon); };
  /* What a person sees about a title: here, on its way, or nothing yet */
  Movo.where = (W, id) => { const h = W.have[id], r = W.requests.find((x) => x.title === id && !['ready', 'declined'].includes(x.state)); if (r) return { k: 'way', r, ...Movo.say(r) }; if (h) return h.missing && h.missing.length ? { k: 'part', tone: 'ready', icon: 'play', text: `${Movo.many(h.seasons.length, 'season')} here` } : { k: 'here', tone: 'ready', icon: 'play', text: 'In the library' }; return { k: 'none', tone: 'off', icon: 'plus', text: 'Not in the library' }; };
  Movo.who = (W, id) => W.people.find((p) => p.id === id) || { id, name: 'Someone', role: 'member' };
  /* A face is the picture somebody chose (faces.js, picture.js), or the first letter of their name on a colour of their own. An id without a drawing is the letter too */
  const hue = (id) => [...id].reduce((n, c) => (n * 47 + c.charCodeAt(0)) % 360, 40);
  Movo.letter = (p) => `<span class="face" aria-hidden="true" ${p.picture === undefined ? '' : `data-who="${esc(p.id)}" data-pic="letter-${p.name.codePointAt(0)}-${hue(p.id)}" `}style="--h:${hue(p.id)}">${esc([...p.name][0])}</span>`;
  Movo.face = (p) => { const a = p.picture && window.MovoFaces && MovoFaces.get(p.picture); return a ? `<span class="face pic" aria-hidden="true" data-who="${esc(p.id)}" data-pic="${a.id}">${MovoFaces.use(a.id)}</span>` : Movo.letter(p); };
  Movo.isAdmin = (p) => p && (p.role === 'owner' || p.role === 'admin');
  Movo.ago = (W, at) => { const m = Math.round((W.now - at) / MIN); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : m < 2880 ? 'Yesterday' : `${Math.floor(m / 1440)} days ago`; };
  Movo.clock = (W) => new Date(W.now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  Movo.toggle = (on, act, label, off) => `<button class="toggle" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" data-do="${act}" ${off ? 'disabled' : ''}><i></i></button>`;
  Movo.seg = (label, items, now, act) => `<div class="seg" role="group" aria-label="${esc(label)}">${items.map(([k, t]) => `<button data-do="${act}:${k}" aria-pressed="${k === now}">${esc(t)}</button>`).join('')}</div>`;
  /* A grouped list row. o: icon, img, title, sub, trail, do, chev, tone */
  Movo.row = (o) => { const tag = o.do ? 'button' : 'div', k = o.k || (/^(go|root|open):/.test(o.do || '') ? o.do : ''); return `<${tag} class="row ${o.c || ''}" ${k ? `data-k="${esc(k)}"` : ''} ${o.do ? `data-do="${o.do}"` : ''} ${o.label ? `aria-label="${esc(o.label)}"` : ''}>${o.img || (o.icon ? `<span class="glyph ${o.tone || ''}">${icon(o.icon)}</span>` : '')}<span class="body"><b>${o.title}</b>${o.sub ? `<small>${o.sub}</small>` : ''}</span>${o.trail ? `<span class="trail">${o.trail}</span>` : ''}${o.chev || (o.do && o.chev !== false) ? icon('next') : ''}</${tag}>`; };
  Movo.group = (rows, o = {}) => `<section class="group ${o.c || ''}" ${o.k || o.head ? `data-k="g-${esc(o.k || String(o.head).replace(/<[^>]*>|\d+/g, '').trim())}"` : ''}>${o.head ? `<h2>${o.head}</h2>` : ''}<div class="rows">${rows.filter(Boolean).join('')}</div>${o.foot ? `<p class="foot">${o.foot}</p>` : ''}</section>`;
  /* A labelled field. The value lives in the screen's form (c.f), so a redraw never loses what was typed */
  Movo.field = (c, model, label, o = {}) => { const v = c.f[model] ?? o.value ?? '', id = `f-${c.n}-${model}`, err = o.error; return `<div class="field ${err ? 'wrong' : ''}"><label for="${id}">${esc(label)}</label><span class="box">${o.options ? `<select id="${id}" data-model="${model}" ${o.do ? `data-do="${o.do}"` : ''}>${o.options.map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${icon('updown')}` : `<input id="${id}" data-model="${model}" type="${o.type || 'text'}" value="${esc(v)}" placeholder="${esc(o.hint || '')}" ${o.enter ? `data-enter="${o.enter}"` : ''} autocomplete="${o.auto || 'off'}" autocapitalize="off" spellcheck="false" ${o.mode ? `inputmode="${o.mode}"` : ''} ${err ? `aria-invalid="true" aria-describedby="${id}-e"` : ''} ${o.off ? 'disabled' : ''}>`}${o.end || ''}</span>${err ? `<p class="err" id="${id}-e">${icon('warn')}<span>${err}</span></p>` : o.help ? `<p class="help">${o.help}</p>` : ''}</div>`; };
  Movo.note = (tone, title, text, act = '') => `<div class="note ${tone}" role="${tone === 'fail' || tone === 'need' ? 'alert' : 'status'}">${icon({ ready: 'checkcircle', need: 'warn', fail: 'stop', run: 'info' }[tone] || 'info')}<div><b>${title}</b>${text ? `<p>${text}</p>` : ''}${act ? `<div class="acts">${act}</div>` : ''}</div></div>`;
  Movo.empty = (ic, title, text, act = '') => `<div class="empty">${icon(ic)}<h2>${title}</h2><p>${text}</p>${act}</div>`;
  const waits = (text, off) => !!off && /^(?!Nothing)[A-Z][a-z]+ing\b/.test(text || '');
  Movo.btn = (text, act, o = {}) => `<button class="b ${o.c || ''} ${text === 'Copy' ? 'cp' : ''} ${o.busy || waits(text, o.off) ? 'busy' : ''}" ${act ? `data-do="${act}"` : ''} ${o.off || o.busy ? 'disabled' : ''} ${o.label ? `aria-label="${esc(o.label)}"` : ''}>${o.busy || waits(text, o.off) ? '<i class="spin"></i>' : o.icon ? icon(o.icon) : ''}${text ? `<span>${text}</span>` : ''}</button>`;
  Movo.code = (text) => `<code class="mono">${esc(text)}</code>`;

  /* ---------- Quality: three ready choices, and why a release is taken or refused ---------- */
  Movo.QUALITY = { small: { name: 'Small files', say: '1080p, about 2 to 5 GB a movie', want: ['1080p', '720p'], max: 6, best: 3.5 }, tv: { name: 'Good on a TV', say: '1080p or 4K, about 6 to 20 GB a movie', want: ['2160p', '1080p'], max: 26, best: 13 }, best: { name: 'Best there is', say: '4K with HDR, up to 80 GB a movie', want: ['2160p', '1080p'], max: 90, best: 60 } };
  /* With the ones somebody made here. They live in the world: { id, name, say, want, hdr, best, max }, sizes for a movie in GB */
  Movo.qualities = (W) => ({ ...Movo.QUALITY, ...Object.fromEntries((W.quality.own || []).map((q) => [q.id, q])) });
  /* What counts for a title, the nearest first: what was chosen for this one, then its folder, then what the household takes.
     Its folder is the one somebody chose, or the one whose rule is sure before there is a release: kids, animation, documentary */
  Movo.EARLY = ['kids', 'animation', 'documentary'];
  Movo.qualityFrom = (W, id, r = {}) => { const all = Movo.qualities(W), kind = BY[id].kind === 'series' ? 'series' : 'movies', f = W.folders.find((x) => x.id === r.into) || (Movo.folderFor && Movo.folderFor(W, Movo.tagsFor(W, BY[id]))), own = f && (!f.tag || Movo.EARLY.includes(f.tag)) && all[f.quality]; return all[r.quality] ? { k: r.quality, by: 'title' } : own ? { k: f.quality, by: 'folder', folder: f } : { k: all[W.quality[kind]] ? W.quality[kind] : 'tv', by: 'home' }; };
  Movo.qualityOf = (W, id, r) => Movo.qualityFrom(W, id, r).k;
  const hash = (s) => [...s].reduce((n, c) => (Math.imul(n, 33) ^ c.charCodeAt(0)) >>> 0, 5381);
  Movo.releases = (W, id, o = {}) => {
    const t = BY[id], sites = W.indexers.filter((x) => (x.state === 'ok' || x.state === 'slow') && x.id !== 'archive' && x.how !== 'feed' && MovoSites.uses(x, t.kind)) /* it has films that are free to share, not these */, h = hash(id), name = t.t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '.').replace(/\.$/, ''), s = o.season ? `.S${String(o.season).padStart(2, '0')}` : `.${t.y}`;
    const k = t.kind === 'series' ? 1.7 : 1, make = [['2160p', 'WEB-DL', 'HDR.x265', 15.4 * k, 'NORTH', 84], ['1080p', 'BluRay', 'x265', 7.8 * k, 'HARBOR', 212], ['1080p', 'WEB-DL', 'x264', 4.9 * k, 'LUMEN', 340], ['2160p', 'Remux', 'HDR.HEVC', 58 * k, 'VAULT', 31], ['720p', 'WEB-DL', 'x264', 2.1 * k, 'LUMEN', 96], ['1080p', 'CAM', 'x264', 2.4, 'QUICK', 871], ['1080p', 'WEB-DL', 'GERMAN.x264', 5.2 * k, 'KINO', 57]];
    return !sites.length ? [] : make.map(([q, src, codec, size, group, seeds], i) => { const site = sites[(h + i) % sites.length]; return { id: `${id}-${o.season || 0}-${i}`, name: `${name}${s}.${q}.${src}.${codec}-${group}`, q, src, codec, size: +(size * (0.9 + ((h >>> i) % 20) / 100)).toFixed(1), group, seeds: site.proto === 'usenet' ? null : Math.max(2, (seeds + (h % 40)) % 900), days: 3 + ((h >>> (i + 2)) % 400), site: site.id, lang: /GERMAN/.test(codec) ? 'German' : 'English' }; });
  };
  Movo.judge = (W, rel, pick) => {
    const Q = Movo.qualities(W)[pick || W.quality.movies] || Movo.QUALITY.tv, no = [], yes = []; let score = 0;
    if (rel.src === 'CAM') no.push('Filmed in a cinema'); if (!W.quality.langs.includes(rel.lang)) no.push(`${rel.lang} only`);
    if (!Q.want.includes(rel.q)) no.push(`${rel.q === '2160p' ? '4K' : rel.q} isn't in "${Q.name}"`); if (rel.size > Q.max * (/\.S\d/.test(rel.name) ? 1.8 : 1)) no.push(`${GB(rel.size)} is over the limit`);
    if (rel.seeds !== null && rel.seeds < (site(W, rel.site).least || 5)) no.push('Almost nobody shares it');
    if (rel.q === '2160p') { score += pick === 'best' || Q === Movo.QUALITY.best || Q.hdr ? 40 : 25; yes.push('4K'); } else if (rel.q === '1080p') { score += 20; yes.push('1080p'); } else score += 5;
    if (/HDR/.test(rel.codec)) { score += Q.hdr ? 20 : 12; yes.push('HDR'); } if (rel.src === 'Remux') { score += 10; yes.push('Untouched disc copy'); } else if (rel.src === 'BluRay') { score += 8; yes.push('From disc'); } if (/x265|HEVC/.test(rel.codec)) { score += 4; yes.push('Newer codec, smaller file'); }
    score += Math.max(0, 15 - Math.round((Math.abs(rel.size - Q.best) / Q.best) * 10)); if (rel.seeds > 100) { score += 5; yes.push('Many people share it'); }
    return { ok: !no.length, score: no.length ? 0 : score, no, yes };
  };
  Movo.ranked = (W, id, o = {}) => Movo.releases(W, id, o).map((r) => ({ ...r, ...Movo.judge(W, r, o.quality || Movo.qualityOf(W, id)) })).sort((a, b) => b.ok - a.ok || b.score - a.score);

  /* ---------- What movo really sends. The panel beside the prototype shows it ---------- */
  Movo.wire = (W, to, line, code, say) => { W.wire.push({ n: (W.wn = (W.wn || 0) + 1), at: Movo.clock(W), to, line, code, say }); if (W.wire.length > 80) W.wire.shift(); };
  const site = (W, id) => W.indexers.find((x) => x.id === id) || { name: 'an indexer', proto: 'torrent' }, client = (W, p) => W.clients.find((x) => x.proto === p);
  Movo.site = site; Movo.client = client;

  /* ---------- What people do ---------- */
  const D = Movo.do, tell = Movo.tell = (W, to, kind, r, text) => { W.notes.unshift({ id: `n${(W.nn = (W.nn || 0) + 1)}`, to, kind, req: r.id, title: r.title, text, at: W.now, read: false }); (Movo.told || []).forEach((f) => f(W, W.notes[0])); }, admins = (W) => W.people.filter(Movo.isAdmin), log = (W, r, text) => r.log.push({ at: W.now, text });
  Movo.left = (W, p) => { if (!p.limit || Movo.isAdmin(p)) return Infinity; const from = W.now - (p.limit.per === 'week' ? 7 : 30) * 1440 * MIN; return Math.max(0, p.limit.n - W.requests.filter((r) => r.by[0] === p.id && r.at > from && r.state !== 'declined').length); };
  D.ask = (W, by, id, o = {}) => {
    const p = Movo.who(W, by), old = W.requests.find((r) => r.title === id && !['ready', 'declined'].includes(r.state)); if (p.role === 'viewer') return null;
    if (old) { if (!old.by.includes(by)) { old.by.push(by); log(W, old, `${p.name} asked for it too`); } if (o.seasons) old.seasons = [...new Set([...(old.seasons || []), ...o.seasons])].sort((a, b) => a - b); return old; }
    if (!Movo.left(W, p)) return null;
    const r = { id: `r${(W.rn = (W.rn || 20) + 1)}`, title: id, by: [by], at: W.now, state: 'asked', pct: 0, seasons: o.seasons || null, quality: o.quality || null, log: [], skip: [] }; W.requests.unshift(r); log(W, r, `${p.name} asked for it`);
    if (p.auto || Movo.isAdmin(p)) D.approve(W, by, r.id, { quiet: true }); else admins(W).forEach((a) => tell(W, a.id, 'asked', r, `${p.name} asks for ${BY[id].t}`)); return r;
  };
  const req = Movo.req = (W, id) => W.requests.find((r) => r.id === id);
  D.approve = (W, by, rid, o = {}) => { const r = req(W, rid); if (!r || r.state !== 'asked') return; r.state = 'approved'; r.n = 0; if (o.quality) r.quality = o.quality; log(W, r, o.quiet ? 'Approved without asking' : `${Movo.who(W, by).name} approved it`); waits_(W, r); W.notes.filter((n) => n.req === rid && n.kind === 'asked').forEach((n) => (n.read = true)); if (!o.quiet) r.by.forEach((b) => tell(W, b, 'approved', r, `${BY[r.title].t} is approved`)); };
  D.decline = (W, by, rid, why) => { const r = req(W, rid); if (!r) return; r.state = 'declined'; r.why = why || ''; r.stuck = null; log(W, r, `${Movo.who(W, by).name} declined it${why ? `: ${why}` : ''}`); W.notes.filter((n) => n.req === rid && n.kind === 'asked').forEach((n) => (n.read = true)); r.by.forEach((b) => tell(W, b, 'declined', r, `${BY[r.title].t} was declined${why ? `: ${why}` : ''}`)); };
  D.cancel = (W, rid) => { W.requests = W.requests.filter((r) => r.id !== rid); W.notes = W.notes.filter((n) => n.req !== rid); };
  D.retry = (W, rid) => { const r = req(W, rid); if (!r) return; r.stuck = null; r.state = 'approved'; r.n = 0; r.pct = 0; log(W, r, 'Trying again'); };
  D.take = (W, rid, rel) => { const r = req(W, rid); if (!r) return; r.stuck = null; r.rel = rel; r.state = 'found'; r.n = 0; r.pct = 0; log(W, r, `Picked by hand: ${rel.name}`); };
  /* Reading the folders at setup: one title at a time, so the wall of posters fills up. False when done */
  D.scanStep = (W) => { const all = Movo.haveAll(), next = Object.keys(all).find((id) => !W.have[id]); if (next) W.have[next] = all[next]; else W.unmatched = [{ id: 'u1', file: 'Movies/arrival.1080p.mkv', guess: ['arrival'], min: 116, size: 7.4 }, { id: 'u2', file: 'Movies/Dune/dune part.mkv', guess: ['dune', 'blade-runner-2049'], min: 155, size: 14.2 }]; return !!next; };
  /* ---------- What movo does by itself, one step at a time ---------- */
  /* One speed for every forecast, download and clock, in MB a second. A step is as long as the biggest download needs for a
     ninth of its way, so a small film and six seasons both arrive in a few presses, and the clock still tells the truth */
  Movo.SPEED = 42; /* and a copy from one folder to another */ Movo.COPY = 120; Movo.minsLeft = (r) => Math.max(1, Math.round((r.rel.size * (100 - (r.state === 'downloading' ? r.pct || 0 : 0)) * 10) / Movo.SPEED / 60));
  /* When what a request looks for changes with a setting, one that is looking or found nothing looks again. What is on its way stays */
  Movo.weigh = (W, change) => { const l = W.requests.filter((r) => r.state === 'searching' || (r.state === 'nothing' && r.stuck && r.stuck.code === 'nothing')).map((r) => [r, Movo.qualityOf(W, r.title, r)]); change(); l.forEach(([r, q]) => { if (Movo.qualityOf(W, r.title, r) === q) return; r.stuck = null; r.none = false; r.state = 'approved'; r.n = 0; log(W, r, 'The quality changed, so movo looks again'); }); };
  /* "today", "on Friday", "on 14 January 2027". A film that isn't out yet waits for its day: comes is that day, or null when it is out */
  Movo.on = (W, day) => { const date = (x, o) => new Date(x).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o }), n = Math.round((Date.parse(new Date(day).toISOString().slice(0, 10)) - Date.parse(new Date(W.now).toISOString().slice(0, 10))) / 86400000); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n < 7 ? `on ${date(day, { weekday: 'long' })}` : `on ${date(day, { day: 'numeric', month: 'long', ...(new Date(day).getUTCFullYear() === new Date(W.now).getUTCFullYear() ? {} : { year: 'numeric' }) })}`; };
  Movo.comes = (W, id) => { const day = Date.parse((BY[id] || {}).out || '') || 0; return day > W.now ? day : null; };
  const waits_ = (W, r) => { const day = Movo.comes(W, r.title); if (!day) return false; if (!r.out) log(W, r, `Waits for its release ${Movo.on(W, day)}`); r.hold = day; r.out = true; return true; };
  const runs = (r) => r.state === 'downloading' && !r.stuck && !r.stall && !r.paused && !r.hold;
  Movo.tick = (W, skip) => {
    const run = W.requests.filter(runs), copy = W.requests.find((r) => r.copy != null), step = copy && !run.length ? (copy.rel.size * 80) / Movo.COPY : Math.max(40, ...run.map((r) => (r.rel.size * 110) / Movo.SPEED)); W.now += step * 1000; let moved = false;
    /* Skip ahead goes straight to the hour somebody chose, once nothing else is going on */
    if (skip) { const held = W.requests.filter((r) => r.hold && !r.stuck); if (held.length && !W.requests.some((r) => !r.hold && !r.stuck && !r.paused && ['approved', 'searching', 'found', 'downloading', 'importing'].includes(r.state))) W.now = Math.max(W.now, Math.min(...held.map((r) => r.hold))); }
    for (const r of W.requests) {
      if (r.hold) { if (W.now < r.hold) continue; r.hold = 0; r.out = false; } if (r.state === 'approved' && waits_(W, r)) continue; if (r.stuck && r.stuck.code !== 'again') continue; const t = BY[r.title], S = r.seasons && r.seasons[0]; r.n = (r.n || 0) + 1;
      if (r.state === 'approved') { moved = true; const up = W.indexers.filter((x) => ['ok', 'slow'].includes(x.state) && x.how !== 'feed' && MovoSites.uses(x, t.kind)); if (!up.length) { r.state = 'nothing'; r.stuck = { code: 'sites', text: 'None of the indexers answers, so movo can\'t look for it.' }; log(W, r, 'No indexer answers'); admins(W).forEach((a) => tell(W, a.id, 'stuck', r, `${t.t} needs a look`)); continue; }
        r.state = 'searching'; r.n = 0; log(W, r, `Asking ${Movo.many(up.length, 'indexer')}`); up.forEach((x) => Movo.wire(W, x.name, Movo.askLine(x, t, S || 1), 200, `Asks ${x.name} for ${t.t}`)); }
      else if (r.state === 'searching' && r.n > 1) { moved = true; const all = Movo.offers(W, r), best = all.find((x) => x.ok && !r.skip.includes(x.id)); if (!best) { r.state = 'nothing'; r.stuck = { code: 'nothing', text: `${all.length ? `${all.length} found, none fits` : 'No indexer has it yet'}. movo looks again every few hours.` }; log(W, r, `${all.length} releases, none good enough`); admins(W).forEach((a) => tell(W, a.id, 'stuck', r, `Nothing good enough for ${t.t} yet`)); } else { r.rel = best; r.state = 'found'; r.n = 0; log(W, r, `Picked ${best.name}: ${best.yes.join(', ')}`); } }
      else if (r.state === 'found') { moved = true; const p = site(W, r.rel.site).proto, c = client(W, p) || W.clients[0], room = W.folders.find((f) => f.kind === (t.kind === 'series' ? 'series' : 'movies')); if (!c || c.state !== 'ok') { r.stuck = { code: 'client', text: `${c ? c.name : 'The download app'} doesn't answer. movo keeps the release and sends it when it's back.` }; log(W, r, 'The download app doesn\'t answer'); admins(W).forEach((a) => tell(W, a.id, 'stuck', r, `${c ? c.name : 'The download app'} doesn't answer`)); continue; }
        if (room && room.free < r.rel.size) { r.stuck = { code: 'space', text: `It needs ${GB(r.rel.size)} and ${room.path} has ${GB(room.free)} left.` }; log(W, r, 'Not enough space'); continue; }
        r.state = 'downloading'; r.pct = 0; r.n = 0; Movo.wire(W, c.name, Movo.addLine(W, c, r), 200, `Hands the release to ${c.name}`); log(W, r, `${c.name} is downloading it`); }
      else if (r.state === 'downloading') { moved = true; if (r.stall && r.pct > 30) { if (r.n > 9) { r.skip.push(r.rel.id); r.stall = false; r.state = 'approved'; log(W, r, 'No progress for 6 hours, so movo takes the next best release'); } continue; } if (r.paused) continue; r.pct = Math.min(100, r.pct + (r.stall ? 11 : (step * Movo.SPEED) / (r.rel.size * 10))); if (r.pct >= 100) { r.state = 'importing'; r.n = 0; const c = client(W, site(W, r.rel.site).proto) || W.clients[0]; Movo.wire(W, c.name, c.id === 'sabnzbd' ? '/api?mode=history&cat=movo' : 'GET /api/v2/torrents/info?category=movo', 200, 'Reads that the download is complete'); } }
      else if (r.state === 'importing') { moved = true; if (!r.checked) { const ask = Movo.checkNeeded(W, r); if (ask) { r.stuck = { code: 'check', text: ask.why }; r.check = ask; log(W, r, `Waiting for a check: ${ask.why}`); admins(W).forEach((a) => tell(W, a.id, 'check', r, `movo asks about ${t.t}`)); continue; } } if (Movo.copying(W, r, step)) continue; const dir = Movo.place(W, r); r.state = 'ready'; const old = W.have[t.id]; W.have[t.id] = { q: r.rel.q, size: +((old ? old.size : 0) + r.rel.size).toFixed(1), path: dir, tags: r.tags, added: W.now, seasons: t.kind === 'series' ? [...new Set([...(old ? old.seasons : []), ...(r.seasons || t.eps.map((_, i) => i + 1))])].sort((a, b) => a - b) : null, missing: [] }; if (t.kind === 'series') W.have[t.id].missing = t.eps.map((_, i) => i + 1).filter((n) => !W.have[t.id].seasons.includes(n)); (Movo.landed || []).forEach((f) => f(W, r, old)); log(W, r, 'In the library'); if (W.player && W.player.state === 'ok') Movo.wire(W, 'Jellyfin', 'POST /Library/Media/Updated', 204, 'Tells Jellyfin about the new file'); r.by.forEach((b) => tell(W, b, 'ready', r, `${t.t} is ready to watch`)); }
    } return moved;
  };

  /* ---------- Where the world can start ---------- */
  const NOW = Date.UTC(2026, 11, 27, 19, 40), ago = (m) => NOW - m * MIN, KEEP = ['knives-out', 'spirited-away', 'la-la-land', 'whiplash', 'grand-budapest', 'parasite', 'coco', 'fury-road', 'truman-show', 'before-sunrise', 'amelie', 'get-out', 'interstellar', 'her', 'little-women', 'severance', 'andor', 'bluey', 'arcane'];
  Movo.KEEP = KEEP;
  const have = () => Object.fromEntries(KEEP.map((id, i) => { const t = BY[id], part = id === 'severance'; return [id, { q: i % 4 === 0 ? '2160p' : '1080p', size: t.kind === 'series' ? 38 + i * 3 : 6 + (i * 37) % 13, path: `/media/${t.kind === 'series' ? 'Series' : 'Movies'}/${t.t.replace(/[:]/g, '')} (${t.y})`, added: ago(1440 * (3 + i * 9)), seasons: t.kind === 'series' ? (part ? [1] : t.eps.map((_, n) => n + 1)) : null, missing: part ? [2] : [] }]; }));
  Movo.haveAll = have;
  const base = () => ({ now: NOW, setup: { done: false, step: 0, skipped: [] }, server: { name: 'Home', host: 'docker', url: 'http://192.168.1.20:6686', version: '0.1.0', outside: false, backup: null }, people: [], invites: [], folders: [], indexers: [], clients: [], player: null, quality: { movies: 'tv', series: 'tv', langs: ['English', 'Hungarian'], orig: true, own: [] }, have: {}, unmatched: [], requests: [], notes: [], wire: [],
    disks: [{ at: '/media', name: 'Storage', kind: 'Hard disk', free: 1840, total: 8000 }, { at: '/ssd', name: 'Fast disk', kind: 'SSD', free: 412, total: 1000 }],
    paths: { temp: { on: false, path: '' }, done: '/media/downloads', after: 'auto', ask: 'unsure' }, mail: null, push: { on: false, show: true }, ntfy: null, outbox: [], resets: [],
    /* Nobody has signed in at OpenSubtitles yet (subtitles.js) */
    subs: { site: null, home: ['Hungarian', 'English'], own: {}, asked: {}, skip: true, forced: true, deaf: false, tell: {}, have: {}, late: {}, log: [] } });
  Movo.PEOPLE = () => [
    { id: 'nora', name: 'Nóra', email: 'nora@example.com', role: 'owner', auto: true, limit: null, via: 'movo', seen: ago(0), devices: [['iPhone', 'Now'], ['Safari on a Mac', 'Now']] },
    { id: 'aron', name: 'Áron', email: 'aron@example.com', role: 'member', auto: false, limit: { n: 5, per: 'week' }, via: 'jellyfin', seen: ago(4), devices: [['iPhone', '4 min ago']] },
    { id: 'lili', name: 'Lili', email: 'lili@example.com', role: 'member', auto: false, limit: { n: 2, per: 'week' }, via: 'movo', seen: ago(1500), devices: [['Android tablet', 'Yesterday']] },
    { id: 'mate', name: 'Máté', email: null, role: 'viewer', auto: false, limit: null, via: 'jellyfin', seen: ago(9000), devices: [['TV browser', '6 days ago']] }].map((p) => ({ ...p, picture: null })); /* nobody has chosen a picture yet */
  /* Made up, apart from Internet Archive. how: newznab and torznab are the two open standards, builtin is a site movo knows itself */
  Movo.SITES = () => [
    { id: 'archive', name: 'Internet Archive', proto: 'torrent', how: 'builtin', open: true, url: 'https://archive.org', state: 'ok', ms: 410, used: 38, max: null },
    { id: 'harbor', name: 'NZB Harbor', proto: 'usenet', how: 'newznab', url: 'https://api.nzbharbor.example', state: 'ok', ms: 180, used: 212, max: 1000 },
    { id: 'northlight', name: 'Northlight', proto: 'torrent', how: 'torznab', url: 'https://northlight.example/torznab', state: 'ok', ms: 260, used: 64, max: 300 }];
  const CLIENTS = () => [{ id: 'qbittorrent', name: 'qBittorrent', proto: 'torrent', url: 'http://192.168.1.20:8080', state: 'ok', version: '5.2', down: 14.2 }, { id: 'sabnzbd', name: 'SABnzbd', proto: 'usenet', url: 'http://192.168.1.20:8085', state: 'ok', version: '5.2', down: 0 }];
  Movo.CLIENTS = CLIENTS;
  const R = (id, title, by, min, state, o = {}) => ({ id, title, by, at: ago(min), state, pct: 0, seasons: null, quality: null, log: [{ at: ago(min), text: `${{ nora: 'Nóra', aron: 'Áron', lili: 'Lili' }[by[0]]} asked for it` }], skip: [], ...o });
  const byTorrent = (W, id) => { const l = Movo.ranked(W, id).filter((x) => x.ok); return l.find((x) => site(W, x.site).proto === 'torrent') || { ...l[0], site: 'northlight', seeds: 48 }; };
  const home = () => { const W = base(); Object.assign(W, { setup: { done: true, step: 99, skipped: [] }, people: Movo.PEOPLE(), folders: [{ id: 'm', path: '/media/Movies', kind: 'movies', free: 1840, total: 8000, ok: true, count: 15 }, { id: 's', path: '/media/Series', kind: 'series', free: 1840, total: 8000, ok: true, count: 4 }], indexers: Movo.SITES(), clients: CLIENTS(), player: { app: 'Jellyfin', url: 'http://192.168.1.20:8096', state: 'ok', libs: ['Movies', 'Series'] }, have: have(), unmatched: [{ id: 'u1', file: 'Movies/arrival.1080p.mkv', guess: ['arrival'], min: 116, size: 7.4 }, { id: 'u2', file: 'Movies/Dune/dune part.mkv', guess: ['dune', 'blade-runner-2049'], min: 155, size: 14.2 }] }); W.server.backup = ago(900); Object.assign(W, { paths: { temp: { on: true, path: '/ssd/unfinished' }, done: '/media/downloads', after: 'auto', ask: 'unsure' }, mail: { by: 'resend', key: 're_••••••••9fQ2', domain: 'movo.example.com', from: 'movo@movo.example.com', state: 'ok', used: 3 }, push: { on: true, show: true } });
    W.requests = [R('r1', 'past-lives', ['aron'], 6, 'asked'), R('r2', 'slow-horses', ['lili', 'aron'], 95, 'asked', { seasons: [1, 2] }), R('r3', 'blade-runner-2049', ['aron'], 50, 'downloading', { pct: 41 }), R('r4', 'parasite', ['aron'], 2900, 'ready')];
    const b = W.requests[2]; b.rel = byTorrent(W, b.title); b.log.push({ at: ago(48), text: 'Nóra approved it' }, { at: ago(47), text: 'Asking 3 indexers' }, { at: ago(47), text: `Picked ${b.rel.name}: ${b.rel.yes.join(', ')}` }, { at: ago(46), text: 'qBittorrent is downloading it' });
    tell(W, 'nora', 'asked', W.requests[1], 'Lili asks for Slow Horses'); tell(W, 'nora', 'asked', W.requests[0], 'Áron asks for Past Lives'); tell(W, 'aron', 'ready', W.requests[3], 'Parasite is ready to watch'); W.notes[0].read = true; W.notes.forEach((n) => { n.at = req(W, n.req).at; }); return W; };
  Movo.worlds = {
    fresh: base, home,
    trouble: () => { const W = home(); W.clients[0].state = 'down'; W.indexers[2].state = 'down'; W.indexers[2].note = 'The key was refused since this morning'; W.folders.forEach((f) => { f.free = 21; }); const [a, , b] = W.requests; a.state = 'found'; a.rel = byTorrent(W, a.title); a.stuck = { code: 'client', text: 'qBittorrent doesn\'t answer. movo keeps the release and sends it when it\'s back.' }; b.pct = 34; b.stuck = { code: 'stalled', text: 'No progress for 40 minutes. At 6 hours movo takes the next best release by itself.' }; W.requests.splice(3, 0, R('r5', 'aftersun', ['lili'], 1500, 'nothing', { stuck: { code: 'nothing', text: '7 found, none fits. movo looks again every few hours.' } })); return W; },
  };

  /* ---------- A screen ---------- */
  /* Changes only what differs, so focus, scroll and transitions survive a redraw. What has a data-k is found again by it and
     moved, so motion.js can slide it to its new place. Attributes that start with data-mo belong to motion.js */
  const key = (n) => (n.nodeType === 1 ? n.getAttribute('data-k') : null);
  function morph(a, b, same) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName || (!same && key(a) !== key(b))) { a.replaceWith(b); return; }
    if (a.nodeType !== 1) { if (a.data !== b.data) { if (Movo.motion) Movo.motion.text(a, b.data); a.data = b.data; } return; }
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !name.startsWith('data-mo')) a.removeAttribute(name); for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    if (a.nodeName === 'INPUT') { if (a.value !== b.value) a.value = b.value; return; }
    kids(a, b); if (a.nodeName === 'SELECT') a.value = b.value;
  }
  function kids(a, b) {
    const next = [...b.childNodes], want = new Set(next.map(key)), old = new Map(); for (const n of [...a.children]) { const k = key(n); if (!k) continue; if (want.has(k) && !old.has(k)) old.set(k, n); else n.remove(); }
    let at = a.firstChild;
    for (const n of next) { const k = key(n), hit = k && old.get(k);
      if (hit) { old.delete(k); let x = at; while (x && x !== hit && !key(x)) x = x.nextSibling; if (x === hit) { while (at !== hit) { const gone = at; at = at.nextSibling; gone.remove(); } at = hit.nextSibling; } else a.insertBefore(hit, at); morph(hit, n); }
      else if (!k && at && !key(at)) { const one = at; at = at.nextSibling; morph(one, n); } else a.insertBefore(n, at); }
    while (at) { const gone = at; at = at.nextSibling; gone.remove(); }
  }
  let made = 0;
  class Surface {
    constructor(el, o) { this.el = el; this.n = ++made; this.kind = o.kind; this.world = o.world; this.v = { at: o.at || 'start', p: o.p || {}, stack: [], sheet: null, ask: null, toast: null, as: o.as || null, ...(o.v || {}) }; this.f = { ...(o.f || {}) }; this.onworld = o.onworld || (() => {}); el.classList.add('mv', this.kind); if (o.pad) { this.pad = true; el.classList.add('pad'); } /* a tablet: the web app's pages, with the phone's sheets and player (pad.js) */ el.tabIndex = -1;
      el.addEventListener('click', (e) => { const t = e.target.closest('[data-do]'); if (t && el.contains(t) && !t.disabled && t.nodeName !== 'SELECT' && t.nodeName !== 'INPUT') { this.pressed = t; this.spotted(t, t.dataset.do); this.run(t.dataset.do, t); } });
      el.addEventListener('input', (e) => { const m = e.target.dataset.model; if (!m) return; this.typed = true; this.f[m] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (e.target.dataset.do) this.run(e.target.dataset.do, e.target); else this.draw(); });
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.enter) { e.preventDefault(); this.pressed = e.target; this.spotted(e.target, e.target.dataset.enter); this.run(e.target.dataset.enter, e.target); } if (e.key === 'Escape') { if (this.v.ask) this.run('no'); else if (this.v.sheet) this.run('close'); } if (e.key === 'Tab' && (this.v.sheet || this.v.ask)) { const box = [...el.querySelectorAll('[aria-modal]')].at(-1), all = [...box.querySelectorAll('button:not(:disabled),input,select,a[href]')]; if (!all.length) return; const i = all.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); all.at(-1).focus(); } else if (!e.shiftKey && i === all.length - 1) { e.preventDefault(); all[0].focus(); } } });
      el.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || !this.v.toast) return; const n = el.querySelector('.toast'), r = n && n.getBoundingClientRect(); this.hold(!!r && ((e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) || n.contains(document.activeElement))); });
      el.addEventListener('focusin', (e) => { if (e.target.closest('.toast')) this.hold(true); }); el.addEventListener('focusout', (e) => { if (e.target.closest('.toast')) this.hold(false); });
    }
    get W() { return this.world.W; } get me() { return this.W.people.find((p) => p.id === this.v.as) || null; } get admin() { return Movo.isAdmin(this.me); }
    run(cmd, el) { const [name, ...a] = cmd.split(':'), fn = Movo.acts[name]; if (!fn) { console.error('No action', name); return; } fn(this, ...a, el); this.onworld(); }
    go(at, p = {}, o = {}) { if (!o.replace && this.v.at !== at) this.v.stack.push({ at: this.v.at, p: this.v.p, top: this.top(), side: this.sides() }); this.v.at = at; this.v.p = p; this.v.sheet = null; this.scrollTo = 0; }
    root(at, p = {}) { this.v.stack = []; this.v.at = at; this.v.p = p; this.v.sheet = null; this.scrollTo = 0; }
    back() { const b = this.v.stack.pop(); if (b) { this.v.at = b.at; this.v.p = b.p; this.scrollTo = b.top; this.sideTo = b.side; } }
    open(id, p = {}) { this.from = document.activeElement; this.v.sheet = { id, p }; } close() { this.v.sheet = null; }
    ask(q) { this.from2 = document.activeElement; this.v.ask = q; } /* { title, text, ok, danger, do } */
    /* The one small message. The newest takes the place of the one before. Only one with Undo isn't pushed away: the other waits until its time is over. sign: 'check', 'download', 'clock', or 'warn' for what went wrong */
    toast(text, undo, sign = 'check') { const m = { text: text.replace(/\.$/, ''), undo, sign, from: this.spot }; if (this.v.toast && this.v.toast.undo && !undo) (this.waits = this.waits || []).push(m); else this.tell(m); }
    tell(m) { this.v.toast = m; this.left = m && Math.max(m.undo ? 6000 : 3200, m.text.length * 65); this.held = false; this.count(); }
    count() { clearTimeout(this.tt); if (!this.v.toast) return; this.since = Date.now(); this.tt = setTimeout(() => { this.tell((this.waits || []).shift() || null); this.draw(); }, this.left); }
    /* It doesn't go while the mouse or the keyboard is on it */
    hold(yes) { if (!this.v.toast || this.held === yes) return; this.held = yes; if (yes) { clearTimeout(this.tt); this.left = Math.max(1500, this.left - (Date.now() - this.since)); } else this.count(); }
    /* An error, or the answer to a check, stands where somebody pressed, until the next press. When that place is gone, it comes as a message. tone: '', 'ready', 'need' or 'fail' */
    here(text, tone = '') { const at = this.spot; if (at) this.v.here = { ...at, text, tone, on: this.v.at }; else this.toast(text, null, tone === 'fail' ? 'warn' : 'check'); }
    /* The button itself says "Copied" for two seconds */
    did(text = 'Copied') { const at = this.spot; if (!at) return; this.v.did = { ...at, text }; clearTimeout(this.dt); this.dt = setTimeout(() => { this.v.did = null; this.draw(); }, 2000); }
    spotted(el, cmd) { this.v.here = null; if (el.closest('.alert, .toasts')) return; const all = [...this.el.querySelectorAll('.page [data-do], .over [data-do]')].filter((n) => n.dataset.do === cmd); const s = this.spot = { cmd, n: Math.max(0, all.indexOf(el)), w: el.offsetWidth }, t = this.v.toast; /* the same button again takes it back itself */ if (t?.undo && t.from?.cmd === s.cmd && t.from.n === s.n) this.tell((this.waits || []).shift() || null); }
    beside(box) { const v = this.v, at = (s) => s && [...box.querySelectorAll('.page [data-do], .over [data-do]')].filter((n) => n.dataset.do === s.cmd)[s.n], h = v.here, b = at(h), d = at(v.did);
      if (d) { d.style.minWidth = `${v.did.w}px`; d.classList.add('did'); d.innerHTML = `${icon('check')}<span>${esc(v.did.text)}</span>`; }
      if (!h) return; if (!b || h.on !== v.at) { v.here = null; if (h.on === v.at || h.tone === 'fail') this.toast(h.text, null, h.tone === 'fail' ? 'warn' : 'check'); return; }
      Movo.wordsAt(b).insertAdjacentHTML('beforeend', `<p class="at-it ${h.tone}" data-k="here" role="${h.tone === 'fail' ? 'alert' : 'status'}">${icon(h.tone === 'fail' || h.tone === 'need' ? 'warn' : 'check')}<span>${esc(h.text)}</span></p>`); }
    later(ms, fn) { const W = this.W; setTimeout(() => { if (this.W !== W || !this.el.isConnected) return; fn(this); this.onworld(); }, ms); }
    top() { const s = this.el.querySelector('[data-scroll]'); return s ? s.scrollTop : 0; }
    /* Lists that scroll sideways are where you left them when you come back */
    shelves() { return [...this.el.querySelectorAll('.page [data-shelf], .page .ph-shelf > div')]; } sides() { return this.shelves().map((x) => Math.round(x.scrollLeft)); }
    view() { return Movo.views[this.kind][this.v.at]; }
    draw() {
      const view = this.view(); if (!view) { this.el.innerHTML = `<div class="empty"><h2>${esc(this.v.at)}</h2><p>This screen isn't drawn yet.</p></div>`; return; }
      const shell = view.bare ? (c, v) => `<div class="bare" data-scroll>${v.render(c)}</div>` : Movo.shell[this.kind] || Movo.shell.web, v = this.v, sh = v.sheet && Movo.sheets[v.sheet.id], had = !!this.el.querySelector('[aria-modal]'), was = document.activeElement, mo = Movo.motion && Movo.motion.before(this), lit = Movo.light && Movo.light(this, view), bare = !!view.bare;
      const box = document.createElement(this.el.nodeName); box.innerHTML = `<div class="page ${bare ? 'on-bare' : ''}" data-k="${v.at}" ${lit ? `data-lit="${lit.id}" style="${lit.css}"` : ''} ${v.sheet || v.ask ? 'inert' : ''}><i class="light" data-k="lit-${lit ? lit.id : ''}" aria-hidden="true"></i>${shell(this, view)}</div><div class="over">${sh ? this.sheet(sh, v.sheet.p) : ''}</div><div class="over">${v.ask ? this.alert(v.ask) : ''}</div><div class="toasts" aria-live="polite"></div>`; this.beside(box); if (v.toast) box.lastElementChild.innerHTML = `<div class="toast ${v.toast.sign === 'warn' ? 'fail' : ''}">${icon(v.toast.sign)}<span>${esc(v.toast.text)}</span>${v.toast.undo ? '<button data-do="undo">Undo</button>' : ''}</div>`;
      /* The frame around a page stays when only the page inside it changes. After these four come motion.js's own layers */
      const now = this.el.children; if (!now[0] || !now[0].classList.contains('page')) this.el.replaceChildren(); [...box.children].forEach((n, i) => (now[i] ? morph(now[i], n, i === 0 && now[0].classList.contains('on-bare') === bare && (!bare || key(now[0]) === key(n))) : this.el.append(n)));
      if (was !== document.activeElement && was && was.isConnected && this.el.contains(was)) was.focus({ preventScroll: true });
      /* [data-show] is the chosen one in a list that scrolls sideways: brought into view when the choice changes */
      this.el.querySelectorAll('.page [data-show]').forEach((n) => { if (this.shown === n.dataset.show && this.v.at === this.shownAt) return; this.shownAt = this.v.at; this.shown = n.dataset.show; const l = n.parentElement, x = n.offsetLeft - (l.clientWidth - n.offsetWidth) / 2; if (n.offsetLeft < l.scrollLeft || n.offsetLeft + n.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollLeft = x; });
      if (this.scrollTo !== undefined) { const s = this.el.querySelector('[data-scroll]'); if (s) s.scrollTop = this.scrollTo; delete this.scrollTo; } if (this.sideTo) { this.shelves().forEach((x, i) => { x.scrollLeft = this.sideTo[i] || 0; }); delete this.sideTo; }
      const modal = [...this.el.querySelectorAll('[aria-modal]')].at(-1); if (modal && !modal.contains(document.activeElement) && this.el.contains(document.activeElement)) (modal.querySelector('[data-first], input') || modal).focus({ preventScroll: true }); if (had && !modal && this.from && this.from.isConnected) this.from.focus({ preventScroll: true });
      if (mo) Movo.motion.after(this, mo); this.pressed = null; this.typed = false;
    }
    /* A sheet says its main action once; the web puts it at the bottom right, the phone at the top right */
    sheet(s, p) { const t = typeof s.title === 'function' ? s.title(this, p) : s.title, m = s.main && s.main(this, p), cancel = s.cancel === undefined ? (m ? 'Cancel' : 'Done') : s.cancel, ph = this.kind === 'phone';
      const wait = m && waits(m.label, m.off), main = m ? `<button class="b main ${m.danger ? 'danger' : ''} ${wait ? 'busy' : ''}" data-do="${m.do}" ${m.off ? 'disabled' : ''}>${wait ? '<i class="spin"></i>' : ''}<span>${m.label}</span></button>` : '', no = `<button class="b" data-do="close">${cancel}</button>`;
      return `<div class="dim" data-do="close"></div><div class="sheet ${s.size || 'm'}" role="dialog" aria-modal="true" aria-label="${esc(t)}" tabindex="-1" data-k="s-${s.id}">${ph ? `<i class="grab"></i><header>${no}<h2>${t}</h2>${main || '<span></span>'}</header>` : `<header><h2>${t}</h2></header>`}<div class="in">${s.render(this, p)}</div>${ph ? '' : `<footer>${no}${main}</footer>`}</div>`; }
    alert(q) { return `<div class="dim"></div><div class="alert" role="alertdialog" aria-modal="true" aria-label="${esc(q.title)}" tabindex="-1"><h2>${esc(q.title)}</h2><p>${esc(q.text)}</p><div>${`<button class="b" data-do="no" data-first>Cancel</button>`}<button class="b main ${q.danger ? 'danger' : ''}" data-do="yes">${esc(q.ok)}</button></div></div>`; }
  }
  Movo.Surface = Surface;
  /* Where the words beside a button go: its field, its row, the buttons it stands with. The main button of a sheet is under what it is about */
  Movo.wordsAt = (b) => { const s = b.closest('.sheet > :is(header, footer), .su-mid > footer'); return s ? s.parentElement.querySelector('.in, .su-in') : b.closest('.field') || b.closest('.row:not(button, a)') || b.closest('.copy, .acts, .note > div') || b.parentElement; };
  Movo.view = (on, id, o) => { Movo.views[on][id] = { id, order: 50, ...o }; }; Movo.sheet = (id, o) => { Movo.sheets[id] = { id, ...o }; }; Movo.act = (name, fn) => { if (Movo.acts[name]) console.error('Action twice:', name); Movo.acts[name] = fn; }; Movo.case = (o) => Movo.cases.push(o);
  Movo.act('go', (c, at, k, v) => c.go(at, k ? { [k]: v } : {})); Movo.act('root', (c, at) => c.root(at)); Movo.act('back', (c) => c.back()); Movo.act('close', (c) => { const p = c.v.sheet && c.v.sheet.p; /* a sheet that another one opened goes back to it. of: what that one is about */ if (p && p.up) c.open(p.up, p.of); else c.close(); }); Movo.act('open', (c, id, k, v) => c.open(id, k ? { [k]: v } : {}));
  Movo.act('no', (c) => { c.v.ask = null; }); Movo.act('yes', (c) => { const q = c.v.ask; c.v.ask = null; if (q) c.run(q.do); }); Movo.act('undo', (c) => { const t = c.v.toast; c.tell((c.waits || []).shift() || null); if (t && t.undo) t.undo(c.W); }); Movo.act('set', (c, k, v) => { c.f[k] = v; });

  /* A narrow window has room for six tabs, so what only an admin needs moves behind More */
  Movo.sheet('more', { title: 'More', cancel: 'Close', render: (c) => Movo.group(Movo.nav(c).filter((v) => v.group).map((v) => Movo.row({ icon: v.icon, title: typeof v.nav === 'string' ? v.nav : v.title, trail: v.badge && v.badge(c) ? Movo.pill('need', `${v.badge(c)} to look at`) : '', do: `root:${v.id}` }))) + Movo.group([Movo.row({ img: Movo.face(c.me), title: esc(c.me.name), sub: 'Account', do: 'open:account' })]) });

  /* ---------- The web app's frame: a sidebar, or a tab bar when there is no room for one ---------- */
  Movo.nav = (c) => Object.values(Movo.views[c.kind]).filter((v) => v.nav && (!v.roles || v.roles.includes(c.me && c.me.role))).sort((a, b) => a.order - b.order);
  Movo.shell.web = (c, view) => { const items = Movo.nav(c), here = view.under && view.under(c) || view.parent || view.id, num = (v) => (v.badge ? v.badge(c) : 0), one = (v) => { const n = num(v); return `<button class="${v.group ? 'in-more' : ''}" data-do="${v.enter || `root:${v.id}`}" ${here === v.id ? 'aria-current="page"' : ''}>${icon(v.icon)}<span>${typeof v.nav === 'string' ? v.nav : v.title}</span>${v.cap || ''}${n ? `<em aria-label="${n} waiting">${n}</em>` : ''}</button>`; }, main = items.filter((v) => !v.group), groups = [...new Set(items.map((v) => v.group).filter(Boolean))], rest = items.filter((v) => v.group).reduce((n, v) => n + num(v), 0), title = typeof view.title === 'function' ? view.title(c) : view.title;
    return `<div class="web-shell"><nav class="side" aria-label="movo">${MovoBrand}${main.map(one).join('')}${groups.map((g) => `<h2>${g}</h2>${items.filter((v) => v.group === g).map(one).join('')}`).join('')}${groups.length ? `<button class="more" data-do="open:more" ${items.some((v) => v.group && v.id === here) ? 'aria-current="page"' : ''}>${icon('more')}<span>More</span>${rest ? `<em aria-label="${rest} waiting">${rest}</em>` : ''}</button>` : `<button class="more" data-do="open:account">${icon('person')}<span>Account</span></button>`}<div class="me"><button data-do="open:account">${c.me ? Movo.face(c.me) : ''}<span>${c.me ? esc(c.me.name) : ''}</span></button></div></nav><main data-scroll tabindex="-1" data-k="${c.v.at}-${esc(c.v.p.id || '')}"><header class="topbar ${view.art ? 'art' : ''}">${c.v.stack.length ? `<button class="b round" data-do="back" aria-label="Back">${icon('back')}</button>` : ''}${view.art ? `<b class="inline" aria-hidden="true">${title}</b>` : `<h1>${title}</h1>`}<div class="tools">${view.tools ? view.tools(c) : ''}</div></header><div class="content ${view.wide ? 'wide' : ''}">${view.render(c)}</div></main></div>`; };
})();
