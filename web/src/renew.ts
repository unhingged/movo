import type { createBrowserRouter } from 'react-router';

/* After an update the parts of a page that is still open are gone from the server, because every build names them anew. The first one that is
   missing loads the whole page again, at the address the person was going to. Once: if it goes wrong again right after, the page says so. */
const KEY = 'movo-renewed', SOON = 30_000;
const typed = new Map<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, string>();
let router: ReturnType<typeof createBrowserRouter>, tell: (text: string) => void = () => {}, busy: Promise<void> | undefined;

/** Resolves when the page won't be loaded again, and never when it will. */
export const renewing = () => busy ?? Promise.resolve();
/** How to say something. Talk gives it. */
export const tellBy = (say: (text: string) => void) => { tell = say; };

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const going = () => router.state.navigation.location;
/* An open sheet or question. A changed field counts too, unless the person is leaving its page anyway */
const unsaved = () => !!document.querySelector('#movo > .over') || (!going() && [...typed].some(([n, was]) => n.isConnected && n.value !== was));
const last = () => { try { return Number(sessionStorage.getItem(KEY)); } catch { return Date.now(); } };

async function renew() {
  // Without an answer from movo, all a new page could show is the browser's own error
  if (Date.now() - last() < SOON || !(await fetch('/', { cache: 'no-store' }).then((r) => r.ok, () => false))) return;
  if (unsaved()) tell('movo was updated. This page loads again when you are done here.');
  while (unsaved()) await wait(300);
  sessionStorage.setItem(KEY, String(Date.now()));
  const to = going(), path = to && to.pathname + to.search + to.hash;
  if (path && path !== location.pathname + location.search + location.hash) location.assign(path);
  else location.reload();
  await new Promise(() => {});
}

export function watchForUpdates(of: typeof router) {
  router = of;
  addEventListener('vite:preloadError', () => { busy ??= renew().finally(() => { busy = undefined; }); });
  addEventListener('focusin', ({ target: n }) => {
    for (const x of typed.keys()) if (!x.isConnected) typed.delete(x);
    if ((n instanceof HTMLInputElement || n instanceof HTMLTextAreaElement || n instanceof HTMLSelectElement) && !typed.has(n)) typed.set(n, n.value);
  });
}
