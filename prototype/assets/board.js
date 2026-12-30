/* The top bar and the light or dark switch. A new board is one entry in BOARDS.
   The counts come from open.js, so they always equal the items on the page. */
(function () {
  const open = window.MovoOpen || { waiting: [], todo: [] };
  // The planning boards aren't part of the repository. Without them only the prototype is left
  const BOARDS = !window.MovoOpen ? [['Try it', 'try.html']] : [['Overview', 'index.html'], ['Try it', 'try.html'], ['Phone', 'phone.html'], ['TV', 'tv.html'], ['Sign in', 'signin.html'], ['Features', 'features.html'], ['Indexers', 'indexers.html'], ['Subtitles', 'subtitles.html'], ['Empty pages', 'empty.html'], ['Keys', 'keys.html'], ['Player', 'player.html'], ['Icon', 'logo.html'], ['Competition', 'competition.html'], ['Stack', 'stack.html'], ['Platforms', 'platforms.html'], ['Waiting for you', 'waiting.html', open.waiting.length], ['To do', 'todo.html', open.todo.length]];
  const q = new URLSearchParams(location.search).get('theme'), sys = matchMedia('(prefers-color-scheme: dark)');
  let set = null; try { set = localStorage.getItem('movo-theme'); } catch (e) { /* private window */ }
  let forced = q;
  const now = () => forced || set || (sys.matches ? 'dark' : 'light');
  const paint = () => { document.documentElement.dataset.theme = now(); document.querySelectorAll('.theme button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === now())); };
  paint(); sys.addEventListener('change', paint);
  document.addEventListener('DOMContentLoaded', () => {
    const h = document.querySelector('.board-header'), here = location.pathname.split('/').pop() || 'index.html';
    h.innerHTML = `<a class="mark" href="index.html">movo</a><nav aria-label="Boards">${BOARDS.map(([l, f, n]) => `<a href="${f}"${f === here ? ' aria-current="page"' : ''}>${l}${n ? `<small>${n}</small>` : ''}</a>`).join('')}</nav><div class="theme" role="group" aria-label="Appearance"><button data-t="light">Light</button><button data-t="dark">Dark</button></div>`;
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
