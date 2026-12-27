/* The setup window, the menu next to the clock and the window that removes movo. The words and parts are those of prototype/demo/setup.js. */
const tauri = window.__TAURI__, call = (name, more) => tauri.core.invoke(name, more), root = document.getElementById('movo');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ic = (k) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${window.MovoIcons[k]}</svg>`;
const btn = (text, act, o = {}) => `<button class="b ${o.c || ''}" data-do="${act}" ${o.off ? 'disabled' : ''}>${o.icon || ''}<span>${text}</span></button>`;
const note = (title, text) => `<div class="note need" role="alert">${ic('warn')}<div><b>${title}</b><p>${text}</p></div></div>`;
const field = (id, label, box, o = {}) => `<div class="field ${o.error ? 'wrong' : ''}"><label for="${id}">${label}</label><span class="box">${box}</span>${o.error ? `<p class="err" id="${id}-e">${ic('warn')}<span>${o.error}</span></p>` : o.help ? `<p class="help">${o.help}</p>` : ''}</div>`;
const row = (icon, title, sub) => `<div class="row"><span class="glyph">${icon}</span><span class="body"><b>${title}</b><small><span class="mono">${esc(sub)}</span></small></span></div>`;
const goodPort = (v, taken) => /^\d{4,5}$/.test(v) && +v >= 1024 && +v <= 65535 && +v !== taken;

let s = {};
const set = (more) => { s = { ...s, ...more }; draw(); };

/* ---------- The setup window ---------- */
const JOBS = (w) => ['Copying files', w ? 'Adding the Windows service' : 'Adding the background service', 'Opening the port at home', 'Starting movo'];
const steps = (names, i, bad) => `<ol class="su-steps">${names.map((n, k) => `<li class="${k < i ? 'done' : k === i ? (bad ? 'bad' : 'now') : ''}" ${k === i ? 'aria-current="step"' : ''}>${k < i ? ic('checkcircle') : k > i ? ic('circle') : bad ? ic('warn') : ic('refresh')}<span>${n}</span></li>`).join('')}</ol>`;
const portField = (help) => { const good = goodPort(s.typed, s.taken); return field('port', 'Port for movo', `<input id="port" value="${esc(s.typed)}" inputmode="numeric" autocomplete="off" spellcheck="false" data-enter="port" ${good ? '' : 'aria-invalid="true" aria-describedby="port-e"'}>`, { help, error: good ? '' : `Choose a number from 1024 to 65535, not ${s.taken}.` }); };
const win = (key, h, b, f) => `<div class="su-win ${s.w ? 'w' : 'm'}" ${s.at === 'admin' ? 'inert' : ''}><div class="su-wb" data-k="${key}"><h1>${h}</h1>${b}</div><footer>${f}</footer></div>`;

function setup() {
  const { w, at } = s, sys = w ? 'Windows' : 'macOS';
  if (at === 'copy') {
    const bad = !!s.taken, b = steps(JOBS(w), s.i, bad) + (bad ? `<p class="soft">Another program on this computer${s.by ? `, ${esc(s.by)},` : ''} already uses it. A port is the number at the end of movo's address.</p><br>${portField(`The address becomes http://${s.ip}:${esc(s.typed)}`)}`
      : `<div class="su-prog" role="progressbar" aria-label="Installing" aria-valuemin="0" aria-valuemax="4" aria-valuenow="${s.i}"><i style="width:${(s.i + .5) * 25}%"></i></div>`);
    return win(at, bad ? `Port ${s.taken} is taken` : 'Installing movo', b, bad ? btn('Use this port', 'port', { c: 'main', off: !goodPort(s.typed, s.taken) }) : '');
  }
  if (at === 'done') return win(at, 'movo is running', `<p class="soft">It starts with this computer from now on. The rest happens in the browser.</p><br><section class="group"><div class="rows">${row(ic('mac'), 'On this computer', `http://localhost:${s.port}`)}${row(ic('wifi'), 'On anything else at home', `http://${s.ip}:${s.port}`)}</div></section>`, btn('Open movo', 'open', { c: 'main', icon: ic('open') }));
  const box = `<select id="dir">${s.where.map(([k, t]) => `<option value="${esc(k)}" ${k === s.dir ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${ic('updown')}`;
  return win('where', 'Install movo', `${s.refused ? note('Nothing was installed', `${sys} needs an administrator's permission to add a service. Choose Install to try again.`) : s.wrong ? note(esc(s.wrong[0]), esc(s.wrong[1])) : ''}<p class="soft">movo runs as a ${w ? 'Windows' : 'background'} service, so it keeps working when nobody is signed in. ${sys} asks for permission once.</p><br>${field('dir', 'Where', box, { help: 'Only the program goes here. You choose your movie folders later.' })}`,
    btn('Install', 'install', { c: 'main', icon: ic('shield') }));
}

/* ---------- The menu next to the clock ---------- */
const STATE = { running: () => [ic('checkcircle'), 'movo is running', !s.mine ? 'Whoever installed it has more here' : s.setupDone ? `Version ${s.version}` : 'Setup isn\'t finished yet'], paused: () => [ic('pause'), 'Running, downloads paused', `Version ${s.version}`],
  starting: () => [ic('refresh'), 'movo is starting', 'This takes a few seconds'], updating: () => [ic('refresh'), 'movo is updating', 'It is back in about a minute'], stopped: () => [ic('stop'), 'movo isn\'t running', 'Nobody can use it now'],
  port: () => [ic('warn'), `Port ${s.port} is taken`, 'Another program on this computer uses it'], away: () => [ic('warn'), 'movo doesn\'t answer', 'It tries again by itself'] };
const line = (icon, t, act, o = {}) => `<button data-do="${act}" ${o.check !== undefined ? `role="menuitemcheckbox" aria-checked="${o.check}"` : 'role="menuitem"'}>${o.check !== undefined ? (o.check ? ic('check') : '<span class="i"></span>') : icon}<span>${t}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span></button>`;

function menu() {
  if (s.ask) return `<div class="alert" role="alertdialog" aria-modal="true" aria-label="Quit the movo menu?"><h2>Quit the movo menu?</h2><p>${s.state === 'stopped' ? 'movo stays off, and nobody can use it until somebody starts it.' : 'The server keeps running, so everyone can still use movo.'} Open movo from the ${s.w ? 'desktop' : 'Applications folder'} to get this menu back.</p><div><button class="b" data-do="stay">Cancel</button><button class="b main" data-do="quitnow">Quit</button></div></div>`;
  /* Only whoever installed movo can read its key. Everybody else sees how it is doing and can open it */
  const on = s.state === 'running', mine = on && s.mine, [icon, b, small] = STATE[mine && s.paused ? 'paused' : s.state]();
  const look = !s.checked ? line(ic('refresh'), 'Check for updates', 'look') : s.trouble ? line(ic('warn'), 'Check for updates again', 'look', { sub: s.trouble }) : line(ic('refresh'), s.newer ? `${s.newer} is ready` : 'movo is up to date', 'look', { sub: s.newer ? 'Open movo to update' : `${s.version} is the newest version` });
  const parts = [[on && line(ic('open'), 'Open movo', 'open'), mine && (s.paused ? line(ic('play'), 'Resume downloads', 'pause') : line(ic('pause'), 'Pause downloads', 'pause')), s.state === 'stopped' && line(ic('play'), 'Start movo', 'wake')],
    [s.mine && line('', 'Start with the computer', 'boot', { check: s.boot }), mine && s.setupDone && line(ic('key'), 'New password for the owner', 'owner'), mine && look],
    [line(ic('close'), 'Quit this menu', 'quit', { sub: s.state === 'stopped' ? 'movo stays off' : 'The server keeps running' })]];
  return `<div class="su-menu ${s.w ? 'w' : 'm'}" role="menu" aria-label="movo"><div class="su-st">${icon}<span><b>${b}</b><small>${esc(s.oops || small)}</small></span></div>${parts.map((p) => p.filter(Boolean).join('')).filter(Boolean).join('<hr>')}</div>`;
}

/* ---------- Taking movo off this computer ---------- */
function gone() {
  if (s.at === 'done') return win('done', 'movo is gone from this computer', `<p class="soft">Your movies and series are where they were.${s.all ? '' : ` movo's own data is still in <span class="mono">${esc(s.data)}</span>. If you install movo again, it carries on from there.`}</p>`, btn('Close', 'close', { c: 'main' }));
  return win('where', 'Remove movo', `${s.refused ? note('Nothing was removed', 'Windows needs an administrator\'s permission to remove a service. Choose Remove to try again.') : s.wrong ? note(esc(s.wrong[0]), esc(s.wrong[1])) : ''}<p class="soft">The program and its Windows service go away. Your movies and series stay where they are.</p><label class="su-tick"><input type="checkbox" id="all" ${s.all ? 'checked' : ''} ${s.at === 'admin' ? 'disabled' : ''}><span>Remove movo's own data too<small>Accounts, requests, settings and backups. This can't be undone.</small></span></label>`,
    s.at === 'admin' ? btn('Removing', '', { off: true, c: 'busy', icon: '<i class="spin"></i>' }) : btn('Cancel', 'close') + btn('Remove', 'remove', { c: `main ${s.all ? 'danger' : ''}`, icon: ic('shield') }));
}

/* ---------- Drawing, and what a press does ---------- */
function draw() {
  const now = document.activeElement?.id, at = document.activeElement?.selectionStart, asked = !!root.querySelector('.alert');
  const had = !!document.getElementById('port');
  root.innerHTML = { setup, menu, gone }[s.face]();
  const again = now && document.getElementById(now);
  if (again) { again.focus(); if (at != null && again.setSelectionRange) again.setSelectionRange(at, at); }
  else if (s.ask && !asked) root.querySelector('.alert .b').focus();
  else if (s.taken && !had) document.getElementById('port').select();
  const box = root.firstElementChild, small = s.face === 'menu';
  call('size', { width: small ? (s.ask ? 340 : 290) + 48 : 500, height: small ? box.offsetHeight + 48 : [...box.children].reduce((n, e) => n + e.scrollHeight, 0), ask: !!s.ask });
}

/* What went wrong has its place in the menu: under the first line */
const ask = (name, more) => call(name, more).then((v) => { set({ oops: null, ...v }); return true; }).catch((e) => set({ oops: String(e) }));
const DO = {
  install: () => { set({ at: 'admin', refused: false, wrong: null }); call('install', { dir: s.dir }); },
  port: () => { if (!goodPort(s.typed, s.taken)) return; call('port', { port: +s.typed }); set({ taken: null, by: null }); },
  open: () => call('open'), close: () => call('close'), remove: () => { set({ at: 'admin', refused: false, wrong: null }); call('remove', { all: !!s.all }); },
  pause: () => ask('pause', { on: !s.paused }), boot: () => ask('boot', { on: !s.boot }), owner: () => ask('owner'), wake: () => ask('wake'), look: () => ask('look').then((ok) => ok && set({ checked: true })),
  quit: () => set({ ask: true }), stay: () => { set({ ask: false }); call('hide'); }, quitnow: () => call('quit'),
};
root.addEventListener('click', (e) => DO[e.target.closest('[data-do]')?.dataset.do]?.());
root.addEventListener('input', (e) => { if (e.target.id === 'port') set({ typed: e.target.value.trim() }); if (e.target.id === 'dir') s.dir = e.target.value; if (e.target.id === 'all') set({ all: e.target.checked }); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset?.enter) DO[e.target.dataset.enter]();
  if (s.face !== 'menu') return;
  if (e.key === 'Escape') s.ask ? DO.stay() : call('hide');
  const all = [...root.querySelectorAll('button')], i = all.indexOf(document.activeElement), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (step) { e.preventDefault(); all[((i < 0 && step < 0 ? 0 : i) + step + all.length) % all.length].focus(); }
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

/* The work reports as it goes: { i }, { taken, by, free }, { done: port }, { refused } or { wrong: [title, text] } */
tauri.event.listen('work', ({ payload: p }) => {
  if (p.i !== undefined) set(s.face === 'gone' ? {} : { at: 'copy', i: p.i });
  else if (p.taken) set({ at: 'copy', i: 2, taken: p.taken, by: p.by, typed: String(p.free) });
  else if (p.done !== undefined) set({ at: 'done', port: p.done, taken: null });
  else set({ at: 'where', taken: null, refused: !!p.refused, wrong: p.wrong });
});
tauri.event.listen('menu', ({ payload: p }) => set({ ...(p.opened ? { ask: false, checked: false, oops: null } : {}), ...p }));

const dark = matchMedia('(prefers-color-scheme: dark)'), theme = () => { document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light'; };
dark.addEventListener('change', theme); theme();
call('start').then((v) => { document.documentElement.dataset.face = v.face; set({ at: 'where', i: 0, ...v }); });
