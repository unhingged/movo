// What every page with nothing on it has to keep, in the prototype and in the real app
/** look: which pictures it has, "room", "grey", "film" or "strip". The words and the button are there, in view, and nothing lies over them. The pictures say nothing to a screen reader. */
export async function nothing(t, look, title) {
  await t.see(title);
  const read = () => t.page.evaluate(([scope, look]) => {
    const em = document.querySelector(scope).querySelector(`.em-${look}:not(.mo-fx *)`); if (!em) return { missing: true };
    const box = (e) => e.getBoundingClientRect(), say = em.querySelector('.em-say'), pics = [...em.children].filter((e) => e !== say), words = [...say.querySelectorAll('h2, p, a, button')], over = (a, b) => a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
    return {
      title: em.querySelector('h2').textContent, heading: em.querySelectorAll('h2').length, button: say.querySelectorAll('a, button').length > 0,
      inView: words.every((e) => { const b = box(e); return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth; }), covered: pics.some((p) => words.some((w) => over(box(p), box(w)))),
      quiet: pics.every((p) => p.getAttribute('aria-hidden') === 'true' && !p.querySelector('a, button, [tabindex]') && [...p.querySelectorAll('img')].every((i) => i.alt === '')),
      shown: look === 'film' || look === 'strip' ? [...em.querySelectorAll('canvas')].every((c) => 'moOn' in c.dataset) : em.querySelectorAll('img[data-mo-on]').length === 48,
      colour: getComputedStyle(em.querySelector('.em-ring img') ?? pics[0]).filter, sideways: document.documentElement.scrollWidth > innerWidth,
    };
  }, [t.scope, look]);
  let r; for (let i = 0; i < 50 && !(r = await read()).shown; i++) await t.page.waitForTimeout(100);
  t.is(r, { title, heading: 1, button: true, inView: true, covered: false, quiet: true, shown: true, colour: look === 'grey' ? 'grayscale(1)' : 'none', sideways: false }, `the empty page "${title}"`);
}

/** Whether the room or the strip moves: "running", "paused", or nothing where nothing can move. */
export const moving = (t) => t.page.evaluate((scope) => [...new Set([...document.querySelector(scope).querySelectorAll('.em-ring, .em-reel')].flatMap((e) => e.getAnimations().map((a) => a.playState)))].join(' '), t.scope);

/** In the real app: the pictures are only the ones beside the sign-in, and opening the page makes movo ask the movie database nothing. */
export async function kept(t) {
  if (!t.real) return;
  const asked = async () => (await (await t.page.request.get(`${t.at}/stage/state`)).json()).asked, before = await asked(), from = [];
  const note = (r) => { if (/\/api\/art\//.test(r.url())) from.push(new URL(r.url()).pathname); };
  t.page.on('request', note); await t.page.reload(); await t.page.locator('.em').first().waitFor(); await t.page.waitForTimeout(700); t.page.off('request', note);
  const door = (await t.api('GET', '/art/door')).map((p) => `/api/art/door/${p.id}`);
  t.is(from.filter((p) => p !== '/api/art/door' && !door.includes(p)), [], 'pictures that are not beside the sign-in'); t.is(await asked() - before, 0, 'questions to the movie database');
}

/** Lets the first entry arrive while the page is open: what was there moves by nothing, and the empty page is gone. */
export async function arrives(t, come, words, gone) {
  // The page itself glides in when somebody comes from another one. That is over before anything is measured
  await t.page.evaluate(async (scope) => { const at = () => { const b = document.querySelector(scope).querySelector('main h1').getBoundingClientRect(); return `${b.x} ${b.y}`; }; for (let same = 0, was = at(), i = 0; same < 12 && i < 240; i++) { await new Promise(requestAnimationFrame); const now = at(); same = now === was ? same + 1 : 0; was = now; } }, t.scope);
  await t.page.evaluate((scope) => {
    const head = document.querySelector(scope).querySelector('main h1'), at = () => { const b = head.getBoundingClientRect(); return `${Math.round(b.x)} ${Math.round(b.y)}`; }, first = at(); window.movoJumps = [];
    const look = () => { if (at() !== first && head.isConnected) window.movoJumps.push(at()); window.movoFrame = requestAnimationFrame(look); }; look();
    if (PerformanceObserver.supportedEntryTypes.includes('layout-shift')) (window.movoShifts = new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.value > .001) window.movoJumps.push(`${e.value.toFixed(4)} by ${e.sources.map((s) => s.node?.className || s.node?.nodeName).join(', ')}`); }))).observe({ type: 'layout-shift' });
  }, t.scope);
  await come(); await t.see(words); await t.page.waitForTimeout(500);
  const jumps = await t.page.evaluate(() => { cancelAnimationFrame(window.movoFrame); window.movoShifts?.disconnect(); return window.movoJumps; });
  t.is(jumps, [], 'jumps while the first entry arrives'); await t.gone(gone);
  await t.comes(() => t.page.evaluate((scope) => document.querySelector(scope).querySelectorAll('.em').length, t.scope), 0, 'empty pages that are left');
}

const TITLES = { dune: 'm-438631', 'past-lives': 'm-666277' };
/** Somebody asks for a title from another device. Dune stops at a question about its file name, Past Lives goes all the way. */
export async function asks(t, who, title = 'dune') {
  if (!t.real) { await t.proto(([who, title]) => { Movo.do.ask(Movo.stage.world.W, who, title); Movo.stage.draw(); }, [who, title]); return; }
  const stage = (await t.page.context().cookies()).find((c) => c.name === 'stage'), other = await t.page.context().browser().newContext();
  try {
    await other.addCookies([stage]); await other.request.get(`${t.at}/stage/as/${who}`);
    const r = await other.request.post(`${t.at}/api/requests`, { headers: { 'X-Movo': '1' }, data: { titleId: TITLES[title] } }); if (!r.ok()) throw new Error(`${title} can't be asked for: ${await r.text()}`);
  } finally { await other.close(); }
}
