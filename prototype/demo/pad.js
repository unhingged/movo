/* The app on a tablet. It is no design of its own: the pages and the side list are the web app's, Home has the order of the phone's Home, and the
   sheets, the marks on covers and the player are the phone's. A tablet is a screen of kind 'web' with pad: true. Its measures are in pad.css. */
(function () {
  const M = Movo, P = M.play, { esc } = M, S = M.Surface.prototype;
  /* The iPad on a board, z times its size. Not with zoom: Safari then asks the pages how they look at the smaller width, and they answer as on a phone */
  M.padFit = (d, z) => { const s = d.matches('.stands'), [w, h] = s ? [858, 1234] : [1234, 858]; d.style.zoom = ''; d.style.transform = z === null ? '' : `scale(${z.toFixed(4)})`; d.style.transformOrigin = z === null ? '' : '0 0'; d.style.margin = z === null ? '' : `0 ${(-w * (1 - z)).toFixed(2)}px ${(-h * (1 - z)).toFixed(2)}px 0`; };
  /* Sheets as on a phone, with the main button at the top right */
  { const was = S.sheet; S.sheet = function (s, p) { return was.call(this.pad ? Object.create(this, { kind: { value: 'phone' } }) : this, s, p); }; }
  /* Getting in: the phone's own steps (door.js), which know how they look on a tablet. Where they speak of the phone, they mean this one */
  const DOOR = M.padDoor = (at) => at === 'signin' || (/^do-/.test(at) && at !== 'do-account' && !!M.views.phone[at]), words = (html) => html.replace(/>[^<]*phone[^<]*</g, (t) => t.replace(/\bphone\b/g, 'iPad')), IN = {};
  { const was = S.view; S.view = function () { const at = this.v.at, v = this.pad && DOOR(at) && M.views.phone[at]; return v ? (IN[at] = IN[at] || { ...v, render: (c) => words(v.render(c)) }) : was.call(this); }; }
  { const was = S.sheet; S.sheet = function (s, p) { const html = was.call(this, s, p); return this.pad && DOOR(this.v.at) ? words(html) : html; }; }
  /* The first place is Home, as on the phone */
  { const was = M.nav, own = { discover: { title: 'Home', icon: 'home', order: 0 }, overview: { icon: 'gauge' } }; M.nav = (c) => (c.pad ? was(c).map((v) => (own[v.id] ? { ...v, ...own[v.id] } : v)).sort((a, b) => a.order - b.order) : was(c)); const web = M.shell.web; M.shell.web = (c, v) => web(c, c.pad && v.id === 'discover' ? { ...v, title: 'Home' } : v); }

  /* ---------- Home: the featured titles, what one has begun, what came, and then the rows of the phone ---------- */
  const home = M.views.web.discover, WAY = /<section class="me-sec" data-k="way">[\s\S]*?<\/section>/;
  M.view('web', 'discover', { ...home, render: (c) => { const h = home.render(c); if (!c.pad || !h.includes('me-lead')) return h; /* a filtered list has no top */
    const W = c.W, rows = Object.fromEntries(M.rows(c).map((r) => [r[0], r])), row = (k) => (rows[k] ? M.parts.shelf(c, ...rows[k]) : ''), b = esc(M.phone.boss(W).name), way = (h.match(WAY) || [''])[0], look = !c.me || c.me.role === 'viewer';
    return `${M.parts.featured(c)}${P.carry(c)}${P.came(c)}${row('new')}${way}<div class="wa-line"><h2>Not here yet</h2><p>${look ? `You can look around. ${b} can let you ask for titles.` : c.admin || c.me.auto ? 'Ask for something, and movo looks for it.' : `Ask for something, and ${b} decides.`}</p></div>
      <nav class="pd-taste" aria-label="Browse">${M.search.TASTE.filter((g) => M.titles.some((t) => t.kind === g || t.g.includes(g))).map((g) => `<button class="ph-chip" data-do="member.genre:${g}">${{ movie: 'Movies', series: 'Series' }[g] || g}</button>`).join('')}</nav>${['pop', 'soon', 'movies', 'series'].map(row).join('')}`; } });
  { const v = M.views.web.library; M.view('web', 'library', { ...v, render: (c) => { const h = v.render(c), k = c.f.kind || 'all'; return !c.pad || k === 'gaps' || c.f.lgenre || c.f.lsubs === '1' || (c.f.lq || '').trim() || !Object.keys(c.W.have).length ? h : `${h}${P.wants(c, k)}`; } }); }

  /* ---------- Use cases ---------- */
  const add = (id, title, say, screen, before = P.night) => M.case({ id, group: 'On the iPad', title: `${title}, on the iPad`, say, world: 'home', before, screens: [{ kind: 'web', pad: true, as: 'aron', v: { stack: ['discover', 'library'].includes(screen.at) ? [] : [{ at: 'discover', p: {}, top: 0 }] }, ...screen }] });
  add('pd-home', 'Home', 'The same Home as on the phone, only wider, with the side list of the web app.', { at: 'discover' });
  add('pd-stands', 'Home while it stands', 'The side list becomes narrow, so the pictures keep their room.', { at: 'discover', stands: true });
  add('pd-title', 'A series', 'Carry on, the episodes with how far one is, and the ticks are where the web app has them.', { at: 'title', p: { id: 'andor' } });
  add('pd-film', 'Watch', 'The player of the phone. The buttons at the top bring the episodes, or the subtitles and the sound, beside the picture.', { at: 'watch', p: { id: 'andor', s: 1, n: 9, at: 1330 } });
  add('pd-upright', 'Watch while it stands', 'The picture is on top and everything one can choose is under it, as on a phone that stands upright.', { at: 'watch', p: { id: 'andor', s: 1, n: 9, at: 1330 }, stands: true });
  /* Getting in. Nobody is signed in yet, and the steps are the phone's */
  const inv = { netok: true, camok: true, door: { kind: 'invite', code: 'K7M4', url: 'http://192.168.1.20:6686' } };
  add('pd-signin', 'Sign in', 'The covers are at the left and the steps at the right, as in a browser. Choose I have an account. Any name of the household works with any password, apart from "wrong".', { as: null, at: 'signin', v: { netok: true } });
  add('pd-invite', 'Join while it stands', 'Somebody pressed the invite. Make an account with a name and a password, and the keyboard never covers the fields.', { as: null, at: 'do-hello', v: inv, stands: true }, M.cases.find((c) => c.id === 'do-invite').before);
})();
