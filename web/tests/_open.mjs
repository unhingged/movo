// What the frame's checks share: a browser (BROWSER=webkit for Safari's), the web app from its own dev server, and an answer for everything it asks movo.
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

// How long a step waits until something is there. The computers of GitHub are slow, and some tests open twenty pages at once
const PATIENCE = process.env.CI ? 20_000 : 5000;

/** Reads until it fits, for as long as a step may take, and gives what it read last: ok('…', await soon(read, fits) …). Never a pause and then one look, because no pause is long enough on a busy computer. */
export async function soon(read, fits) { const until = Date.now() + PATIENCE; for (;;) { const now = await read(); if (fits(now) || Date.now() > until) return now; await new Promise((r) => setTimeout(r, 40)); } }
/** Nothing on the page is about to move or still moves, three times in a row. */
export const calm = (p) => p.waitForFunction(() => { const moves = document.getAnimations().some((a) => a.timeline === document.timeline && (a.pending || a.playState === 'running') && a.effect.getComputedTiming().endTime !== Infinity); window.movoCalm = moves ? 0 : (window.movoCalm ?? 0) + 1; if (window.movoCalm < 3) return false; window.movoCalm = 0; return true; });

export const web = fileURLToPath(new URL('..', import.meta.url)), root = fileURLToPath(new URL('../..', import.meta.url));
const from = process.env.MOVO_PLAYWRIGHT || `${web}node_modules/playwright-core`, pw = createRequire(`${from}/package.json`)(from);
const store = `${homedir()}/Library/Caches/ms-playwright`, shells = existsSync(store) ? readdirSync(store).filter((d) => d.startsWith('chromium_headless_shell-')).sort() : [];
const shell = shells.length ? readdirSync(`${store}/${shells.at(-1)}`).map((d) => `${store}/${shells.at(-1)}/${d}/chrome-headless-shell`).find(existsSync) : undefined;

const vite = await createServer({ root: web, configFile: `${web}vite.config.ts`, logLevel: 'silent', server: { port: +(process.env.PORT ?? 5391), strictPort: true, proxy: {}, hmr: { overlay: false }, watch: null } });
await vite.listen();
export const at = `http://localhost:${vite.config.server.port}`;
const safari = existsSync(store) && readdirSync(store).filter((d) => /^webkit-\d+$/.test(d)).sort().at(-1);
export const webkit = process.env.BROWSER === 'webkit', browser = await (webkit ? pw.webkit.launch({ executablePath: safari ? `${store}/${safari}/pw_run.sh` : undefined }) : pw.chromium.launch({ executablePath: shell }));
// SLOW=300: everything a test asks or presses comes that much later, as on a busy computer, while the page itself goes on as always. What only passes because this side is quick fails then, every time
if (process.env.SLOW) { const c = browser._connection, send = c.sendMessageToServer; c.sendMessageToServer = async function (who, ...more) { if (who._type !== 'Route' && who._type !== 'Request') await new Promise((r) => setTimeout(r, +process.env.SLOW)); return send.call(this, who, ...more); }; }
export const stop = async () => { await browser.close(); await vite.close(); };

export const PEOPLE = { owner: ['nora', 'Nóra'], admin: ['nora', 'Nóra'], member: ['aron', 'Áron'], viewer: ['mate', 'Máté'] };
/** The web app with somebody signed in. asks: what movo answers to an address, everything else is a plain 404 with a message. */
export async function app({ role = 'owner', done = true, width = 1440, height = 900, dark = false, less = false, asks = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', reducedMotion: less ? 'reduce' : 'no-preference' }), page = await ctx.newPage(), errors = [];
  const [id, name] = PEOPLE[role] ?? [], me = { person: role && { id, name, email: null, role, skipsApproval: true, limit: null, via: 'movo', seenAt: null }, setupDone: done, serverName: 'Home', version: '0.1.0' };
  page.setDefaultTimeout(PATIENCE); page.setDefaultNavigationTimeout(20_000); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await page.route((u) => /^\/(api|live)(\/|$)/.test(u.pathname), (r) => {
    const u = new URL(r.request().url()), ask = asks[u.pathname.replace(/^\/api/, '')];
    if (ask) return ask(r, me);
    if (u.pathname === '/api/me') return r.fulfill({ json: me });
    // The setup waits until every part has said whether it has a step
    if (u.pathname === '/api/subtitles') return r.fulfill({ json: { available: false, service: 'off', home: [], mine: [] } });
    const art = u.pathname.match(/^\/api\/art\/([\w-]+)\/poster$/), file = art && `${root}prototype/demo/posters/${art[1]}.jpg`;
    return file && existsSync(file) ? r.fulfill({ path: file }) : r.fulfill({ status: 404, json: { code: 'missing', message: "This isn't here.", field: null } });
  });
  return { page, errors, me, close: () => ctx.close() };
}

/** The prototype, with only its web screen in the window. */
export async function proto(query, { width = 1440, height = 900, dark = false, less = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', reducedMotion: less ? 'reduce' : 'no-preference' }), page = await ctx.newPage(); page.setDefaultTimeout(PATIENCE);
  await page.goto(`file://${root}prototype/try.html?theme=${dark ? 'dark' : 'light'}&${query}`);
  await page.addStyleTag({ content: '.board-header, .cases, .strip, .wire, .slot > header, .slot:not(.webby) { display: none !important; } .slot.webby .web { position: fixed !important; inset: 0; z-index: 99; width: auto !important; height: auto !important; border-radius: 0 !important; box-shadow: none !important; }' });
  await page.waitForTimeout(400);
  return { page, box: '.slot.webby .web', close: () => ctx.close() };
}
