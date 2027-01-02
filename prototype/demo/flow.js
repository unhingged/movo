/* What more than one part needs: where files go, tags, email, codes to choose a new password, and the numbered guide.
   files.js, notify.js and door.js draw the screens for it. */
(function () {
  const M = window.Movo, esc = M.esc, D = M.do, MIN = 60000;

  /* ---------- Where a download goes. temp: while it's unfinished. done: where the download app keeps finished ones and keeps
     sharing them. Then the library: a folder that asks for a tag wins over the plain one ---------- */
  /* W.lines: folders that have a line of their own in the Compose file, each with the disk it is on. Nothing can be stored once across two lines, although it's one disk */
  const lineOf = (W, path) => Object.keys(W.lines || {}).filter((l) => path === l || path.startsWith(`${l}/`)).sort((a, b) => b.length - a.length)[0] || '';
  M.diskOf = (W, path) => { const l = lineOf(W, path || ''), p = l ? W.lines[l] : path || '', x = (W.disks || []).filter((d) => p.startsWith(d.at)).sort((a, b) => b.at.length - a.at.length)[0]; return x || null; };
  M.sameDisk = (W, a, b) => { const x = M.diskOf(W, a), y = M.diskOf(W, b); return !!x && x === y; };
  M.together = (W, a, b) => M.sameDisk(W, a, b) && lineOf(W, a) === lineOf(W, b);
  /* link: a second name for the same file, only on one disk and under one line. copy: two files, sharing goes on. move: one file, sharing stops */
  M.how = (W, proto, to) => { const P = W.paths; if (proto === 'usenet') return 'move'; if (P.after !== 'auto') return P.after === 'link' && !M.together(W, P.done, to) ? 'copy' : P.after; return M.together(W, P.done, to) ? 'link' : 'copy'; };
  const TAGS = M.TAGS = { movie: 'Movie', series: 'Series', kids: 'Kids', animation: 'Animation', documentary: 'Documentary', '4k': '4K', '1080p': '1080p', '720p': '720p', hdr: 'HDR', hungarian: 'Hungarian' };
  M.tagsFor = (W, t, rel) => { const g = (t.genres || t.g || []).join ? (t.genres || t.g || []).join(' ') : String(t.genres || t.g || ''), out = [t.kind === 'series' ? 'series' : 'movie']; if (/famil|kids|children/i.test(g)) out.push('kids'); if (/animat/i.test(g)) out.push('animation'); if (/document/i.test(g)) out.push('documentary'); if (rel) { out.push(rel.q === '2160p' ? '4k' : rel.q); if (/HDR/.test(rel.codec || '')) out.push('hdr'); } return out; };
  M.folderFor = (W, tags) => { const kind = tags.includes('series') ? 'series' : 'movies', l = W.folders.filter((f) => f.kind === kind); return l.find((f) => f.tag && tags.includes(f.tag)) || l.find((f) => !f.tag) || l[0] || { path: '/media', kind, free: 0 }; };
  M.nameFor = (t) => `${t.t.replace(/[:]/g, '')} (${t.y})`;

  /* The three moments core.js asks about */
  M.addLine = (W, c, r) => { const t = M.title(r.title), P = W.paths, tags = r.tags || (r.tags = M.tagsFor(W, t, r.rel)); return c.id === 'sabnzbd' ? '/api?mode=addurl&cat=movo&name=…' : `POST /api/v2/torrents/add  category=movo&tags=${tags.join(',')}&savepath=${P.done}${P.temp.on ? `&useDownloadPath=true&downloadPath=${P.temp.path}` : ''}`; };
  /* Something movo won't decide alone: { why, … }. null lets the file go through by itself. files.js decides */
  M.checkNeeded = () => null;
  /* True while it still has to be copied. files.js decides that too */
  M.copying = () => false;
  M.place = (W, r) => { const t = M.title(r.title), tags = r.tags || M.tagsFor(W, t, r.rel), f = M.folderFor(W, tags), dir = `${f.path}/${M.nameFor(t)}`, proto = M.site(W, r.rel.site).proto, how = M.how(W, proto, f.path); r.how = how; r.to = dir;
    M.wire(W, 'Disk', `${how}  ${W.paths.done}/${r.rel.name}  →  ${dir}/`, 'ok', { link: 'Same disk, so it takes no extra space and keeps being shared', copy: 'Another disk, so it\'s copied and checked. The first one keeps being shared', move: proto === 'usenet' ? 'Nothing to share on Usenet, so it\'s moved' : 'Moved, so it stops being shared' }[how]); return dir; };

  /* ---------- Email, through the owner's own Resend account. Returns false when it can't be sent ---------- */
  M.canMail = (W, p) => !!(W.mail && W.mail.state === 'ok' && (!p || p.email));
  M.mail = (W, p, kind, subject, o = {}) => { if (!M.canMail(W, p)) return false; W.outbox.unshift({ id: `e${(W.en = (W.en || 0) + 1)}`, to: p.email, who: p.id, name: p.name, kind, subject, at: W.now, ...o }); W.mail.used = (W.mail.used || 0) + 1; M.wire(W, 'Resend', `POST https://api.resend.com/emails  { from: "${W.mail.from}", to: "${p.email}", subject, html, text }`, 200, `Sends "${subject}"`); return true; };
  /* A six digit code and a link that hold the same thing. Works once, for 30 minutes */
  const plain = (s) => String(s || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  M.find = (W, who) => W.people.find((p) => plain(p.name) === plain(who) || (p.email && plain(p.email) === plain(who))) || null;
  D.forgot = (W, who) => { const p = M.find(W, who); if (!p || p.via === 'jellyfin') return { p, sent: false }; const code = String(482913 + W.resets.length * 7919).slice(-6); W.resets.unshift({ code, who: p.id, at: W.now, used: false }); return { p, code, sent: M.mail(W, p, 'reset', 'Choose a new password for movo', { code }) }; };
  D.reset = (W, code) => { const x = W.resets.find((n) => n.code === String(code).replace(/\D/g, '')); if (!x) return { error: 'wrong' }; if (x.used) return { error: 'used' }; if (W.now - x.at > 30 * MIN) return { error: 'late' }; return { x, p: M.who(W, x.who) }; };
  D.newPassword = (W, code) => { const r = D.reset(W, code); if (r.error) return r; r.x.used = true; const n = r.p.devices.length; r.p.devices = []; M.mail(W, r.p, 'changed', 'Your movo password was changed'); return { ...r, out: n }; };
  /* Somebody makes an account from an invite, in the browser or on the phone. o: name, email, jellyfin, device */
  D.join = (W, code, o) => { const inv = W.invites.find((i) => i.code === code) || {}, id = `p${W.people.length + 1}x`; W.people.push({ id, name: o.name.trim(), email: (o.email || '').trim() || null, role: inv.role || o.role || 'member', auto: false, limit: { n: 5, per: 'week' }, via: o.jellyfin ? 'jellyfin' : 'movo', picture: M.picture ? M.picture.free(W)[0] || null : null, seen: W.now, devices: [[o.device || 'This browser', 'Now']] }); inv.used = id; return id; };

  /* ---------- The numbered guide: do this there, paste that here. A number turns into a tick when its step is done.
     steps: { title, text, link: [label, url], copy: [[label, value]], html, done, off } ---------- */
  M.guide = (steps) => `<ol class="guide">${steps.filter(Boolean).map((s, i) => `<li class="${s.done ? 'done' : ''} ${s.off ? 'off' : ''}" data-k="g${i}"><span class="n" aria-hidden="true">${s.done ? M.icon('check') : i + 1}</span><div><h3>${s.title}${s.done ? '<span class="gone">, done</span>' : ''}</h3>${s.text ? `<p>${s.text}</p>` : ''}${s.link ? `<p><a class="b" href="${s.link[1]}" target="_blank" rel="noopener noreferrer">${M.icon('open')}<span>${esc(s.link[0])}</span></a></p>` : ''}${(s.copy || []).map(([l, v]) => M.copyLine(l, v)).join('')}${s.html || ''}</div></li>`).join('')}</ol>`;
  M.copyLine = (label, value) => `<div class="copy"><small>${esc(label)}</small><code class="mono">${esc(value)}</code><button class="b cp" data-do="copy" data-copy="${esc(value)}" aria-label="Copy ${esc(label)}">${M.icon('copy')}<span>Copy</span></button></div>`;
  M.act('copy', (c, el) => { const v = el && el.dataset ? el.dataset.copy : ''; try { navigator.clipboard.writeText(v).catch(() => {}); } catch (e) { /* no clipboard on a local file in some browsers */ } c.did(); });
})();
