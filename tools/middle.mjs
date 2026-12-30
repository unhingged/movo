// Checks where pages stand in a wide window: the column in the middle of the room beside the sidebar, the title and the buttons above it
// on its edges, a message that has the page to itself in the middle of it, windows in the middle of everything, and nothing to scroll sideways.
// Every page of tools/stage/pages.json and every empty page below, at four widths, in the prototype and in the real app.
//
//   node tools/middle.mjs [name ...]         a name may end with *, such as title*
//   --proto                                  only the prototype, without a stage
//   --at http://localhost:6710               another stage
//   --bars                                   with scrollbars that take room, as on Windows or with a mouse on a Mac
//   --webkit                                 in Safari's engine
//   --pictures <folder>                      and a picture of each
//
// Needs Playwright: web/node_modules/playwright-core, or MOVO_PLAYWRIGHT="folder of playwright-core".
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { youtube } from './youtube.mjs';

/** Pages with nothing on them. set: what is taken out of the prototype's world. none: which answers of the real movo come back empty. */
const E = (name, view, real, o = {}) => ({ name: `empty-${name}`, proto: `world=home&screens=web:${o.as ?? 'nora'}:${view}`, world: 'home', real, ...o, as: `/stage/as/${o.as ?? 'nora'}` });
const EMPTY = [
  E('requests', 'requests', '/requests', { set: 'W.requests = [];', none: ['requests'] }), E('mine', 'mine', '/mine', { as: 'aron', set: 'W.requests = [];', none: ['requests'] }),
  E('downloads', 'activity', '/downloads', { set: 'W.requests = []; W.have = {};', none: ['requests', 'downloads'] }), E('indexers', 'indexers', '/indexers', { set: 'W.indexers = [];', none: ['indexers'] }),
  E('library', 'library', '/library', { set: 'W.have = {}; W.review = [];', none: ['library', 'checks'] }), E('library-aron', 'library', '/library', { as: 'aron', set: 'W.have = {};', none: ['library'] }),
  E('request-gone', 'request:id:nope', '/requests/nope'), E('person-gone', 'person:id:nope', '/people/nope'), E('indexer-gone', 'indexer:id:nope', '/indexers/nope'), E('title-gone', 'title:id:nope', '/title/m-1'), E('address', '', '/nothing/here', { proto: null }),
  E('search', 'search', '/search?q=zzqqxx', { type: 'zzqqxx' }), E('found', 'search', '/search?q=du', { type: 'du' }), E('person', 'search', '/search?q=song', { type: 'song' }), E('genre', 'search', '/search', { press: ['.se-genres :is(a, button) >> nth=0'] }),
];
const WIDTHS = [1440, 1920, 2560, 3440], HEIGHTS = [900, 1080, 1440, 1440];

const root = fileURLToPath(new URL('..', import.meta.url)), only = [], o = {};
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (/^--(proto|bars|webkit)$/.test(a)) o[a.slice(2)] = true; else if (a.startsWith('--')) o[a.slice(2)] = process.argv[++i]; else only.push(a); }
const from = process.env.MOVO_PLAYWRIGHT || `${root}web/node_modules/playwright-core`, pw = createRequire(`${from}/package.json`)(from);
const store = `${homedir()}/Library/Caches/ms-playwright`, shells = existsSync(store) ? readdirSync(store).filter((d) => d.startsWith('chromium_headless_shell-')).sort() : [];
const shell = shells.length ? readdirSync(`${store}/${shells.at(-1)}`).map((d) => `${store}/${shells.at(-1)}/${d}/chrome-headless-shell`).find(existsSync) : undefined;
const browser = o.webkit ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: shell, ignoreDefaultArgs: ['--hide-scrollbars'] });
const plan = JSON.parse(readFileSync(`${root}tools/stage/pages.json`, 'utf8')), at = o.at ?? plan.at, proto = o.prototype ?? `${root}prototype`;
const ALONE = `.board-header, .cases, .strip, .wire, .slot > header, .slot:not(.webby), .slot.webby ~ .slot.webby { display: none !important; }
  .slot.webby .web { position: fixed !important; inset: 0; z-index: 99; width: auto !important; height: auto !important; border-radius: 0 !important; box-shadow: none !important; }`;

/* On a Mac they lie on top of the page unless they have a look of their own */
const BARS = o.bars ? '* { scrollbar-width: auto !important; scrollbar-color: auto !important; } :is(main, .su-in, .bare)::-webkit-scrollbar { width: 14px; }' : '';

/** Runs in the page: what doesn't stand where it should, and where the column is. */
const measure = () => {
  const bad = [], web = document.querySelector('.slot.webby .web') ?? document.querySelector('.mv.web') ?? document.querySelector('.mv'), all = (q, e = web) => [...e.querySelectorAll(q)], r = (n) => Math.round(n * 10) / 10;
  const seen = (e) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 0 && getComputedStyle(e).clipPath === 'none' && getComputedStyle(e).position !== 'absolute'; };
  const box = (...l) => { const b = l.map((e) => e.getBoundingClientRect()); return { l: Math.min(...b.map((x) => x.left)), r: Math.max(...b.map((x) => x.right)), t: Math.min(...b.map((x) => x.top)), b: Math.max(...b.map((x) => x.bottom)) }; };
  /* What is inside the padding, without a scrollbar */
  const inner = (e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e), l = b.left + e.clientLeft; return { l: l + parseFloat(c.paddingLeft), r: l + e.clientWidth - parseFloat(c.paddingRight), t: b.top, b: b.top + e.clientHeight }; };
  const same = (a, b, what) => { if (Math.abs(a - b) > 1) bad.push(`${what}: ${r(a)} and ${r(b)}`); }, middle = (a, room, what) => same(a.l - room.l, room.r - a.r, `${what} has left and right`);
  const main = web.querySelector('main:not(.me-in, .su-mid, .su-one)'), mid = web.querySelector('.su-mid'), whole = web.getBoundingClientRect(); let col, room;
  const alone = (e, top, bottom, what, parts = e.children) => { const b = box(...[...parts].filter(seen)), over = b.t - top, under = bottom - b.b; middle(b, room, what); if (under < over - 1 || under > over + 110) bad.push(`${what} has above and below: ${r(over)} and ${r(under)}`); };
  if (main) {
    const bar = main.querySelector(':scope > .topbar'), body = main.querySelector(':scope > .content'); room = inner(main);
    if (body) {
      // An empty page with pictures takes the whole room. Its words stand in the middle, and only the title keeps to the column
      const em = body.querySelector(':scope > .em:not(.em-strip):only-child');
      const own = [...(body.querySelector(':scope > .se') ?? body).children], text = own.filter((e) => e !== em && seen(e) && !e.matches('.me-lead') && !e.querySelector(':scope > .me-shelf')); col = body.querySelector(':scope > .se') ? box(text[0]) : inner(em ? bar : body); middle(col, room, 'the column');
      const film = body.querySelector('.ti-body');
      if (!body.matches('.wide') || body.querySelector(':scope > .se') || film) for (const e of film ? all('.ti-said, .ti-text, .ti-eps, .me-sec > header, .ti-credit', film).filter(seen) : text) { const b = box(e); if (!e.matches('p')) same(b.l, col.l, `.${e.className || e.tagName} and the column begin at`); if (b.r > col.r + 1) bad.push(`.${e.className || e.tagName} is wider than the column: ${r(b.r)} and ${r(col.r)}`); }
      const heads = [...bar.children].flatMap((e) => (e.matches('.tools') ? [...e.children] : e)).filter(seen), tools = [...bar.querySelector('.tools').children].filter(seen); same(box(heads[0]).l, col.l, 'the title and the column begin at'); if (tools.length) same(box(...tools).r, col.r, 'the buttons and the column end at'); same(box(bar).r - box(bar).l, main.clientWidth - (room.l - main.getBoundingClientRect().left), 'the bar and the room are wide');
      if (body.querySelector(':scope > .se') || film) for (const e of all('.me-shelf', body)) if (!e.scrollLeft) same(box(e.firstElementChild).l, col.l, 'a row of posters and the column begin at');
      const lone = body.querySelector(':scope > .empty:only-child, :scope > .as > .as-end:last-child');
      // The round room goes up to the top of the window, and its words stand in the middle of it. In the strip of lines, strip and words belong together
      if (em) alone(em, bar.getBoundingClientRect().bottom, room.b, 'the message', em.matches('.em-film') ? em.children : em.querySelectorAll('.em-say'));
      if (lone) alone(lone, bar.getBoundingClientRect().bottom, room.b, 'the message'); if (lone || em) { if (main.scrollHeight > main.clientHeight) bad.push('the message has a page that scrolls'); }
    }
    if (main.scrollWidth > main.clientWidth) bad.push(`the page scrolls sideways by ${main.scrollWidth - main.clientWidth}`);
  } else if (mid) {
    const part = mid.querySelector('.su-in'), foot = mid.querySelector('footer'), b = [...part.children].filter(seen), buttons = all('button, a.b', foot).filter(seen); room = inner(mid); col = box(...b.filter((e) => e.offsetWidth > 540)); middle(col, room, 'the column'); for (const e of b) same(box(e).l, col.l, `.${e.className || e.tagName} and the column begin at`);
    if (buttons.length) same(box(...buttons).r, col.r, 'the buttons and the column end at'); if (part.scrollWidth > part.clientWidth) bad.push('the step scrolls sideways');
  } else {
    const door = web.querySelector('.me-in'), one = web.querySelector('.su-one > .empty, .bare > .empty'), wall = web.querySelector('.me-wall'); room = { l: wall ? box(wall).r : whole.left, r: whole.right };
    if (door) { col = box(...[...door.children].filter(seen)); middle(col, room, 'the form'); same(col.t - whole.top, whole.bottom - col.b, 'the form has above and below'); } else if (one) { col = box(...[...one.children].filter(seen)); alone(one, whole.top, whole.bottom, 'the message'); }
  }
  for (const e of all('.sheet, .alert, .toast')) { const b = box(e); same(b.l - whole.left, whole.right - b.r, `.${e.className} has left and right`); if (!e.matches('.toast')) same(b.t - whole.top, whole.bottom - b.b, `.${e.className} has above and below`); }
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the window scrolls sideways');
  if (web.textContent.includes("isn't drawn yet")) bad.push('the prototype has no such screen');
  if (!col) bad.push('nothing to measure');
  return { bad, col: col && [r(col.l - room.l), r(col.r - col.l), r(room.r - col.r)] };
};

const empty = (x) => (Array.isArray(x) ? [] : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, empty(v)])) : typeof x === 'number' ? 0 : x);
const settle = async (x) => { await x.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {}); await x.waitForFunction(() => ![...document.querySelectorAll('.loading')].some((e) => e.getClientRects().length), null, { timeout: 10_000 }).catch(() => {}); await x.waitForTimeout(250); };
if (o.pictures) mkdirSync(o.pictures, { recursive: true });
async function widths(x, side, name) {
  const lines = [], cols = [];
  for (const [i, w] of WIDTHS.entries()) { await x.setViewportSize({ width: w, height: HEIGHTS[i] }); await x.waitForTimeout(150); const { bad, col } = await x.evaluate(measure); cols.push(col ? col.join(' ') : 'none'); lines.push(...bad.map((b) => `${w}: ${b}`)); if (o.pictures) await x.screenshot({ path: `${o.pictures}/${name}-${w}-${side}.png` }); }
  return { lines: lines.map((l) => `       ${side}, ${l}`), cols: `${side} ${cols.join(', ')}` };
}
const press = async (x, steps, where) => { for (const s of steps ?? []) { await x.locator(where).locator(s).first().click(); await x.waitForTimeout(400); } };

async function one(p, again = 0) {
  const look = { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }, said = [];
  if (p.proto) { const c = await browser.newContext(look); await youtube(c); const x = await c.newPage(); x.setDefaultTimeout(5000);
    try { await x.goto(`file://${proto}/try.html?still&${p.proto}`); await x.addStyleTag({ content: ALONE + BARS }); if (p.set) await x.evaluate((s) => { const { stage } = window.Movo; new Function('W', 'c', s)(stage.world.W, stage.screens.find((q) => q.kind === 'web')); stage.draw(); }, p.set); if (p.type) await x.locator('.slot.webby input').first().fill(p.type); await settle(x); await press(x, p.press, '.slot.webby'); said.push(await widths(x, 'prototype', p.name)); } catch (e) { said.push({ lines: [`       prototype, ${e.message.split('\n')[0]}`], cols: '' }); } finally { await c.close(); } }
  if (!o.proto) { const c = await browser.newContext(look); await youtube(c, p.tube); const x = await c.newPage(), mine = async () => (await c.cookies()).find((k) => k.name === 'stage')?.value; x.setDefaultTimeout(5000); let had;
    try {
      let r; for (let i = 0; i < 40; i++) { r = await x.request.post(`${at}/stage/${p.case ? `case/${p.case}` : `world/${p.world}`}`, { timeout: 120_000 }); if (r.status() !== 503) break; await x.waitForTimeout(3000); } if (!r.ok()) throw new Error(`the stage answers ${r.status()}`); const start = await r.json(), as = p.as ?? (start.as && `/stage/as/${start.as}`); had = await mine(); if (as) await x.goto(at + as);
      if (p.none) await x.route((u) => p.none.some((n) => u.pathname.startsWith(`/api/${n}`)), async (q) => { const a = await q.fetch(); await q.fulfill({ response: a, json: empty(await a.json()) }); });
      await x.goto(at + (p.real ?? start.path)); if (o.bars) await x.addStyleTag({ content: BARS }); await settle(x); await press(x, p.pressReal ?? p.press, 'body'); await settle(x); said.push(await widths(x, 'movo', p.name));
    } catch (e) { said.push({ lines: [`       movo, ${e.message.split('\n')[0]}`], cols: '' }); } finally { const lost = had && had !== await mine().catch(() => had); await c.close(); if (lost && again < 4) return one(p, again + 1); } }
  const lines = said.flatMap((s) => s.lines); console.log(`${lines.length ? 'FAIL' : 'ok  '} ${p.name.padEnd(24)} ${said.map((s) => s.cols).join('   ')}${lines.length ? `\n${lines.join('\n')}` : ''}`); return !lines.length;
}

const jobs = [...plan.pages, ...EMPTY].filter((p) => !only.length || only.some((n) => (n.endsWith('*') ? p.name.startsWith(n.slice(0, -1)) : p.name === n))).filter((p) => p.proto || !o.proto); let next = 0, fine = 0;
console.log('Left of the column, the column, right of it, at 1440, 1920, 2560 and 3440'); await Promise.all(Array.from({ length: +(o.lanes ?? (o.proto ? 10 : 6)) }, async () => { while (next < jobs.length) if (await one(jobs[next++])) fine++; }));
await browser.close(); console.log(`${fine} of ${jobs.length} pages stand in the middle`); process.exit(fine === jobs.length ? 0 : 1);
