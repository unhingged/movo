// movo is updated while a page is open: the parts of the page have new names, and the old files are gone.   npm run update
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { build } from 'vite';
import { browser, PEOPLE, soon, stop, web, webkit } from './_open.mjs';

const out = mkdtempSync(join(tmpdir(), 'movo-update-')), assets = join(out, 'assets'); let good = 0, bad = 0, on = true;
const ok = (what, yes, but = '') => { if (yes) good++; else { bad++; console.log(`FAIL ${what}${but === '' ? '' : `: ${JSON.stringify(but)}`}`); } };
const fresh = () => build({ root: web, configFile: `${web}vite.config.ts`, logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });
const me = { person: { id: PEOPLE.owner[0], name: PEOPLE.owner[1], email: null, role: 'owner', skipsApproval: true, limit: null, via: 'movo', seenAt: null }, setupDone: true, serverName: 'Home', version: '0.1.0' }, TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' };
// Gives out the build as movo does: a missing part is a 404, any other address is the start page
const server = createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname; if (!on) { q.socket.destroy(); return; }
  if (/^\/(api|live)(\/|$)/.test(path)) { r.writeHead(path === '/api/me' ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify(path === '/api/me' ? me : { code: 'missing', message: "This isn't here.", field: null })); return; }
  const file = join(out, path), is = extname(path) && existsSync(file); if (path.startsWith('/assets') && !is) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'Content-Type': TYPES[extname(is ? file : 'index.html')] ?? 'application/octet-stream', 'Cache-Control': path.startsWith('/assets') ? 'max-age=31536000' : 'no-cache' }).end(readFileSync(is ? file : join(out, 'index.html')));
});
await new Promise((done) => server.listen(0, 'localhost', done)); const at = `http://localhost:${server.address().port}`; let turn = 0;
/* A new build of the same thing: every script has another name, and what names it says so */
const update = () => {
  const mark = `-v${++turn}`, names = readdirSync(assets).filter((f) => f.endsWith('.js')), next = (n) => n.replace(/(-v\d+)?\.js$/, `${mark}.js`), files = [join(out, 'index.html'), ...names.map((n) => join(assets, n))];
  for (const f of files) { let s = readFileSync(f, 'utf8'); for (const n of names) s = s.replaceAll(n, next(n)); writeFileSync(f, s); } for (const n of names) renameSync(join(assets, n), join(assets, next(n)));
};
const lose = (part) => readdirSync(assets).filter((f) => f.startsWith(`${part}-`) && f.endsWith('.js')).forEach((f) => rmSync(join(assets, f)));
// Everything a page is made of has come. On a slow computer a part can still be on its way when the menu is there, and then an update would take it away
const there = (p) => p.waitForLoadState('networkidle');
const open = async (path) => { const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } }), p = await ctx.newPage(); p.setDefaultTimeout(6000); p.loads = 0; p.on('request', (q) => { if (q.isNavigationRequest()) p.loads++; }); await p.goto(at + path); await p.waitForSelector('.side'); await there(p); return p; };
const path = (p) => new URL(p.url()).pathname, menu = (p, name) => p.locator('.side').getByRole('link', { name }).click();
const part = async (name, run) => { try { await run(); } catch (e) { bad++; console.log(`FAIL ${name}: ${e.message.split('\n')[0]}`); } finally { on = true; } };

try {
  await fresh();
  await part('the next page', async () => {
    const p = await open('/discover'); update(); await menu(p, 'People'); await p.waitForURL('**/people'); await p.waitForSelector('h1:has-text("People")'); await soon(() => p.loads, (n) => n > 1); await there(p);
    ok('the next page opens where one was going', path(p) === '/people', path(p)); ok('and movo is loaded again once', p.loads === 2, p.loads); await menu(p, 'Library'); await p.waitForURL('**/library'); await p.waitForTimeout(300); ok('after that everything is as before', p.loads === 2, p.loads);
    await p.goBack(); await p.waitForURL('**/people'); ok('and one can go back', await p.locator('h1:has-text("People")').count() === 1); await p.context().close();
  });
  // A browser that kept the part from before doesn't even need to load anything. This one has forgotten it
  await part('the way back', async () => {
    const p = await open('/people'); await menu(p, 'Library'); await p.waitForURL('**/library'); await p.reload(); await p.waitForSelector('.side'); await there(p); const n = p.loads; update(); if (!webkit) await (await p.context().newCDPSession(p)).send('Network.clearBrowserCache'); await p.goBack(); await p.waitForSelector('h1:has-text("People")'); await soon(() => p.loads, (x) => webkit || x > n); await there(p); ok('Back works after an update too', path(p) === '/people' && p.loads <= n + 1 && (webkit || p.loads > n), [path(p), p.loads - n]); await p.context().close();
  });
  await part('an open sheet', async () => {
    const p = await open('/kit-none'); await p.locator('.side .me button').click(); await p.waitForSelector('.sheet'); update();
    // Something in the app wants to go on by itself, while the sheet is open
    await p.evaluate(() => document.querySelector('.side a[href="/library"]').click()); await p.waitForSelector('.toast'); ok('it is said', /movo was updated/.test(await p.innerText('.toast')), await p.innerText('.toast')); await p.waitForTimeout(1000); ok('an open sheet stays', await p.locator('.sheet').count() === 1 && p.loads === 1, p.loads);
    await p.keyboard.press('Escape'); await p.waitForURL('**/library'); await p.waitForSelector('.side'); await soon(() => p.loads, (n) => n > 1); await there(p); ok('and once it is closed the page goes on', p.loads === 2, p.loads); await p.context().close();
  });
  await part('something typed', async () => {
    const p = await open('/search'), field = p.locator('main input').first(); await field.click(); await field.fill('dune'); await p.waitForTimeout(500); update();
    await p.locator('.side .me button').click(); await p.waitForSelector('.toast'); await p.waitForTimeout(900); ok('what is typed stays', await field.inputValue() === 'dune' && p.loads === 1, p.loads); await field.fill(''); await soon(() => p.loads, (n) => n > 1); await there(p); await p.waitForSelector('.side'); ok('and once it is gone the page is loaded again', p.loads === 2, p.loads); await p.context().close();
  });
  await part('movo is off', async () => {
    const p = await open('/discover'); on = false; await menu(p, 'People'); await p.waitForSelector('text=Load it again'); ok("without movo the page isn't thrown away", p.loads === 1, p.loads); await p.context().close();
  });
  await part('a part that stays away', async () => {
    const p = await open('/discover'); update(); lose('People'); await menu(p, 'People'); await p.waitForSelector('text=Load it again'); await p.waitForTimeout(1500); ok('it never goes round and round', p.loads === 2, p.loads); ok('the menu stays', await p.locator('.side').count() === 1); await p.context().close();
  });
} catch (e) { bad++; console.log(`FAIL the web app doesn't build: ${e.message.split('\n').slice(0, 3).join(' ')}`); }
server.close(); server.closeAllConnections(); rmSync(out, { recursive: true, force: true }); await stop(); console.log(`${good} ok, ${bad} failed`); process.exit(bad ? 1 : 0);
