/* The top bar and the light or dark switch. A new board is one entry in BOARDS.
   The counts come from open.js, so they always equal the items on the page. */
(function () {
  const open = window.MovoOpen || { waiting: [], todo: [] };
  // The planning boards aren't part of the repository. Without them only the prototype is left
  const BOARDS = !window.MovoOpen ? [['Try it', 'try.html']] : [['Overview', 'index.html'], ['Try it', 'try.html'], ['Phone', 'phone.html'], ['TV', 'tv.html'], ['Sign in', 'signin.html'], ['Features', 'features.html'], ['Indexers', 'indexers.html'], ['Subtitles', 'subtitles.html'], ['Empty pages', 'empty.html'], ['Keys', 'keys.html'], ['Player', 'player.html'], ['Movie and series', 'title.html'], ['Top of Home', 'featured.html'], ['Apple TV app', 'appletv.html'], ['Icon', 'logo.html'], ['Avatars', 'avatars.html'], ['Reconnect', 'reconnect.html'], ['Several homes', 'homes.html'], ['Versions', 'versions.html'], ['Widgets', 'widgets.html'], ['Kept pictures', 'pictures.html'], ['Competition', 'competition.html'], ['Stack', 'stack.html'], ['Another language', 'rewrite.html'], ['Platforms', 'platforms.html'], ['Waiting for you', 'waiting.html', open.waiting.length], ['To do', 'todo.html', open.todo.length]];
  const q = new URLSearchParams(location.search).get('theme'), sys = matchMedia('(prefers-color-scheme: dark)');
  let set = null; try { set = localStorage.getItem('movo-theme'); } catch (e) { /* private window */ }
  let forced = q;
  const now = () => forced || set || (sys.matches ? 'dark' : 'light');
  const paint = () => { document.documentElement.dataset.theme = now(); document.querySelectorAll('.theme button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === now())); };
  paint(); sys.addEventListener('change', paint);
  document.addEventListener('DOMContentLoaded', () => {
    const h = document.querySelector('.board-header'), here = location.pathname.split('/').pop() || 'index.html';
    h.innerHTML = `<a class="mark" href="index.html"><svg viewBox="0 0 250.3 78" role="img" aria-label="movo" fill="currentColor"><g transform="translate(-10.74 -5.8) scale(0.8)"><path fill="#e67f2e" d="M21.53 25.19A7 7 0 0 1 34.26 22.81L46.11 41.13A3 3 0 0 0 48.63 42.5L53.68 42.5A1.6 1.6 0 0 1 55.27 44.3L52.81 63.57A7 7 0 0 1 50.74 67.71L40.42 77.7A9 9 0 0 0 38.06 86.73L39.58 91.84A3.2 3.2 0 0 1 34.16 94.92L17.96 77.43A17 17 0 0 1 13.79 62.42ZM98.47 25.19A7 7 0 0 0 85.74 22.81L73.89 41.13A3 3 0 0 1 71.37 42.5L66.32 42.5A1.6 1.6 0 0 0 64.73 44.3L67.19 63.57A7 7 0 0 0 69.26 67.71L79.58 77.7A9 9 0 0 1 81.94 86.73L80.42 91.84A3.2 3.2 0 0 0 85.84 94.92L102.04 77.43A17 17 0 0 0 106.21 62.42Z"/><path d="M54.35 87.92A4.4 4.4 0 0 1 57.95 81L62.05 81A4.4 4.4 0 0 1 65.65 87.92L63.6 90.85A4.4 4.4 0 0 1 56.4 90.85Z"/></g><path fill-rule="evenodd" d="M85.46 20.6A2.6 2.6 0 0 1 88.06 18H135.06A2.6 2.6 0 0 1 137.66 20.6V57.4A2.6 2.6 0 0 1 135.06 60H129.26A2.6 2.6 0 0 1 126.66 57.4V33.8A4.8 4.8 0 0 0 117.06 33.8V57.4A2.6 2.6 0 0 1 114.46 60H108.66A2.6 2.6 0 0 1 106.06 57.4V33.8A4.8 4.8 0 0 0 96.46 33.8V57.4A2.6 2.6 0 0 1 93.86 60H88.06A2.6 2.6 0 0 1 85.46 57.4ZM176.85 21.44A2.6 2.6 0 0 1 179.31 18L186.42 18A2.6 2.6 0 0 1 188.88 19.76L196.18 41.2L203.48 19.76A2.6 2.6 0 0 1 205.94 18L213.05 18A2.6 2.6 0 0 1 215.51 21.44L202.98 58.24A2.6 2.6 0 0 1 200.52 60L191.84 60A2.6 2.6 0 0 1 189.38 58.24ZM142.06 35A17.5 17.5 0 0 1 177.06 35V43A17.5 17.5 0 0 1 142.06 43ZM153.46 34.6A6.1 6.1 0 0 1 165.66 34.6V43.4A6.1 6.1 0 0 1 153.46 43.4ZM215.3 35A17.5 17.5 0 0 1 250.3 35V43A17.5 17.5 0 0 1 215.3 43ZM226.7 34.6A6.1 6.1 0 0 1 238.9 34.6V43.4A6.1 6.1 0 0 1 226.7 43.4Z"/></svg></a><nav aria-label="Boards">${BOARDS.map(([l, f, n]) => `<a href="${f}"${f === here ? ' aria-current="page"' : ''}>${l}${n ? `<small>${n}</small>` : ''}</a>`).join('')}</nav><div class="theme" role="group" aria-label="Appearance"><button data-t="light">Light</button><button data-t="dark">Dark</button></div>`;
    h.querySelector('.theme').onclick = (e) => { const t = e.target.dataset.t; if (!t) return; set = t; forced = null; try { localStorage.setItem('movo-theme', t); } catch (x) { /* same */ } paint(); };
    const cur = h.querySelector('[aria-current]'); if (cur) cur.parentElement.scrollLeft = cur.offsetLeft - cur.parentElement.offsetLeft - 90;
    for (const kind of ['waiting', 'todo']) {
      document.querySelectorAll(`[data-count="${kind}"]`).forEach((el) => { el.textContent = open[kind].length; });
      const list = document.querySelector(`[data-list="${kind}"]`); if (list) list.innerHTML = open[kind].map((i) => `<li id="${i.id}"><b>${i.title}</b>${i.body.map((p) => `<p>${p}</p>`).join('')}</li>`).join('');
      const top = document.querySelector(`[data-top="${kind}"]`); if (top) top.innerHTML = open[kind].slice(0, 3).map((i) => `<li>${i.title}</li>`).join('');
    }
    paint();
  });
})();
