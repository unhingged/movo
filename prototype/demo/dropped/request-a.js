/* Not used. Design A of the request page, "One decision". The owner chose design B on 27 December 2026: ../request-page.js */
/* A request, design A: One decision. The page is one large sentence that says what movo would get. The parts of it that can
   change are marked and can be pressed. Under it yes or no; everything else waits behind two quiet buttons.
   The same markup on the web and the phone, request-a.css places it. The logic is in request.js */
(function () {
  const M = Movo, { esc, icon, btn, row, group } = M, D = M.do, MIN = 60000, PACE = M.SPEED;
  const T = (r) => M.title(r.title), series = (r) => T(r).kind === 'series', name = (W, id) => esc(M.who(W, id).name), boss = (W) => esc((W.people.find((p) => p.role === 'owner') || { name: 'the person who runs movo' }).name);
  const away = (c) => c.kind === 'phone' && M.phone.away(c), clock = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`, low = (s) => s[0].toLowerCase() + s.slice(1);
  const people = (c, l) => { const me = c.me && c.me.id, o = l.filter((b) => b !== me).map((b) => name(c.W, b)); return M.list(l.includes(me) ? ['you', ...o] : o); }, up = (s) => s[0].toUpperCase() + s.slice(1);

  /* ---------- The words of the sentence ---------- */
  const run = (l) => (l.length > 2 && l.at(-1) - l[0] === l.length - 1 ? `${l[0]} to ${l.at(-1)}` : M.list(l.map(String)));
  const which = (W, r, l = M.wish(W, r).seasons) => { const all = T(r).eps, eps = M.wish(W, r).eps, some = l.filter((s) => eps[s]), n = l.reduce((x, s) => x + (eps[s] ? eps[s].length : all[s - 1]), 0), s = l.length === all.length && l.length > 1 ? `all ${l.length} seasons` : `season${l.length > 1 ? 's' : ''} ${run(l)}`; return some.length ? `${M.many(n, 'episode')} of ${s}` : s; };
  const look = (rel) => (rel.src === 'Remux' ? 'the best 4K' : rel.q === '2160p' ? '4K' : rel.q);
  /* One release covers one season, so what comes is counted the way the forecast counts it */
  const coming = (W, r) => { const f = M.forecast(W, r), size = r.rel.size * (f.rel ? f.size / f.rel.size : 1); return { size, mins: Math.max(1, Math.round((size * (1 - (r.state === 'downloading' ? r.pct : 0) / 100) * 1000) / PACE / 60)) }; };
  /* A part that can change. On the web its answers open under the sentence, on the phone in a sheet */
  const word = (c, r, k, text, o = {}) => { const open = opened(c, r) === k; return o.still ? `<b data-roll>${text}</b>${o.end || ''}` : `<span class="ra-nb" data-k="ra-at-${k}"><button class="ra-w" data-do="ra.open:${r.id}:${k}" aria-label="${text}, change" ${c.kind === 'web' ? `aria-expanded="${open}"` : 'aria-haspopup="dialog"'}><span class="ra-word" data-k="ra-${k}-${text}">${text}</span>${icon('down')}</button>${o.end || ''}</span>`; };
  const fact = (t) => `<b class="ra-nb" data-roll>${t}</b>`, opened = (c, r) => (c.v.p.raAt === r.state ? c.v.p.ra : '');

  /* still: only to read, for the sheet on the phone */
  const promise = (c, r, still) => {
    const W = c.W, w = M.wish(W, r), f = M.forecast(W, r), what = series(r) ? word(c, r, 'seasons', which(W, r), { still }) : 'it', q = (t, end) => word(c, r, 'plan', t, { still, end });
    if (!f.all.length) return `movo can't look for ${what} now, because none of the sites it searches answers. Approve, and it tries again by itself.`;
    if (!f.rel) return `Nobody has a good copy of ${what} right now. Approve, and movo ${q('keeps looking', '.')}`;
    if (f.left < 0) return `movo would get ${what} in ${q(look(f.rel), '.')} That needs ${fact(M.gb(f.size))}, and only ${fact(M.gb(f.room.free))} is free.`;
    const when = w.when === 'night' ? `Ready ${word(c, r, 'when', `tonight at ${clock(60 + f.mins)}`, { still, end: '.' })}` : `Ready in ${word(c, r, 'when', M.mins(f.mins), { still, end: '.' })}`;
    return `movo would get ${what} in ${q(look(f.rel), w.lang ? '' : ',')}${w.lang ? ` with ${w.lang} sound,` : ''} ${fact(M.gb(f.size))}. ${when}`; };
  const TROUBLE = { nothing: (r) => (r.raWait ? '<b>movo waits for a good copy.</b> It looks every few hours.' : '<b>Nobody has a good copy of it yet.</b> movo keeps looking.'), stalled: () => '<b>The download stopped moving.</b>', space: (r, W) => `<b>There isn't enough room for it.</b>${r.rel && r.stuck.at !== 'temp' ? ` It needs ${M.gb(r.rel.size)}, and ${M.gb(M.forecast(W, r).room.free)} is free.` : ''}`, client: (r, W) => `${esc(down(W, r).name)}, the app that downloads, <b>doesn't answer.</b> movo carries on when it's back.`, sites: () => 'movo can\'t look for it, because none of the sites it searches answers.', check: (r) => `It's here, but <b>movo isn't sure about it.</b> ${esc(r.stuck.text)}` };
  const down = (W, r) => W.clients.find((x) => r.rel && x.proto === M.site(W, r.rel.site).proto && x.state !== 'ok') || W.clients.find((x) => x.state !== 'ok') || W.clients[0];
  const story = (c, r) => {
    const W = c.W, q = M.asked(r), who = boss(W), what = series(r) ? which(W, r) : 'it';
    if (q && c.me && q.to === c.me.id) return `${name(W, q.from)} asks: <b>${esc(q.text)}</b>`;
    if (r.state === 'asked') return c.admin ? promise(c, r, away(c)) : `${up(people(c, r.by))} asked for ${series(r) ? word(c, r, 'seasons', what, { still: away(c), end: '.' }) : 'it.'} <b>${who}</b> decides.`;
    if (r.state === 'declined') return `<b>${c.admin ? 'This one was declined' : `${who} said no this time`}.</b>${r.why ? ` “${esc(r.why)}”` : ''}`;
    if (r.stuck) return c.admin ? (TROUBLE[r.stuck.code] || (() => esc(r.stuck.text)))(r, W) : r.stuck.code === 'nothing' ? '<b>Nobody has a good copy of it yet.</b> movo keeps looking, you don\'t have to do anything.' : `<b>It takes a bit longer.</b> ${who} can see why.`;
    if (r.state === 'ready') return `${series(r) ? up(what) : 'It'} ${series(r) && !/^season /.test(what) ? 'are' : 'is'} <b>ready to watch</b>${r.rel ? `, in ${look(r.rel)}` : ''}.`;
    if (r.state === 'importing') return 'It\'s here. movo is <b>putting it in the library</b>.';
    if (r.hold) return `movo gets ${what} <b>tonight at 1:00</b>.`;
    if (!r.rel || r.state === 'approved' || r.state === 'searching') return `movo is <b>looking for the best copy</b> of ${what}.`;
    const x = coming(W, r); if (!c.admin) return `movo is getting ${what}. Ready in ${fact(M.mins(x.mins))}.`; return `movo is getting ${what} in <b>${look(r.rel)}</b>, ${fact(M.gb(x.size))}. Ready in ${fact(M.mins(x.mins))}.`; };

  /* ---------- Who asks, and in which words ---------- */
  const asker = (c, r) => {
    const W = c.W, t = T(r), l = r.by, me = c.me && l.includes(c.me.id), names = people(c, l), many = l.length > 1, ago = low(M.ago(W, r.at)), did = r.state === 'asked' && !me ? `ask${many ? '' : 's'} for it, ${ago}` : `asked for it ${ago}`;
    return `<div class="ra-who"><p class="ra-facts">${t.y}, ${series(r) ? `series, ${M.many(t.eps.length, 'season')}` : `${Math.floor(t.min / 60)} h ${t.min % 60} min`}</p>
      <div class="ra-by">${l.length ? `<span class="ra-faces">${l.map((b) => M.face(M.who(W, b))).join('')}</span>` : ''}<p><b>${l.length ? (r.state === 'ready' ? `For ${names}` : up(names)) : 'Added by hand'}</b> <small>${l.length ? did : ago}</small></p></div>
      ${r.note ? `<blockquote class="ra-note">“${esc(r.note)}”${many ? ` <small>${me && l[0] === c.me.id ? 'You' : name(W, l[0])}</small>` : ''}</blockquote>` : ''}</div>`; };

  /* ---------- Another way: a few answers in plain words ---------- */
  const PLAIN = { small: 'Fine on a phone or a laptop', tv: 'Sharp on a large TV', best: 'For the largest screens' };
  const radio = (o) => `<button class="row rq-radio ra-opt" role="radio" aria-checked="${o.on}" data-do="${o.do}" ${o.off ? 'disabled' : ''}><span class="body"><b>${o.title}</b><small>${o.sub}</small></span>${o.get ? `<span class="ra-get num"><b>${o.get[0]}</b><small>${o.get[1]}</small></span>` : ''}${icon('check')}</button>`;
  const set = (head, html) => `<section class="ra-set"><h2>${head}</h2>${html}</section>`;
  const PARTS = {
    plan: (c, r) => set('How good', `<div class="rows" role="radiogroup" aria-label="How good">${M.plans(c.W, r).map((p) => radio({ on: p.now, do: `ra.set:${r.id}:quality:${p.k}`, off: !p.rel, title: p.name, sub: !p.rel ? 'Nobody has one like this right now' : p.left < 0 ? `More than the ${M.gb(p.room.free)} that is free` : PLAIN[p.k], get: p.rel && [M.gb(p.size), M.mins(p.mins)] })).join('')}</div>`),
    seasons: (c, r) => { const w = M.wish(c.W, r).seasons, h = c.W.have[r.title], here = (h && h.seasons) || []; return set('Which seasons', `<div class="ra-seasons" role="group" aria-label="Seasons">${T(r).eps.map((n, i) => { const s = i + 1, in_ = here.includes(s); return `<button data-do="rq.season:${r.id}:${s}" aria-pressed="${w.includes(s)}" aria-label="Season ${s}, ${in_ ? 'in the library' : M.many(n, 'episode')}" ${in_ ? 'disabled' : ''}>${in_ ? icon('check') : s}</button>`; }).join('')}${w.length > 1 ? btn(`Only season ${w[0]} first`, `ra.first:${r.id}`) : r.raWas ? btn(`Back to ${which(c.W, r, r.raWas)}`, `ra.first:${r.id}`) : ''}</div>`); },
    when: (c, r) => { const now = M.wish(c.W, r).when, ok = c.admin && r.state === 'asked'; return ok ? set('When', `<div class="rows" role="radiogroup" aria-label="When">${radio({ on: !now, do: `ra.set:${r.id}:when:`, title: 'Right away', sub: 'As soon as you approve' })}${radio({ on: now === 'night', do: `ra.set:${r.id}:when:night`, title: 'Tonight at 1:00', sub: 'When nobody needs the internet' })}</div>`) : ''; },
    sound: (c, r) => { const now = M.wish(c.W, r).lang; return set('Sound', `<div class="rows" role="radiogroup" aria-label="Sound">${M.CHOICES.lang.list(c.W, r).map(([k, t, say]) => radio({ on: now === k, do: `ra.set:${r.id}:lang:${k}`, title: k ? t : 'Doesn\'t matter', sub: say })).join('')}</div>`); },
    note: (c, r) => { const k = `rq_note_${r.id}`, same = (c.f[k] ?? r.note ?? '').trim() === (r.note || ''); return `<section class="ra-set">${M.field(c, k, `Your note to ${boss(c.W)}`, { value: r.note || '', hint: 'Why you want to see it', enter: `rq.note:${r.id}`, end: btn('Save', `rq.note:${r.id}`, { off: same }) })}</section>`; },
    rest: (c, r) => { const p = r.by.find((b) => !c.me || b !== c.me.id); return group([p && !M.asked(r) && row({ icon: 'send', title: `Ask ${name(c.W, p)} something`, sub: 'They answer yes or no', do: `open:rq-ask:id:${r.id}` }), row({ icon: 'folder', title: 'I already have it', sub: 'Use a file that is on the server', do: `open:rq-file:id:${r.id}` })]); },
  };
  const ways = (c, r, k) => { const l = !c.admin ? (k === 'seasons' ? ['seasons'] : ['seasons', 'sound', c.me && r.by[0] === c.me.id && 'note'].filter(Boolean)) : k === 'all' ? ['plan', 'seasons', 'rest'] : [k]; return l.filter((x) => x !== 'seasons' || series(r)).map((x) => PARTS[x](c, r)).join(''); };
  const can = (c, r) => !away(c) && (c.admin ? ['asked', 'nothing'].includes(r.state) : r.state === 'asked');

  M.act('ra.open', (c, id, k) => { const r = M.req(c.W, id), key = `rq_note_${id}`; if (c.f[key] === undefined) c.f[key] = r.note || ''; if (c.kind === 'phone' || k === 'all') { c.open('ra-ways', { id, k }); return; } const shut = opened(c, r) === k; c.v.p = { ...c.v.p, ra: shut ? '' : k, raAt: r.state };
    if (!shut) requestAnimationFrame(() => { const n = c.el.querySelector('.ra-ways'); if (n) n.scrollIntoView({ block: 'nearest' }); }); });
  /* A sheet with one question closes with its answer, and the sentence behind it has changed */
  M.act('ra.set', (c, id, k, v) => { c.run(`rq.set:${id}:${k}:${v}`); const s = c.v.sheet; if (s && s.id === 'ra-ways' && s.p.k !== 'all') c.close(); });
  M.act('ra.first', (c, id) => { const r = M.req(c.W, id), now = M.wish(c.W, r).seasons; if (!M.open4(r)) return; if (now.length > 1) { r.raWas = now; r.seasons = [now[0]]; } else { r.seasons = r.raWas; r.raWas = null; } r.eps = {}; if (r.state !== 'asked') { r.none = r.none || r.state === 'nothing'; D.retry(c.W, id); } });
  M.act('ra.wait', (c, id) => { const r = M.req(c.W, id); r.raWait = true; r.log.push({ at: c.W.now, text: `${c.me.name} chose to wait for a good one` }); c.toast('movo keeps looking', (W) => { M.req(W, id).raWait = false; }); });
  /* Taking it back leaves the request to the others who asked */
  M.act('ra.leave', (c, id) => { c.run(`phone.cancel:${id}`); if (c.v.at === 'request') c.root(c.kind === 'web' ? 'mine' : 'requests'); });
  /* data-first: otherwise the keyboard would come up for the note */
  M.sheet('ra-ways', { title: (c, p) => (!c.admin ? 'Change your request' : { plan: 'How good', seasons: 'Which seasons', when: 'When' }[p.k] || 'Another way'), render: (c, p) => { const r = M.req(c.W, p.id); if (!r) return ''; return `<div class="ra-in ${p.k === 'all' ? '' : 'one'}" data-first tabindex="-1">${c.admin && r.state === 'asked' ? `<p class="ra-say small">${promise(c, r, true)}</p>` : ''}${can(c, r) ? ways(c, r, p.k) : ''}</div>`; } });

  /* ---------- The two best ways out when it's stuck. The first is the one movo would take ---------- */
  const outs = (c, r) => {
    const W = c.W, k = r.stuck.code, small = M.plans(W, r)[0], fits = small.rel && small.left >= 0, them = r.by.length ? people(c, r.by) : '', web = c.kind === 'web', own = { icon: 'list', title: 'Choose one yourself', text: 'See everything that was found, and why movo said no.', do: `open:releases:id:${r.id}` };
    const less = fits && { icon: 'bolt', title: 'Take a small one now', text: `${M.gb(small.size)}, ready in ${M.mins(small.mins)}. ${small.rel.q === '720p' ? 'Fine on a laptop, a bit soft on a TV.' : 'Fine on most screens.'}`, do: `admin.small:${r.id}` };
    return ({
      nothing: () => (r.raWait ? [less || own] : [less || own, { icon: 'clock', title: 'Wait for a good one', text: `movo gets it by itself${them ? ` and tells ${them}` : ''}. That can take days.`, do: `ra.wait:${r.id}` }]),
      stalled: () => [{ icon: 'refresh', title: 'Take the next best one', text: 'movo drops this download and starts another.', do: `admin.next:${r.id}` }, { icon: 'clock', title: 'Keep waiting', text: 'After 6 hours movo takes the next best one by itself.', do: `admin.wait:${r.id}` }],
      space: () => [r.stuck.at === 'temp' ? { icon: 'disk', title: 'See what helps', text: 'The disk for unfinished downloads is full.', do: `open:fi-full:id:${r.id}` } : { icon: 'disk', title: 'Make room', text: 'See what is large and can go.', do: 'open:admin-room' }, less || own],
      client: () => { const x = down(W, r); return [{ icon: 'refresh', title: x.testing ? `Asking ${esc(x.name)}` : 'Check again', text: `See if ${esc(x.name)} is running on the server first.`, do: `admin.test:${x.id}`, off: x.testing }]; },
      sites: () => [{ icon: 'refresh', title: 'Look again now', text: 'Maybe it was only a short break.', do: `admin.again:${r.id}` }, { icon: 'indexers', title: 'See the sites', text: 'What is wrong with each, and how to fix it.', do: web ? 'root:indexers' : 'phone.tab:activity' }],
      check: () => [{ icon: 'eye', title: 'Have a look', text: 'You decide if it goes in the library.', do: `go:check:id:${r.id}` }],
    }[k] || (() => [own]))(); };
  const choice = (o, i) => `<button class="ra-out ${i ? '' : 'first'}" data-k="ra-${o.do}" data-do="${o.do}" ${o.off ? 'disabled' : ''}>${icon(o.icon)}<span><b>${o.title}</b><small>${o.text}</small></span></button>`;

  /* ---------- What can be pressed: yes or no, and two quiet buttons ---------- */
  const dock = (c, r) => {
    const W = c.W, id = r.id, q = M.asked(r), off = away(c), mine = c.me && r.by.includes(c.me.id), big = (t, d, o = {}) => btn(t, d, { off, ...o, c: `big ${o.c || ''}` }), answer = q && mine && q.to === c.me.id, quiet = []; let main = '';
    if (answer) main = big('Yes', `rq.answer:${id}:yes`, { c: 'main' }) + big('No', `rq.answer:${id}:no`);
    else if (r.state === 'asked') main = c.admin ? big('Approve', `rq.approve:${id}`, { c: 'main', icon: 'check' }) + big('Decline', `open:decline:id:${id}`) : '';
    else if (r.state === 'declined') main = c.admin ? big('Approve after all', `admin.reopen:${id}`, { c: 'main' }) : mine ? big('Ask again', `open:ask:id:${r.title}`, { c: 'main' }) : '';
    else if (r.state === 'ready') main = W.player ? big('Watch in Jellyfin', c.kind === 'phone' ? `phone.watch:${r.title}` : `admin.play:${r.title}`, { c: 'main', icon: 'play' }) : '';
    else if (r.stuck && c.admin && !off) main = outs(c, r).map(choice).join('');
    else if (r.hold && c.admin) main = big('Start now', `rq.start:${id}`);
    if (can(c, r) && !answer) quiet.push(btn(c.admin ? 'Get it another way' : 'Change it', `ra.open:${id}:all`)); if (!c.admin && mine && r.state === 'asked') quiet.push(btn('Take it back', `ra.leave:${id}`, { c: 'danger', off }));
    const rest = c.admin ? 'More' : 'What happened'; quiet.push(btn(quiet.length ? '' : rest, `open:ra-more:id:${id}`, { icon: c.admin ? 'more' : 'clock', c: quiet.length ? 'round' : '', label: rest }));
    return `<div class="ra-dock" data-k="ra-dock">${main ? `<div class="ra-acts ${r.stuck && c.admin ? 'outs' : ''}">${main}</div>` : ''}<div class="ra-quiet">${quiet.join('')}</div></div>`; };

  /* ---------- More: everything else, out of the way ---------- */
  const plain = (t) => (/^Asking/.test(t) ? 'movo looks for it' : /^Picked/.test(t) ? 'Found a good one' : /is downloading/.test(t) ? 'It\'s downloading' : /releases, none/.test(t) ? 'No good copy yet' : /answer/.test(t) ? 'Waiting for the server' : /^No progress/.test(t) ? 'Trying another one' : t);
  const past = (c, r) => `<ol class="ra-log">${r.log.map((l) => ({ ...l, text: c.admin ? l.text : plain(l.text) })).filter((l, i, a) => !i || l.text !== a[i - 1].text).reverse().map((l) => `<li><span class="rq-break">${esc(l.text)}</span><small>${M.ago(c.W, l.at)}</small></li>`).join('')}</ol>`;
  M.sheet('ra-more', { title: (c) => (c.admin ? 'More' : 'What happened'), render: (c, p) => { const W = c.W, r = M.req(W, p.id); if (!r) return ''; if (!c.admin) return past(c, r); const n = M.offers(W, r).length, live = !['asked', 'ready', 'declined'].includes(r.state);
    return `${group([row({ icon: 'list', title: 'Choose the release yourself', sub: n ? `${n} found, each with what speaks for and against it` : 'No site answers right now', do: `open:releases:id:${r.id}` }), row({ icon: 'link', title: 'Use a link', sub: 'For a release you found on your own', do: `open:rq-link:id:${r.id}` })], { foot: 'A release is one copy of a title that somebody shares.' })}
      ${M.open4(r) ? group([row({ title: 'Sound', trail: M.pick(c, r, 'lang') }), row({ title: 'Folder', trail: M.pick(c, r, 'into') })], { head: 'Only for this one', c: 'ra-picks' }) : ''}
      ${r.rel ? `<section class="group"><h2>The file</h2><div class="rows ra-file"><p class="rq-break">${M.code(r.rel.name)}</p>${M.parts.way(c, r)}${M.parts.tags(r.tags || M.tagsFor(W, T(r), r.rel))}</div></section>` : ''}
      <section class="group"><h2>What happened</h2>${past(c, r)}</section>${live && !r.hand ? btn('Cancel request', `admin.cancel:${r.id}`, { c: 'danger wide' }) : ''}`; } });

  /* ---------- The page ---------- */
  const draw = (c, r) => {
    const q = M.asked(r), forMe = q && c.me && q.to === c.me.id, talk = (r.talk || []).filter((x) => !(forMe && x === q)).slice(-1), open = c.kind === 'web' && can(c, r) && opened(c, r), way = !['asked', 'declined'].includes(r.state) && !(r.stuck && (c.admin || r.stuck.code === 'nothing')); /* stuck: the ways out matter more than where it stopped */
    return `<div class="ra ${way ? 'way' : ''}"><button class="ra-poster" data-land data-do="go:title:id:${r.title}" aria-label="About ${esc(T(r).t)}">${M.poster(r.title, { quiet: true })}</button>${asker(c, r)}
      <div class="ra-main">${away(c) ? `<p class="ra-away">${icon('wifioff')}<span>This phone doesn't reach movo. You can look, changes have to wait.</span>${btn(c.v.busy ? 'Trying' : 'Try again', 'phone.reach', { off: c.v.busy })}</p>` : ''}<p class="ra-say" aria-live="polite">${story(c, r)}</p>${talk.length ? `<div class="ra-talk">${M.parts.talk(c, { ...r, talk })}</div>` : ''}
      ${way ? `<div class="ra-frames">${M.frames(r, { big: true })}</div>` : ''}${dock(c, r)}${open ? `<div class="ra-ways" data-k="ra-ways-${open}">${ways(c, r, open)}</div>` : ''}</div></div>`; };
  M.design('a', { name: 'One decision', web: draw, phone: draw });
  M.designCases('a', 'A. One decision', 'Read the sentence, then approve. Press a marked word to change only that.');
})();
