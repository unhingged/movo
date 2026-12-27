// The page works without this: then all three kinds of computer are there, one below the other.
const all = (what) => [...document.querySelectorAll(what)], page = document.querySelector('main'), dark = matchMedia('(prefers-color-scheme: dark)');
const theme = () => { document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light'; }; dark.addEventListener('change', theme); theme();
for (const i of all('[data-i]')) i.outerHTML = `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${window.MovoIcons[i.dataset.i]}</svg>`;

// ---------- Which computer: the one in the address, or the one this is opened on ----------
const kinds = ['windows', 'mac', 'docker'], here = () => (kinds.includes(location.hash.slice(1)) ? location.hash.slice(1) : /Mac|iPhone|iPad/.test(navigator.userAgent) ? 'mac' : /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) ? 'docker' : 'windows');
const show = () => { const now = here(); for (const k of kinds) document.getElementById(k).hidden = k !== now; for (const b of all('[data-os]')) b.setAttribute('aria-pressed', b.dataset.os === now); };
for (const b of all('[data-os]')) b.addEventListener('click', () => { history.replaceState(null, '', `#${b.dataset.os}`); show(); }); addEventListener('hashchange', show); show();

// ---------- Copy ----------
let gone; const toast = (text) => { const at = document.querySelector('.toast-here'); at.innerHTML = `<div class="toast"><span>${text}</span></div>`; clearTimeout(gone); gone = setTimeout(() => { at.innerHTML = ''; }, 2600); };
const text = { yaml: () => `${all('#yaml pre').map((p) => p.textContent).join('\n')}\n`, run: () => document.getElementById('run').textContent };
for (const b of all('[data-copy]')) b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(text[b.dataset.copy]()); toast('Copied'); } catch { getSelection().selectAllChildren(document.getElementById(b.dataset.copy)); toast('Press Control C to copy it'); } });

// ---------- Another port ----------
const port = document.getElementById('port'), bad = document.getElementById('bad'), line = all('#yaml pre').find((p) => p.textContent.includes('ports:'));
const use = (n) => { line.textContent = line.textContent.replace(/"\d+:6686"/, `"${n}:6686"`); for (const p of all('[data-port]')) p.textContent = n; };
const look = () => { const n = port.value.trim(), ok = /^\d{4,5}$/.test(n) && +n >= 1024 && +n <= 65535 && n !== '6686'; bad.hidden = ok; port.setAttribute('aria-invalid', !ok); port.closest('.field').classList.toggle('wrong', !ok); if (ok) use(n); };
port.addEventListener('input', look); document.querySelector('details').addEventListener('toggle', (e) => (e.target.open ? look() : use(6686)));

// ---------- Before the first release nothing here leads anywhere ----------
const out = document.body.dataset.out !== 'no'; document.getElementById('out').hidden = out;
for (const b of all('[data-get]')) { b.disabled = !out; b.addEventListener('click', () => { location.href = b.dataset.get; }); }
