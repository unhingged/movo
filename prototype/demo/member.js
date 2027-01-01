/* What a person in the household sees in the browser, and the title pages everybody shares: join and sign in, Discover,
   a title, asking for it, my requests, the library, and the account sheet. The ask and account sheets also open on the phone. */
(function () {
  const M = Movo, { esc, icon, btn, group, row, note } = M, D = M.do, HERE = new URL('.', document.currentScript.src).href, DAY = 86400000;
  const POPULAR = M.POPULAR = ['shogun', 'dune', 'slow-horses', 'the-bear', 'everything-everywhere', 'only-murders', 'past-lives', 'arrival', 'interstellar', 'paddington-2', 'portrait-lady-fire', 'palm-springs', 'aftersun', 'blade-runner-2049'];
  const GENRES = [...new Set(M.titles.flatMap((t) => t.g))].sort();

  /* ---------- Words ---------- */
  const T = M.title, dur = (m) => `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`, many = M.many;
  const runs = (a) => (a.length > 2 && a.every((n, i) => !i || n === a[i - 1] + 1) ? `${a[0]} to ${a.at(-1)}` : M.list(a.map(String)));
  const seasons = (a, low) => (a && a.length ? `${low ? 's' : 'S'}eason${a.length > 1 ? 's' : ''} ${runs(a)}` : '');
  const boss = (W) => M.list(W.people.filter((p) => p.role === 'owner').map((p) => p.name)) || 'the person who runs the server';
  const day = (W, at) => { const left = (at - W.now) / DAY, o = { timeZone: 'UTC' }; return left < 1 && new Date(at).getUTCDate() === new Date(W.now).getUTCDate() ? 'later today' : left < 6.5 ? `on ${new Date(at).toLocaleDateString('en-GB', { ...o, weekday: 'long' })}` : `on ${new Date(at).toLocaleDateString('en-GB', { ...o, day: 'numeric', month: 'long' })}`; };
  const span = (p) => (p.limit && p.limit.per === 'week' ? 7 : 30) * DAY;
  /* When the next ask frees up: the oldest one that still counts leaves the window */
  const frees = (W, p) => { const l = W.requests.filter((r) => r.by[0] === p.id && r.state !== 'declined' && r.at > W.now - span(p)).map((r) => r.at).sort((a, b) => a - b); return l.length ? day(W, l[0] + span(p)) : ''; };
  const active = (W, id) => W.requests.find((r) => r.title === id && !['ready', 'declined'].includes(r.state));
  const viewer = (c) => !c.me || c.me.role === 'viewer', look = (c) => `You can look around and watch. To ask for titles, ${boss(c.W)} can make you a member.`;
  const rate = (t) => `<span class="me-rate">${icon('star')}<span>${t.r.toFixed(1)}<i class="me-sr"> out of 10</i></span></span>`;
  const facts = (t) => `<p class="me-facts"><span>${t.y}</span><span>${t.kind === 'series' ? many(t.eps.length, 'season') : dur(t.min)}</span><span>${t.g.join(', ')}</span>${t.r ? rate(t) : ''}</p>`;
  /* The server's log is written for whoever runs it. These are the same events for everybody else */
  const plain = (s) => [[/^Approved without asking/, 'No approval needed'], [/^Asking /, 'movo started looking'], [/^Picked/, 'Found a good copy'], [/none good enough/, 'Nothing good enough yet, movo keeps looking'], [/is downloading it$/, 'The download started'], [/^No progress/, 'That copy got stuck, so movo took another one'], [/download app doesn/, 'Waiting for the download app'], [/^Not enough space/, 'The disk is full'], [/^No indexer/, 'movo couldn\'t search'], [/^In the library/, 'Ready to watch']].reduce((x, [re, to]) => (re.test(s) ? to : x), s);
  const trouble = (c, r) => ({ nothing: 'No good copy is out there yet. movo looks again every few hours.', stalled: 'The download stopped moving. If that lasts, movo takes another copy by itself.', client: `The download app on the server is off. ${boss(c.W)} can see it, and movo carries on once it's back.`, space: `The disk is full. ${boss(c.W)} can see it.`, sites: `movo can't search right now. ${boss(c.W)} can see it.` }[r.stuck.code] || r.stuck.text);

  /* ---------- Pieces ---------- */
  const status = (W, id) => { const w = M.where(W, id); return `<small class="me-st ${w.tone}">${icon(w.icon)}<span>${esc(w.k === 'none' ? 'Not here yet' : w.text)}</span></small>`; };
  /* "In cinemas 14 January" in the row Coming soon, where all are films for the cinema, and "Out 14 January" anywhere else: that one may go straight to a service.
     Nobody can have it yet, so it never says "Not here yet" */
  M.cinema = (W, id, row) => { const day = M.comes(W, id); return day ? `${row ? 'In cinemas' : 'Out'} ${new Date(day).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', ...(day - W.now > 300 * DAY && { year: 'numeric' }) })}` : ''; };
  const dated = (W, id, row) => `<small>${M.cinema(W, id, row)}</small>${M.where(W, id).k === 'none' ? '' : status(W, id)}`;
  const card = (c, id, sub, row) => `<button class="card" data-k="c-${id}" data-do="go:title:id:${id}">${M.poster(id, { quiet: true })}<b>${esc(T(id).t)}</b>${sub !== undefined ? `<small>${sub}</small>` : M.comes(c.W, id) ? dated(c.W, id, row) : status(c.W, id)}</button>`;
  const shelf = (c, key, head, ids, all) => (ids.length ? `<section class="me-sec" data-k="sh-${key}"><header><h2>${head}</h2>${all ? btn('Show all', all, { c: 'plain' }) : ''}<span class="me-arrows">${btn('', `member.slide:${key}:-1`, { c: 'round', icon: 'back', label: `${head}, back` })}${btn('', `member.slide:${key}:1`, { c: 'round', icon: 'next', label: `${head}, more` })}</span></header><div class="me-shelf" data-shelf="${key}">${ids.map((id) => card(c, id, undefined, key === 'soon')).join('')}</div></section>` : '');
  const hero = (id, inner, k = '') => `<section class="me-hero ${k}" data-k="h-${id}">${inner}</section>`;
  /* The poster stands in the room. What it throws on the wall behind it is the poster itself, out of focus */
  const stand = (id) => `<div class="me-stand"><i class="me-lamp" style="background-image:url('${HERE}posters/${id}.jpg')"></i>${M.poster(id, { quiet: true })}</div>`;
  /* What leads Discover, and so lights the room: the one somebody chose, or the first */
  const leads = (c) => { const fresh = Object.entries(c.W.have).sort((a, b) => b[1].added - a[1].added).map(([id]) => id); return viewer(c) && fresh.length ? fresh.slice(0, 6) : POPULAR.slice(0, 6); };
  M.star = (c) => (leads(c).includes(c.f.star) ? c.f.star : leads(c)[0]);
  const pick = (c, model, label, items) => `<span class="me-pick"><select data-model="${model}" aria-label="${label}">${items.map(([k, t]) => `<option value="${k}" ${k === (c.f[model] || items[0][0]) ? 'selected' : ''}>${t}</option>`).join('')}</select>${icon('updown')}</span>`;
  const eye = (c) => `<button class="me-eye" data-do="member.eye" aria-label="${c.f.eye ? 'Hide the password' : 'Show the password'}">${icon(c.f.eye ? 'eyeoff' : 'eye')}</button>`;
  const secret = (c, model, label, o = {}) => M.field(c, model, label, { type: c.f.eye ? 'text' : 'password', end: eye(c), auto: 'current-password', ...o });

  /* What can be done with a title right now. One main button at most */
  function acts(c, id, o = {}) {
    const W = c.W, t = T(id), h = W.have[id], r = active(W, id), mine = r && c.me && r.by.includes(c.me.id), out = [];
    if (h) out.push(M.play.main(c, id));
    if (!viewer(c)) {
      if (!r && !h) out.push(btn(c.admin ? 'Get it' : W.requests.some((x) => x.title === id && x.state === 'declined' && x.by.includes(c.me.id)) ? 'Ask again' : 'Ask for it', `open:ask:id:${id}`, { c: 'main', icon: c.admin ? 'download' : 'plus' }));
      if (!r && h && h.missing && h.missing.length) out.push(btn(`${c.admin ? 'Get' : 'Ask for'} ${seasons(h.missing, true)}`, `open:ask:id:${id}`, { icon: 'plus' }));
      if (r && !mine && !c.admin) out.push(btn('Ask for it too', `open:ask:id:${id}`, { c: h ? '' : 'main', icon: 'plus' }));
      if (r && c.admin && M.views.web.request) out.push(btn('Open the request', `go:request:id:${r.id}`, { c: h ? '' : 'main' }));
      if (mine && ['asked', 'approved', 'searching', 'nothing'].includes(r.state)) out.push(btn('Withdraw', `member.withdraw:${r.id}`));
    }
    if (o.more) { if (out.some((b) => b.includes('b main'))) out.push(btn('', `go:title:id:${id}`, { c: 'round', icon: 'info', label: 'Read more' })); else out.unshift(btn('Read more', `go:title:id:${id}`, { c: 'main' })); }
    const why = !h && viewer(c) && !o.more ? `<p class="me-why">${look(c)}</p>` : '';
    return `${out.length ? `<div class="acts">${out.join('')}</div>` : ''}${why}`;
  }
  /* Where it is: the five frames and what happened so far */
  const story = (c, r) => `<section class="group" data-k="story"><h2>Where it is</h2><div class="rows me-story">${M.frames(r, { big: true })}${r.stuck ? `<p class="me-stuck">${icon('warn')}<span>${esc(c.admin ? r.stuck.text : trouble(c, r))}</span></p>` : ''}<ol>${[...r.log].reverse().map((l, i) => `<li data-k="l${r.log.length - i}"><span>${esc(c.admin ? l.text : plain(l.text))}</span><time>${M.ago(c.W, l.at)}</time></li>`).join('')}</ol></div></section>`;
  Object.assign(M.parts, { story, shelf, stand, acts, pick });

  /* ---------- Join and sign in ---------- */
  const door = (c, inner) => `<div class="me-door"><div class="me-wall" aria-hidden="true">${['dune', 'spirited-away', 'severance', 'amelie', 'interstellar', 'bluey', 'grand-budapest', 'parasite', 'arcane', 'her', 'coco', 'fury-road'].map((id) => M.poster(id, { quiet: true })).join('')}</div><main class="me-in" aria-label="movo">${(c.v.stack.at(-1) || {}).at === 'inbox' ? btn('Back to the inbox', 'back', { icon: 'back', c: 'me-tomail' }) : ''}${MovoBrand}${inner}</main></div>`; M.parts.door = door; M.parts.secret = secret;
  const nameTaken = (c) => { const n = (c.f.name || '').trim().toLowerCase(); return n && c.W.people.some((p) => p.name.toLowerCase() === n); };
  /* Only asked for where movo can send something. It's filled in when the invite came by email */
  const joinMail = (c) => (c.f.email ?? (c.W.invites.find((i) => i.code === c.v.p.code) || {}).mail ?? '').trim(), mailUsed = (c) => { const v = joinMail(c).toLowerCase(); return !!v && c.W.people.some((p) => (p.email || '').toLowerCase() === v); }, mailFine = (c) => !joinMail(c) || (/^[^\s@]+@([a-z0-9-]+\.)+[a-z]{2,}$/i.test(joinMail(c)) && !mailUsed(c));
  const askMail = (c) => (c.W.mail ? M.field(c, 'email', 'Email, if you like', { type: 'email', auto: 'email', value: joinMail(c), hint: 'you@example.com', enter: 'member.join', error: mailUsed(c) ? 'Somebody here already uses this address.' : joinMail(c).length > 5 && /\s|@.*@/.test(joinMail(c)) ? 'This isn\'t an email address yet.' : '', help: c.f.via === 'jellyfin' ? 'To hear when something is ready.' : 'To hear when something is ready, and to choose a new password if you forget this one.' }) : '');
  /* A phone or a tablet also gets the way into the app, and never as the main one: a page can't know whether the app is there */
  const HELD = /iPhone|iPad|iPod|Android/.test(navigator.userAgent), inApp = (c, does) => `<p class="me-inapp" role="status">${c.v.p.still ? 'Nothing happened? Then the app isn\'t on this device. You can join right here.' : 'Do you have the movo app?'} ${`<button data-do="${does}">Open in the app</button>`}</p>`;
  M.act('member.inapp', (c) => { M.wire(c.W, 'Phone', `movo://join?link=${encodeURIComponent(`${c.W.server.url}/join/#${c.v.p.code}`)}`, 'opens', 'The page hands its whole link to the app'); c.later(2000, () => { if (c.v.at === 'join') c.v.p = { ...c.v.p, still: true }; }); });
  /* The same page in a browser and in the browser of a phone */
  const joining = M.parts.joining = (c, does) => { const p = c.v.p, by = M.who(c.W, p.by || 'nora').name, jf = c.f.via === 'jellyfin', pw = c.f.pw || '', taken = nameTaken(c);
    return `<h1>${esc(by)} invites you to movo</h1><p>Find a movie or a series, ask for it, and hear when it's ready to watch.</p>${jf ? `${M.field(c, 'jname', 'Jellyfin name', { auto: 'username', enter: 'member.join' })}${secret(c, 'jpw', 'Jellyfin password', { enter: 'member.join', error: c.f.bad ? 'Jellyfin didn\'t accept this name and password. Check both and try again.' : '', help: 'Jellyfin checks it. movo doesn\'t keep it.' })}${askMail(c)}` : `${M.field(c, 'name', 'Your name', { auto: 'username', enter: 'member.join', error: taken ? 'Somebody here already has this name. Choose another one.' : '', help: 'The household sees it on your requests.' })}${secret(c, 'pw', 'Choose a password', { auto: 'new-password', enter: 'member.join', help: pw && pw.length < 8 ? `At least 8 characters, ${8 - pw.length} more to go.` : 'At least 8 characters.' })}${askMail(c)}`}
      <div class="me-foot">${btn(jf ? 'Join' : 'Create account', 'member.join', { c: 'main big wide', off: !canJoin(c) })}${btn(jf ? 'Make a movo account instead' : 'Use a Jellyfin account instead', `member.via:${jf ? '' : 'jellyfin'}`, { c: 'big wide' })}</div>${does || p.held || HELD ? inApp(c, does || 'member.inapp') : ''}`; };
  M.view('web', 'join', { title: 'Join', bare: true, render: (c) => {
    if (c.v.p.old) return door(c, `<h1>This invite has run out</h1><p>An invite link works once, for seven days. Ask whoever sent it to you for a new one.</p><div class="me-foot">${btn('Sign in instead', 'root:signin', { c: 'big wide' })}</div>`);
    return door(c, joining(c)); } });
  const canJoin = (c) => mailFine(c) && (c.f.via === 'jellyfin' ? (c.f.jname || '').trim() && c.f.jpw : (c.f.name || '').trim() && (c.f.pw || '').length >= 8 && !nameTaken(c));
  M.view('web', 'signin', { title: 'Sign in', bare: true, render: (c) => { const jf = c.f.via === 'jellyfin'; return door(c, `<h1>Sign in</h1><p>Use the name and password you have in ${jf ? 'Jellyfin' : 'movo'}.</p>${M.field(c, 'sname', c.W.mail && !jf ? 'Name or email' : 'Name', { auto: 'username', enter: 'member.signin' })}${secret(c, 'spw', 'Password', { enter: 'member.signin', error: c.f.bad ? 'This name and password don\'t match. Check both and try again.' : '' })}
      <div class="me-foot">${btn('Sign in', 'member.signin', { c: 'main big wide', off: !(c.f.sname || '').trim() || !c.f.spw })}${btn(jf ? 'Use a movo account instead' : 'Use a Jellyfin account instead', `member.via:${jf ? '' : 'jellyfin'}`, { c: 'big wide' })}${btn('Forgot the password', 'member.forgot', { c: 'plain wide' })}</div>`); } });
  /* Without email somebody has to help: the owner makes a link, or the owner helps themselves on the server */
  M.act('member.forgot', (c) => { if (c.W.mail && M.views[c.kind].forgot) { c.f.fwho = (c.f.sname || '').trim(); c.go('forgot', { step: 'who' }); } else c.open('me-forgot'); });
  M.act('member.havelink', (c) => { c.f.fcode = ''; c.go('forgot', { step: 'code' }); });
  M.sheet('me-forgot', { title: 'Forgot the password', size: 'm', cancel: 'Close', render: (c) => `<p class="me-text">movo can't send email here, so somebody gives you a link. With it you choose a new password.</p>${group([row({ icon: 'people', title: 'Ask whoever runs movo', sub: 'They can make a link for you, in movo\'s settings' })], { foot: 'If you sign in with Jellyfin, the password is changed there.' })}${M.views[c.kind].forgot ? `<div class="acts me-havelink">${btn('I have a code', 'member.havelink', { icon: 'key' })}</div>` : ''}${M.parts.ownerkey ? M.parts.ownerkey(c) : ''}` });
  M.act('member.via', (c, v) => { c.f.via = v; c.f.bad = false; }); M.act('member.eye', (c) => { c.f.eye = !c.f.eye; });
  M.act('member.join', (c) => {
    if (!canJoin(c)) return; const W = c.W, jf = c.f.via === 'jellyfin', name = (jf ? c.f.jname : c.f.name).trim(), inv = W.invites.find((i) => i.code === c.v.p.code) || {};
    if (jf) { const bad = c.f.jpw === 'wrong'; M.wire(W, 'Jellyfin', 'POST /Users/AuthenticateByName', bad ? 401 : 200, bad ? 'Jellyfin refuses the name and password' : `Checks ${name}'s name and password`); if (bad) { c.f.bad = true; return; } }
    const id = M.do.join(W, c.v.p.code, { name, email: joinMail(c), jellyfin: jf, role: c.v.p.role });
    c.f = {}; if (c.v.at === 'do-web') { c.v.p = { ...c.v.p, page: 'in', name }; return; } /* the browser of a phone */ c.v.as = id; c.root('discover'); c.toast(`You're in, ${name}`);
  });
  M.act('member.signin', (c) => {
    if (!(c.f.sname || '').trim() || !c.f.spw) return; const p = M.find(c.W, c.f.sname), ok = p && c.f.spw !== 'wrong';
    if (c.f.via === 'jellyfin') M.wire(c.W, 'Jellyfin', 'POST /Users/AuthenticateByName', ok ? 200 : 401, ok ? `Checks ${p.name}'s name and password` : 'Jellyfin refuses the name and password');
    if (!ok) { c.f.bad = true; return; } D.signedIn(c.W, p, 'This browser'); c.f = {}; c.v.as = p.id; c.root(M.isAdmin(p) && M.views.web.overview ? 'overview' : 'discover');
  });

  /* ---------- The featured titles, at the top of Discover ----------
     M.parts.featured(c, { over: (id) => text, acts: (id) => html }) draws them for the web and for a phone. Both options may be left
     out. How it is laid out follows from the width of the screen it is in: member.css says what a view has to set for it. */
  /* Wide pictures and a film's own lettering exist for these. DARK: lettering that was made for white paper */
  const WIDE = ['shogun', 'slow-horses', 'the-bear', 'only-murders', 'severance', 'andor'], DARK = ['severance'], none = new Set(), asked = new Map();
  const art = (id, k) => (WIDE.includes(id) && !none.has(`${id}-${k}`) ? `${HERE}stills/${id}-${k}.${k === 'logo' ? 'png' : 'jpg'}` : '');
  const load = (id) => asked.get(id) || asked.set(id, Promise.all(['wide', 'logo'].map((k) => { const i = new Image(); i.src = art(id, k); return i.src && i.decode().catch(() => none.add(`${id}-${k}`)); }))).get(id);
  M.parts.featured = (c, o = {}) => {
    const f = c.f, ids = leads(c), id = M.star(c), t = T(id), W = c.W, at = (f.turn || 0) % 2, logo = art(id, 'logo'), size = t.t.length > 40 ? 'longer' : t.t.length > 20 ? 'long' : ''; listen(c);
    load(id).then(() => { if (c.none !== none.size) { c.none = none.size; if (none.size) c.onworld(); } }); if (!f.stay) load(ids[(ids.indexOf(id) + 1) % ids.length]);
    const wall = (x) => (!x ? '' : art(x, 'wide') ? `<img src="${art(x, 'wide')}" alt="">` : `<i style="background-image:url('${HERE}posters/${x}.jpg')"></i>`);
    return `<section class="me-lead ${f.stay ? 'stay' : ''} ${f.leaving ? 'leaving' : ''}" aria-roledescription="carousel" aria-label="Featured"><div class="me-room" aria-hidden="true">${[0, 1].map((i) => { const x = i === at ? id : f.was; return `<div class="me-wide ${i === at ? 'on' : ''} ${x && !art(x, 'wide') ? 'soft' : ''}">${wall(x)}</div>`; }).join('')}</div>
      <div class="me-post" data-land="lead" aria-hidden="true">${art(id, 'wide') ? '' : stand(id)}</div><div class="me-say" id="lead-${c.n}" role="tabpanel" aria-live="${f.stay ? 'polite' : 'off'}" aria-label="${esc(t.t)}"><p class="me-over">${o.over ? o.over(id) : W.have[id] && viewer(c) ? 'New in the library' : 'Popular this week'}</p><h2 class="${logo ? 'me-logo' : size}">${logo ? `<span class="me-sr">${esc(t.t)}</span><img src="${logo}" alt="" class="${DARK.includes(id) ? 'dark' : ''}">` : esc(t.t)}</h2>
        <p class="me-facts"><span><span>${t.kind === 'series' ? 'Series' : 'Movie'}</span><span>${t.g.join(', ')}</span>${o.sign ? o.sign(id) : ''}</span><span><span>${t.y}</span><span>${t.kind === 'series' ? many(t.eps.length, 'season') : dur(t.min)}</span>${rate(t)}</span></p>${o.news ? o.news(id) : ''}<p class="me-sum">${esc(t.s)}</p>${o.acts ? o.acts(id) : acts(c, id, { more: true })}</div>
      ${ids.length > 1 ? `<div class="me-dots" role="tablist" aria-label="What to show here">${ids.map((x) => { const on = x === (f.next || id); return `<button role="tab" data-do="lead.show:${x}" aria-selected="${on}" aria-controls="lead-${c.n}" tabindex="${on ? 0 : -1}" aria-label="Show ${esc(T(x).t)}" ${on ? 'data-same="1"' : ''}><i><i></i></i></button>`; }).join('')}</div>` : ''}</section>`;
  };
  /* The dot answers at once. The picture follows when it is loaded and the change before it is over: first the words go, then the
     picture and the new words come. Chosen by hand, it stays */
  function turn(c, id, hand) {
    const f = c.f; if (hand) f.stay = '1'; if (id === (f.next || M.star(c))) return; f.next = id === M.star(c) && !f.leaving ? '' : id; if (!f.next) return;
    const put = () => {
      const more = f.next === id ? '' : f.next; Object.assign(f, { was: M.star(c), star: id, next: '', leaving: '', turn: (f.turn || 0) + 1 }); const n = f.turn; f.busy = Date.now() + 640; c.later(640, () => { if (f.turn === n) f.was = ''; });
      if (more) turn(c, more);
    };
    if (document.documentElement.dataset.motion === 'off') { put(); return; }
    load(id).then(() => c.later(Math.max(0, (f.busy || 0) - Date.now()), () => { if (f.next !== id || f.leaving) return; f.leaving = '1'; c.later(160, put); }));
  }
  M.act('lead.show', (c, id) => turn(c, id, true));
  /* The bar of the dot that is on is also the clock: when it is full, the next one comes. member.css stops it */
  function listen(c) {
    if (c.leads) return; c.leads = true; const el = c.el, step = (by, hand) => { const ids = leads(c), id = ids[(ids.indexOf(c.f.next || M.star(c)) + by + ids.length) % ids.length]; turn(c, id, hand); c.onworld(); return ids.indexOf(id); }; let from = null;
    el.addEventListener('animationend', (e) => { if (e.animationName === 'me-time') step(1); });
    el.addEventListener('keydown', (e) => { const box = e.target.closest('.me-dots'), by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!box || !by) return; e.preventDefault(); box.children[step(by, true)].focus(); });
    el.addEventListener('pointerdown', (e) => { from = e.pointerType === 'touch' && e.target.closest('.me-lead') ? e : null; });
    el.addEventListener('pointerup', (e) => { const x = from && e.clientX - from.clientX, y = from && e.clientY - from.clientY; if (from && Math.abs(x) > 44 && Math.abs(x) > Math.abs(y) * 1.5) step(x < 0 ? 1 : -1, true); from = null; });
    el.addEventListener('scroll', (e) => { const l = e.target.querySelector('.me-lead'); if (l) l.setAttribute('data-mo-at', e.target.scrollTop > l.offsetHeight - 150 ? 'past' : e.target.scrollTop > 8 ? 'on' : ''); }, true);
  }
  document.addEventListener('visibilitychange', () => document.documentElement.toggleAttribute('data-mo-away', document.hidden));

  /* ---------- Filters. by: { kind, genre, year, rating, language, service }, all of them words, and empty for any. The phone can use the same ---------- */
  const YEARS = (W) => { const y = new Date(W.now).getUTCFullYear(), l = [[String(y), String(y)], [String(y - 1), String(y - 1)]]; for (let d = Math.floor(y / 10) * 10; d >= 1980; d -= 10) l.push([`${d}s`, `${d}s`]); return [...l, ['older', 'Before 1980']]; }, RATINGS = ['6', '7', '8'].map((n) => [n, `${n} or better`]), KINDS = [['movie', 'Movies'], ['series', 'Series']];
  const inYear = (t, y) => (y === 'older' ? t.y < 1980 : y.endsWith('s') ? Math.floor(t.y / 10) * 10 === parseInt(y, 10) : String(t.y) === y), rank = (t) => POPULAR.indexOf(t.id) + 1 || 99;
  M.filters = {
    years: YEARS, ratings: RATINGS, kinds: KINDS, languages: window.MovoLanguages, services: window.MovoServices, country: 'Hungary',
    /* What somebody chose, as words to show and to take away again */
    chosen: (by) => [['genre', by.genre], ['kind', (KINDS.find(([k]) => k === by.kind) || [])[1]], ['year', by.year === 'older' ? 'Before 1980' : by.year], ['rating', by.rating && `${by.rating} or better`], ['language', by.language], ['service', by.service && `On ${by.service}`]].filter(([, t]) => t),
    /* The best rated of a genre. With anything else that would hide what few people rated, so then the most popular come first */
    best: (by) => !!(by.genre || by.rating) && !by.year && !by.language && !by.service,
    find: (by) => M.titles.filter((t) => (!by.kind || t.kind === by.kind) && (!by.genre || t.g.includes(by.genre)) && (!by.year || inYear(t, by.year)) && (!by.rating || t.r >= +by.rating) && (!by.language || t.lang === by.language) && (!by.service || t.on.includes(by.service))).sort((a, b) => (M.filters.best(by) ? b.r - a.r || a.kind.localeCompare(b.kind) : 0) || rank(a) - rank(b)),
  };
  const F = M.filters, KEYS = { genre: 'genre', kind: 'f_kind', year: 'f_year', rating: 'f_rating', language: 'f_language', service: 'f_service' }, by = (c) => Object.fromEntries(Object.entries(KEYS).map(([k, m]) => [k, c.f[m] || ''])), more = (c) => F.chosen({ ...by(c), genre: '' });
  const opts = (c, k, label, items) => `<section class="me-by" data-k="by-${k}"><h3>${label}</h3><div class="me-opts" role="group" aria-label="${label}">${[['', 'Any'], ...items].map(([v, t]) => `<button class="me-opt" data-do="set:${KEYS[k]}:${v}" aria-pressed="${v === (c.f[KEYS[k]] || '')}">${t}</button>`).join('')}</div></section>`;
  M.sheet('me-filters', { title: 'Filters', size: 'near', main: (c) => { const n = F.find(by(c)).length; return { label: !F.chosen(by(c)).length ? 'Done' : n ? `Show ${many(n, 'title')}` : 'Nothing fits', do: 'close', off: !!F.chosen(by(c)).length && !n }; }, cancel: 'Close', render: (c) =>
    `<div class="me-by-top">${M.seg('Movies or series', [['', 'All'], ...KINDS], c.f.f_kind || '', 'set:f_kind')}${btn('Clear', 'member.unfilter:all', { c: 'plain', label: 'Clear all filters', off: !F.chosen(by(c)).length })}</div>${opts(c, 'year', 'Year', YEARS(c.W))}${opts(c, 'rating', 'Rating', RATINGS)}
    <section class="me-by line"><h3>Language</h3>${pick(c, 'f_language', 'The language it was made in', [['', 'Any'], ...F.languages.map((l) => [l, l])])}</section>${opts(c, 'service', 'Streaming on', F.services.map((s) => [s, s]))}<p class="me-by-foot">What they have in ${F.country}, from JustWatch.</p>` });
  M.act('member.unfilter', (c, k) => { const chips = [...c.el.querySelectorAll('.me-chip')], i = chips.indexOf(document.activeElement); for (const [x, m] of Object.entries(KEYS)) if (k === 'all' || k === x) c.f[m] = ''; if (!c.v.sheet) setTimeout(() => { const l = c.el.querySelectorAll('.me-chip'), n = l[Math.min(i < 0 ? 0 : i, l.length - 1)] || c.el.querySelector('.me-filter'); if (n) n.focus({ preventScroll: true }); }, 0); });
  const filtered = (c) => { const w = by(c), chips = more(c).length ? F.chosen(w) : [], l = F.find(w), order = F.best(w) ? 'best rated first' : 'most popular first';
    return `<section class="me-sec">${chips.length ? `<div class="me-chips" role="group" aria-label="Chosen filters">${chips.map(([k, t]) => `<button class="me-chip" data-k="f-${k}" data-do="member.unfilter:${k}" aria-label="Remove ${esc(t)}"><span>${esc(t)}</span>${icon('close')}</button>`).join('')}${btn('Clear all', 'member.unfilter:all', { c: 'plain' })}</div>` : ''}${l.length ? `<header><h2>${chips.length ? many(l.length, 'title') : w.genre}</h2><span class="soft" role="status">${chips.length ? order.replace(/^./, (x) => x.toUpperCase()) : `${many(l.length, 'title')}, ${order}`}</span></header><div class="shelf">${l.map((t) => card(c, t.id)).join('')}</div>` : M.empty('filter', 'Nothing fits these filters', 'Take one away, or show everything.', btn('Show everything', 'member.unfilter:all'), 'strip')}</section>`; };

  /* ---------- Discover ---------- */
  /* No title is in two rows. The library and what is coming soon keep theirs, and after them the row that comes first. A row with fewer than four titles of its own isn't worth one */
  M.rows = (c, up = leads(c)) => { /* up: what stands over the rows already */
    const W = c.W, fresh = Object.entries(W.have).sort((a, b) => b[1].added - a[1].added).map(([id]) => id).slice(0, 12), soon = M.soon.filter((t) => M.comes(W, t.id) && !W.have[t.id]).sort((a, b) => a.out.localeCompare(b.out)).map((t) => t.id), had = new Set([...up, ...fresh, ...soon]);
    const own = (l) => { const x = l.filter((id) => !had.has(id)); if (x.length < 4) return []; x.forEach((id) => had.add(id)); return x; }, liked = (kind) => M.titles.filter((t) => t.kind === kind).sort((a, b) => rank(a) - rank(b)).map((t) => t.id), pop = own(POPULAR), movies = own(liked('movie')), series = own(liked('series'));
    return [['pop', 'Popular now', pop], ['new', 'New in the library', fresh, 'root:library'], ['soon', 'Coming soon', soon], ['movies', 'Popular movies', movies], ['series', 'Series', series]].filter(([, , l]) => l.length);
  };
  M.view('web', 'discover', { title: 'Discover', nav: true, icon: 'discover', order: 10, wide: true, light: (c) => (F.chosen(by(c)).length ? null : [M.star(c), .95]), /* a list has no title that leads it, so it has no light */ tools: (c) => { const n = more(c).length; return `${pick(c, 'genre', 'Genre', [['', 'All genres'], ...GENRES.map((g) => [g, g])])}<button class="me-pick me-filter" data-do="open:me-filters" aria-haspopup="dialog" aria-label="Filters${n ? `, ${n} chosen` : ''}">${icon('filter')}<span>Filters</span>${n ? `<em>${n}</em>` : ''}</button>${M.parts.entry()}`; }, render: (c) => {
    const W = c.W; if (F.chosen(by(c)).length) return filtered(c);
    const way = W.requests.filter((r) => c.me && r.by.includes(c.me.id) && !['ready', 'declined'].includes(r.state)).sort((a, b) => b.at - a.at); /* what was asked for last stands first */
    return M.parts.featured(c) + M.play.carry(c)
      + (way.length ? `<section class="me-sec" data-k="way"><header><h2>On its way</h2>${c.me.role === 'member' ? btn('My requests', 'root:mine', { c: 'plain' }) : ''}</header><div class="me-ways">${way.map((r) => `<button class="me-way" data-k="${r.id}" data-do="go:title:id:${r.title}">${M.poster(r.title, { c: 'm', quiet: true })}<span><b>${esc(T(r.title).t)}</b><small>${r.seasons ? seasons(r.seasons) : T(r.title).y}</small>${M.frames(r)}<small class="me-st ${M.say(r).tone}">${icon(M.say(r).icon)}<span>${esc(M.say(r).text)}</span></small></span></button>`).join('')}</div></section>` : '')
      + M.rows(c).map((r) => shelf(c, ...r)).join(''); } });
  M.act('member.slide', (c, key, way) => { const s = c.el.querySelector(`[data-shelf="${key}"]`); if (!s) return; const end = s.scrollWidth - s.clientWidth, at = s.scrollLeft, to = way < 0 ? (at < 4 ? end : at - s.clientWidth * .8) : (at > end - 4 ? 0 : at + s.clientWidth * .8); /* past an end it goes round, so an arrow always does something */ s.scrollTo({ left: to, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });

  /* ---------- A title ---------- */
  M.view('web', 'title', { title: (c) => esc((T(c.v.p.id) || {}).t || 'Title'), parent: 'discover', art: true, wide: true, render: (c) => {
    const W = c.W, id = c.v.p.id, t = T(id); if (!t) return M.empty('film', 'This title is gone', 'It may have been removed from the movie database.', btn('Go to Discover', 'root:discover', { c: 'main' }));
    const h = W.have[id], r = active(W, id), last = W.requests.find((x) => x.title === id && c.me && x.by.includes(c.me.id)), no = !r && !h && last && last.state === 'declined' ? last : null, w = M.where(W, id), show = r || (last && last.state === 'ready' && h ? last : null), others = r && c.me ? r.by.filter((x) => x !== c.me.id).map((x) => M.who(W, x).name) : [];
    return hero(id, `${stand(id)}<div class="me-say"><h1>${esc(t.t)}</h1>${facts(t)}<p class="me-sum">${esc(t.s)}</p><dl><div><dt>${t.kind === 'series' ? 'Created by' : 'Directed by'}</dt><dd>${esc(t.by)}</dd></div><div><dt>With</dt><dd>${esc(t.cast)}</dd></div></dl>${w.k === 'none' ? '' : `<p class="me-now">${M.pill(w.tone, w.text, w.icon)}${others.length ? `<span>${esc(M.list(others))} asked for it${r.by.includes(c.me.id) ? ' too' : ''}</span>` : ''}</p>`}${acts(c, id)}</div>`) + '<div class="me-below">'
      + (no ? note('fail', 'This was declined', no.why ? `${esc(boss(W))} wrote: ${esc(no.why)}` : `No reason was given. ${esc(boss(W))} can tell you more.`) : '') + (show ? story(c, show) : '')
      + (t.kind === 'series' ? group(t.eps.map((n, i) => { const s = i + 1, here = h && h.seasons.includes(s), on = r && (!r.seasons || r.seasons.includes(s)), x = on && !here ? M.say(r) : null; return row({ title: `Season ${s}`, sub: many(n, 'episode'), trail: here ? M.pill('ready', 'In the library', 'check') : x ? M.pill(x.tone, x.text, x.icon) : '<span class="me-none">Not here yet</span>' }); }), { head: 'Seasons' }) : '')
      + (h && c.admin ? group([row({ title: 'Quality', trail: h.q === '2160p' ? '4K' : h.q }), row({ title: 'Size', trail: M.gb(h.size) }), row({ title: 'Folder', sub: M.code(h.path) }), row({ title: 'Added', trail: M.ago(W, h.added) })], { head: 'The files', foot: 'Only people who run movo see this.' }) + `<div class="acts">${btn('Remove from the library', `member.remove:${id}`, { c: 'danger', icon: 'trash' })}</div>` : '') + '</div>'; } });
  M.act('member.watch', (c, id) => { M.wire(c.W, 'Jellyfin', '/web/#/details?id=…', 'open', `Opens ${T(id).t} in Jellyfin's own web app`); c.toast(`Jellyfin opens here with ${T(id).t}`); });
  M.act('member.remove', (c, id) => { const h = c.W.have[id]; c.ask({ title: `Remove ${T(id).t}?`, text: `This deletes ${M.gb(h.size)} from the disk. It can't be undone, but anyone can ask for it again.`, ok: 'Remove', danger: true, do: `member.removed:${id}` }); });
  M.act('member.removed', (c, id) => { const W = c.W, h = W.have[id], f = W.folders.find((x) => h.path.startsWith(x.path)); delete W.have[id]; if (f) { f.free += h.size; f.count -= 1; } M.wire(W, 'Disk', `delete  ${h.path}/`, 'ok', 'Deletes the folder of this title and nothing else'); c.toast(`${T(id).t} was removed`); });
  M.act('member.withdraw', (c, rid) => {
    const W = c.W, r = M.req(W, rid), me = c.me.id; if (!r) return; const t = T(r.title).t;
    if (r.by.length > 1) { const at = r.by.indexOf(me); r.by.splice(at, 1); r.log.push({ at: W.now, text: `${c.me.name} doesn't need it any more` }); c.toast(`You left the request for ${t}`, () => { r.by.splice(at, 0, me); r.log.pop(); }); return; }
    const i = W.requests.indexOf(r), notes = [...W.notes]; D.cancel(W, rid); c.toast(`${t} was withdrawn`, () => { W.requests.splice(i, 0, r); W.notes = notes; });
  });

  /* ---------- Asking ---------- */
  const open = (W, id) => { const t = T(id), h = W.have[id], r = active(W, id); return t.eps.map((_, i) => i + 1).filter((s) => !(h && h.seasons.includes(s)) && !(r && (r.seasons || []).includes(s))); };
  const chosen = (c, id) => (c.f.se && c.f.se.id === id ? c.f.se.on : open(c.W, id));
  const askable = (c, id) => { const W = c.W, r = active(W, id), mine = r && r.by.includes(c.me.id); return { r, mine, join: r && !mine, none: !r && !M.left(W, c.me), all: T(id).kind === 'series' && !open(W, id).length && !(r && !mine) }; };
  M.sheet('ask', { size: 'm', title: (c, p) => (c.admin ? 'Get it' : 'Ask for it'), main: (c, { id }) => { if (viewer(c)) return null; const a = askable(c, id); if (a.none || a.mine || a.all) return null; return { label: a.join ? 'Join' : c.admin ? 'Get it' : 'Ask', do: `member.ask:${id}`, off: T(id).kind === 'series' && !a.join && !chosen(c, id).length }; }, render: (c, { id }) => {
    const W = c.W, t = T(id), a = viewer(c) ? {} : askable(c, id), series = t.kind === 'series', on = series ? chosen(c, id) : [], can = series ? open(W, id) : [], h = W.have[id], left = c.me && !viewer(c) ? M.left(W, c.me) : 0, names = a.r ? M.list(a.r.by.filter((x) => x !== c.me.id).map((x) => esc(M.who(W, x).name))) : '';
    const top = `<div class="me-ask">${M.poster(id, { c: 'm', quiet: true })}<div><b>${esc(t.t)}</b>${facts(t)}</div></div>`;
    if (viewer(c)) return top + note('run', 'You can watch, but not ask', look(c));
    if (a.mine) return top + note(M.say(a.r).tone, 'You already asked for this', `${esc(M.say(a.r).text)}. You hear when it's ready.`);
    if (a.all) return top + note('ready', 'Every season is here', 'There is nothing left to ask for.');
    if (a.none) return top + note('need', `No requests left this ${c.me.limit.per}`, `You can ask for ${c.me.limit.n} titles a ${c.me.limit.per}. The next one frees up ${frees(W, c.me)}. You can still join a request somebody else made.`);
    const list = series ? `<section class="group me-seasons"><header><h2>Seasons</h2>${can.length > 1 ? btn(on.length === can.length ? 'Choose none' : 'Choose all', `member.seasons:${id}:${on.length === can.length ? 'none' : 'all'}`, { c: 'plain' }) : ''}</header><div class="rows">${t.eps.map((n, i) => { const s = i + 1, here = h && h.seasons.includes(s), asked = a.r && (a.r.seasons || []).includes(s), off = here || asked, tick = off || on.includes(s); return `<button class="row" data-k="s${s}" role="checkbox" aria-checked="${tick}" ${off ? 'disabled' : ''} data-do="member.season:${id}:${s}"><span class="me-tick ${tick ? 'on' : ''}">${tick ? icon('check') : ''}</span><span class="body"><b>Season ${s}</b><small>${many(n, 'episode')}</small></span>${here ? M.pill('ready', 'Already here') : asked ? M.pill('off', 'Asked for') : ''}</button>`; }).join('')}</div></section>` : '';
    const day = M.comes(W, id), qs = M.qualities(W), usual = M.qualityOf(W, id);
    const text = a.join ? `${names} already asked for ${series ? 'some of this' : 'this'}. Join, and you both hear when it's ready. ${c.me.limit ? 'Joining doesn\'t use up a request.' : ''}` : day ? `It comes out ${M.on(W, day)}. ${c.admin || c.me.auto ? 'movo gets it then and tells you.' : `${esc(boss(W))} decides, and movo gets it then.`}` : c.admin || c.me.auto ? `No approval needed. movo starts looking right away and tells you when it's ready.` : `${esc(boss(W))} gets a message and decides. You hear back either way.`;
    const count = !a.join && left !== Infinity ? ` ${series ? 'This counts as one request, however many seasons. ' : ''}You have ${left} of ${c.me.limit.n} requests left this ${c.me.limit.per}.` : '';
    return `${top}<p class="me-text">${text}${count}</p>${list}${c.admin && !a.join ? M.field(c, 'askq', 'Quality', { value: usual, options: Object.entries(qs).map(([k, q]) => [k, q.name]), help: qs[c.f.askq || usual].say }) : ''}`; } });
  M.act('member.season', (c, id, s) => { const on = [...chosen(c, id)], n = +s, i = on.indexOf(n); if (i >= 0) on.splice(i, 1); else on.push(n); c.f.se = { id, on: on.sort((a, b) => a - b) }; });
  M.act('member.seasons', (c, id, all) => { c.f.se = { id, on: all === 'all' ? open(c.W, id) : [] }; });
  M.act('member.ask', (c, id) => {
    const W = c.W, a = askable(c, id), t = T(id), was = a.r && a.r.seasons ? [...a.r.seasons] : null, me = c.me, series = t.kind === 'series', on = series ? chosen(c, id) : null, r = D.ask(W, me.id, id, { seasons: series && on.length ? on : null, quality: c.admin ? c.f.askq || null : null }); delete c.f.se; delete c.f.askq; c.close(); if (!r) return;
    if (a.join) c.toast(`You joined the request for ${t.t}`, () => { r.by = r.by.filter((x) => x !== me.id); r.seasons = was; r.log.pop(); }); else c.toast(r.state === 'asked' ? `${boss(W)} hears about ${t.t}` : M.comes(W, id) ? `movo waits for ${t.t}` : `movo is looking for ${t.t}`, () => D.cancel(W, r.id));
  });

  /* ---------- My requests ---------- */
  M.view('web', 'mine', { title: 'My requests', nav: true, icon: 'requests', order: 20, roles: ['member'], render: (c) => {
    const W = c.W, all = W.requests.filter((r) => r.by.includes(c.me.id)), pickd = (f) => all.filter(f), sub = (r) => { const o = r.by.filter((x) => x !== c.me.id).map((x) => esc(M.who(W, x).name)); return [r.seasons ? seasons(r.seasons) : '', o.length ? `with ${M.list(o)}` : '', M.ago(W, r.at).toLowerCase()].filter(Boolean).join(', ').replace(/^./, (x) => x.toUpperCase()); };
    if (!all.length) return M.empty('requests', 'Nothing asked for yet', 'Find a movie or a series and ask for it. It shows up here, with how far it is.', btn('Find something', 'root:discover', { c: 'main' }), 'room');
    const img = (r) => M.poster(r.title, { c: 's', quiet: true }), line = (r, trail) => row({ img: img(r), title: esc(T(r.title).t), sub: sub(r), trail, do: `go:title:id:${r.title}`, c: 'me-req' });
    const wait = pickd((r) => r.state === 'asked'), way = pickd((r) => !['asked', 'ready', 'declined'].includes(r.state)), done = pickd((r) => r.state === 'ready' && W.have[r.title]), no = pickd((r) => r.state === 'declined'), left = M.left(W, c.me);
    return (wait.length ? group(wait.map((r) => `<div class="row me-req" data-k="${r.id}"><button class="me-open" data-do="go:title:id:${r.title}">${img(r)}<span class="body"><b>${esc(T(r.title).t)}</b><small>${sub(r)}</small></span></button><span class="trail">${M.frames(r)}${btn('Withdraw', `member.withdraw:${r.id}`, { label: `Withdraw ${T(r.title).t}` })}</span></div>`), { head: 'Waiting for approval' }) : '')
      + (way.length ? group(way.map((r) => line(r, M.frames(r) + M.status(r))), { head: 'On its way' }) : '') + (done.length ? group(done.map((r) => line(r, M.pill('ready', 'Ready to watch', 'play'))), { head: 'Ready' }) : '')
      + (no.length ? group(no.map((r) => row({ img: img(r), title: esc(T(r.title).t), sub: r.why ? `${esc(boss(W))}: ${esc(r.why)}` : 'No reason was given', trail: M.pill('fail', 'Declined', 'close'), do: `go:title:id:${r.title}`, c: 'me-req' })), { head: 'Declined' }) : '')
      + (c.me.limit ? `<p class="me-text">${left ? `You have ${left} of ${c.me.limit.n} requests left this ${c.me.limit.per}.` : `No requests left this ${c.me.limit.per}. The next one frees up ${frees(W, c.me)}.`}</p>` : ''); } });

  /* ---------- Library ---------- */
  M.view('web', 'library', { title: 'Library', nav: true, icon: 'library', order: 30, wide: true, tools: (c) => (Object.keys(c.W.have).length ? `${M.parts.look(c)}${pick(c, 'lgenre', 'Genre', [['', 'All genres'], ...GENRES.map((g) => [g, g])])}${pick(c, 'sort', 'Sort by', [['new', (c.f.lq || '').trim() ? 'Best match first' : 'Newest first'], ['az', 'A to Z'], ['year', 'By year'], ...(c.admin ? [['size', 'Largest first']] : [])])}` : ''), render: (c) => {
    const W = c.W, all = Object.keys(W.have), k = c.f.kind || 'all', g = c.f.lgenre, s = c.f.sort || 'new', gap = (id) => (W.have[id].missing || []).length > 0, lack = M.parts.subsLack(c), mute = !!lack && c.f.lsubs === '1'; /* subtitles.js. null until somebody signed in there */ if (!all.length) return M.empty('library', 'Nothing in the library yet', c.admin ? 'movo shows what it finds in your folders, and everything it adds later.' : 'What the household asks for shows up here once it\'s ready.', btn('Go to Discover', 'root:discover', { c: 'main' }), 'grey');
    const q = (c.f.lq || '').trim(), hits = q && M.search.find(W, q, { in: 'library' }), order = hits && hits.titles.map((t) => t.id), ids = (order || all).filter((id) => (k === 'all' || (k === 'gaps' ? gap(id) : T(id).kind === k)) && (!mute || lack.includes(id)) && (!g || T(id).g.includes(g))).sort((a, b) => (order && !c.f.sort ? 0 : { new: W.have[b].added - W.have[a].added, az: T(a).t.replace(/^The /, '').localeCompare(T(b).t.replace(/^The /, '')), year: T(b).y - T(a).y, size: W.have[b].size - W.have[a].size }[s])), unsure = c.admin ? W.unmatched : [];
    return `<div class="me-lib">${M.seg('Show', [['all', 'All'], ['movie', 'Movies'], ['series', 'Series'], ['gaps', 'Not complete']], k, 'set:kind')}${M.parts.subsChip(c)}<span class="soft" role="status">${many(ids.length, 'title')}${s === 'size' ? `, ${M.gb(ids.reduce((n, id) => n + W.have[id].size, 0))}` : ''}${hits && hits.instead && ids.length ? `. Showing results for <b>${esc(hits.instead)}</b>` : ''}</span></div>`
      + (unsure.length ? M.asksRow(W) : '')
      + (ids.length ? `<div class="shelf">${ids.map((id) => { const h = W.have[id]; return card(c, id, mute ? M.parts.subsWhy(c, id) : gap(id) ? `${seasons(h.seasons)} here, ${h.missing.length} missing` : `${T(id).y}, ${s === 'size' ? M.gb(h.size) : h.q === '2160p' ? '4K' : h.q}`); }).join('')}</div>${mute ? M.parts.subsNote(c) : ''}` : q && k === 'all' && !g ? M.empty('search', `Nothing here matches "${esc(q)}"`, 'It isn\'t in the library. Search everywhere, and you can ask for it.', btn('Search everywhere', 'member.everywhere', { c: 'main', icon: 'search' }), 'strip') : M.empty('filter', 'Nothing fits these filters', k === 'gaps' ? 'Every series in this selection is complete.' : mute ? 'Every title in this selection has its subtitles.' : 'Try another genre, or show everything.', btn('Show everything', 'member.all'), 'strip')); } });
  M.act('member.all', (c) => { c.f.kind = 'all'; c.f.lgenre = ''; c.f.lq = ''; delete c.f.lsubs; });

  /* ---------- Account ---------- */
  const ROLE = { owner: 'Runs this server', admin: 'Helps run this server', member: 'Can ask and watch', viewer: 'Can look around and watch' };
  M.sheet('account', { title: 'Account', size: 'm', render: (c) => { const p = c.me; if (!p) return note('run', 'Nobody is signed in', '');
    const role = `${ROLE[p.role]}${p.via === 'jellyfin' ? ', signs in with Jellyfin' : ''}`, own = M.picture.can(p);
    return `${own ? `<div class="av-me">${M.parts.pictureFace(c, 'av.open:account')}<b>${esc(p.name)}</b><p>${role}</p></div>` : ''}${group([own ? M.parts.pictureRow(c, 'av.open:account') : row({ img: M.face(p), title: esc(p.name), sub: role }), p.via === 'jellyfin' ? '' : row({ icon: 'key', title: 'Change password', do: 'open:me-password' }), row({ icon: 'bell', title: 'What reaches me', sub: 'By phone, by email or not at all', do: 'open:no-mine' }), c.kind === 'phone' ? '' : row({ icon: 'phone', title: 'Sign in on your phone', sub: 'With a code to scan', do: 'open:do-phone' })])}`
      + group(p.devices.map(([d, at], i) => row({ icon: /\bTV\b/.test(d) ? 'tv' : /iPhone|phone|tablet/i.test(d) ? 'phone' : 'mac', title: esc(d), sub: at === 'Now' ? 'In use now' : `Last used ${esc(at[0].toLowerCase() + at.slice(1))}`, trail: btn('Sign out', `member.device:${i}`, { label: `Sign out ${d}` }) })), { head: 'Signed in on' }) + `<div class="acts me-out">${btn(c.pad ? 'Sign out on this iPad' : c.kind === 'phone' ? 'Sign out on this phone' : 'Sign out here', 'member.signout', { icon: 'signout' })}</div>`; } });
  M.act('member.device', (c, i) => { const p = c.me, d = p.devices.splice(+i, 1)[0]; c.toast(`${d[0]} is signed out`, () => p.devices.splice(+i, 0, d)); });
  M.act('member.signout', (c) => { c.v.as = null; c.f = {}; c.close(); const v = M.views[c.kind]; c.root(v.signin ? 'signin' : (Object.values(v).find((x) => x.bare) || { id: 'discover' }).id); });
  M.sheet('me-password', { title: 'Change password', size: 's', main: (c) => ({ label: 'Save', do: 'member.password', off: !c.f.old || (c.f.npw || '').length < 8 }), render: (c) => `${secret(c, 'old', 'Current password', { error: c.f.bad ? 'This isn\'t the current password. Try again.' : '' })}${secret(c, 'npw', 'New password', { auto: 'new-password', help: 'At least 8 characters. Your other devices are signed out.' })}` });
  M.act('member.password', (c) => { if (c.f.old === 'wrong') { c.f.bad = true; return; } c.me.devices = c.me.devices.filter((d) => d[1] === 'Now').slice(0, 1); c.f.old = c.f.npw = ''; c.f.bad = false; c.close(); c.toast('The password is changed'); });

  /* ---------- Use cases ---------- */
  const from = (at = 'discover') => ({ stack: [{ at, p: {}, top: 0 }] }), web = (as, at, p, v) => [{ kind: 'web', as, at, p, v }], back = (W, r, days) => { if (r) r.at -= days * DAY; };
  M.case({ id: 'me-join', group: 'First run', title: 'Join with an invite', say: 'Somebody opens the link Nóra sent. Fill in a name and a password, or use a Jellyfin account.', world: 'home', screens: web(null, 'join', { by: 'nora', code: 'K7M4' }) });
  M.case({ id: 'me-ask', group: 'Everyday', title: 'Ask for a movie', say: 'Áron looks for something to watch. Go to Dune with the second dot and ask for it, or search for anything else.', world: 'home', screens: web('aron', 'discover') });
  M.case({ id: 'me-filter', group: 'Find something', title: 'Narrow Discover down', say: 'Lili wants a series from the 2020s that is on Disney+. Press Filters. What is chosen stays on the page, and one press takes it away.', world: 'home', screens: web('lili', 'discover') });
  M.case({ id: 'me-soon', group: 'Find something', title: 'Ask for a film that isn\'t out yet', say: 'Coming soon says when each film is in the cinema. Ask for Night Ferry: movo waits for that day, and gets it then.', world: 'home', before: (W) => { W.people[1].auto = true; }, screens: [{ kind: 'web', as: 'aron', at: 'discover', v: { mark: '[data-k="sh-soon"]' } }] });
  M.case({ id: 'me-seasons', group: 'Everyday', title: 'Ask for two seasons of a series', say: 'Ask for The Bear, but only the first two seasons.', world: 'home', screens: web('aron', 'title', { id: 'the-bear' }, from()) });
  M.case({ id: 'me-arrive', group: 'Everyday', title: 'Ask, and watch it arrive', say: 'Nóra lets Áron skip approval here. Ask for it and watch the five frames fill.', world: 'home', before: (W) => { W.people[1].auto = true; }, screens: web('aron', 'title', { id: 'everything-everywhere' }, from()) });
  M.case({ id: 'me-too', group: 'Everyday', title: 'Ask for what somebody already asked for', say: 'Áron asked for Past Lives first. Lili joins, and both hear when it\'s ready.', world: 'home', screens: web('lili', 'title', { id: 'past-lives' }, from()) });
  M.case({ id: 'me-limit', group: 'Everyday', title: 'Run out of requests for the week', say: 'Lili has two requests a week and used both. Try to ask for Dune.', world: 'home', before: (W) => back(W, D.ask(W, 'lili', 'palm-springs'), 4), screens: web('lili', 'title', { id: 'dune' }, from()) });
  M.case({ id: 'me-declined', group: 'Everyday', title: 'See why a request was declined', say: 'Nóra said no to Past Lives and wrote why. Open it to ask again.', world: 'home', before: (W) => D.decline(W, 'nora', 'r1', 'We have it on disc, on the shelf by the TV'), screens: web('aron', 'mine') });
  M.case({ id: 'me-viewer', group: 'Everyday', title: 'Look around without asking', say: 'Máté is a viewer: browse and watch, but not ask.', world: 'home', screens: web('mate', 'discover') });
  M.case({ id: 'me-signin', group: 'Everyday', title: 'Sign in on another computer', say: 'Use the name Áron and any password. Type "wrong" as the password to see a mistake.', world: 'home', screens: web(null, 'signin') });
  M.case({ id: 'me-unsure', group: 'Running it', title: 'Sort out files movo isn\'t sure about', say: 'Two files have unclear names. One press answers each: Yes, or the right poster.', world: 'home', screens: web('nora', 'library') });
  M.case({ id: 'me-inapp', group: 'First run', title: 'Open an invite on a phone', say: 'On a phone the page also offers the app, in one quiet line. Without the app nothing happens, the page says so, and joining goes on right there.', world: 'home', screens: web(null, 'join', { by: 'nora', code: 'K7M4', held: true }) });
  M.case({ id: 'me-old', group: 'When something breaks', title: 'Open an invite that has run out', say: 'The link was used already, or is older than seven days.', world: 'home', screens: web(null, 'join', { by: 'nora', old: true }) });
})();
