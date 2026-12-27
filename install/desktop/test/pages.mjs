// The pages in a real browser with a made-up program behind them, next to the prototype at each step: MOVO_PLAYWRIGHT=... node install/desktop/test/pages.mjs <folder for pictures>
// It ends with 1 when a word, a place or a colour differs. The prototype draws the window's frame and the desktop itself, so those are left out.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { browser } from './browser.mjs';

const here = fileURLToPath(new URL('..', import.meta.url)), out = process.argv[2] ?? '/tmp'; mkdirSync(out, { recursive: true });
const kinds = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
const site = createServer((q, a) => { const f = q.url === '/' ? '/index.html' : q.url; try { a.setHeader('content-type', kinds[f.split('.').pop()] ?? 'text/plain'); a.end(readFileSync(`${here}ui${f}`)); } catch { a.statusCode = 404; a.end(); } }).listen(7717, '127.0.0.1');
const b = await browser(); let wrong = 0;
const fail = (what) => { wrong++; console.log(`  DIFFERS ${what}`); };

/** Every visible text with its place inside the part, its size, weight and colour. */
const read = (e) => {
  const o = e.getBoundingClientRect(), r = (n) => Math.round(n), all = [];
  for (const x of [e, ...e.querySelectorAll('*')]) {
    if (x.closest('.su-tb, option')) continue; const b = x.getBoundingClientRect(), c = getComputedStyle(x);
    const text = x.tagName === 'SELECT' ? x.selectedOptions[0].text : x.tagName === 'INPUT' ? x.value : [...x.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data.trim()).filter(Boolean).join(' ');
    if (text || x.tagName === 'svg' || x.classList.contains('b')) all.push([text || x.innerHTML.replace(/\s|"/g, '').slice(0, 90) || x.tagName, r(b.x - o.x), r(b.y - o.y), r(b.width), r(b.height), c.fontSize, c.fontWeight, c.color].join(' | '));
  }
  return all;
};

for (const dark of [false, true]) {
  const look = { viewport: { width: 1100, height: 900 }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' }, tone = dark ? '-dark' : '';
  const proto = async (id) => {
    const p = await (await b.newContext(look)).newPage(); p.setDefaultTimeout(6000);
    await p.goto(`file://${here}../../prototype/try.html?theme=${dark ? 'dark' : 'light'}&still&case=${id}`); await p.waitForTimeout(300); return p;
  };
  const real = async (first, size) => {
    const p = await (await b.newContext({ ...look, viewport: size })).newPage(); p.on('pageerror', (e) => fail(`error in the page: ${e.message}`)); p.on('console', (m) => m.type() === 'error' && fail(`console: ${m.text()}`));
    await p.addInitScript((first) => {
      const ears = {}; window.asked = []; window.say = (name, payload) => ears[name]({ payload }); window.answers = {};
      window.__TAURI__ = { event: { listen: (n, f) => { ears[n] = f; } }, core: { invoke: async (name, more) => { if (name === 'start') return first; if (name === 'size') { window.size = more; return; } window.asked.push([name, more]); if (window.answers[name]?.no) throw window.answers[name].no; return window.answers[name]; } } };
    }, first);
    await p.goto('http://127.0.0.1:7717/'); await p.waitForTimeout(250); return p;
  };
  const same = async (name, p, q, part, half = part) => {
    const size = await q.evaluate(() => window.size); await q.setViewportSize({ width: size.width, height: Math.max(size.height, 200) });
    await q.waitForTimeout(120); const [x, y] = [p.locator(part).last(), q.locator(half).last()], [m, n] = await Promise.all([x.evaluate(read), y.evaluate(read)]);
    // The prototype's own title bar takes 40
    const down = part === '.su-win' ? 40 : 0, moved = m.map((l) => { const w = l.split(' | '); w[2] -= down; return w.join(' | '); });
    console.log(`${name}${tone}: ${m.length} parts`); moved.filter((l) => !n.includes(l)).forEach((l) => fail(`only in the prototype: ${l}`)); n.filter((l) => !moved.includes(l)).forEach((l) => fail(`only here: ${l}`));
    await x.screenshot({ path: `${out}/${name}${tone}-prototype.png` }); await q.screenshot({ path: `${out}/${name}${tone}-real.png` });
  };

  for (const [id, w, label, where] of [['install-windows', true, 'Windows', [['C:\\Program Files\\movo', 'C:\\Program Files\\movo'], ['D:\\movo', 'D:\\movo']]], ['install-mac', false, 'Mac', [['/Applications', 'Applications, on this Mac'], ['/Volumes/Storage/Applications', 'Applications, on the disk Storage']]]]) {
    const p = await proto(id), q = await real({ face: 'setup', w, where, dir: where[0][0], ip: '192.168.1.20' }, { width: 500, height: 340 });
    const press = (t) => p.locator('.slot.webby').getByRole('button', { name: t, exact: true }).first().click();
    await press(`Download for ${label}`); await p.waitForTimeout(200); await same(`${id}-1-where`, p, q, '.su-win');
    await press('Install'); await p.waitForTimeout(100); await q.getByRole('button', { name: 'Install' }).click();
    if (JSON.stringify(await q.evaluate(() => window.asked)) !== JSON.stringify([['install', { dir: where[0][0] }]])) fail('Install asks for something else');
    await press(w ? 'No' : 'Cancel'); await q.evaluate(() => window.say('work', { refused: true })); await p.waitForTimeout(100); await same(`${id}-2-refused`, p, q, '.su-win');
    await press('Install'); await press(w ? 'Yes' : 'Allow'); await q.evaluate(() => window.say('work', { i: 0 })); await same(`${id}-3-copying`, p, q, '.su-win');
    await p.locator('.su-win h1', { hasText: 'movo is running' }).waitFor(); await q.evaluate(() => window.say('work', { done: 6686 })); await same(`${id}-4-running`, p, q, '.su-win');
    await p.locator('.su-ex').click(); await p.waitForTimeout(100);
    const menu = { face: 'menu', w, state: 'running', mine: true, port: 6686, version: '0.1.0', setupDone: false, paused: false, newer: null, trouble: null, boot: true }, z = await real(menu, { width: 338, height: 420 });
    await same(`${id}-5-menu`, p, z, '.su-menu'); await z.close();
    // With the setup done there is one line more
    if (w) {
      const h = await proto('no-owner'), y = await real({ ...menu, setupDone: true }, { width: 338, height: 420 }), tap = (t) => h.locator('.su-menu button', { hasText: t }).click();
      await same(`${id}-6-menu-done`, h, y, '.su-menu');
      await tap('Pause downloads'); await y.evaluate(() => { window.answers.pause = { paused: true }; }); await y.locator('button', { hasText: 'Pause downloads' }).click(); await same(`${id}-7-paused`, h, y, '.su-menu');
      await tap('Start with the computer'); await y.evaluate(() => { window.answers.boot = { boot: false }; }); await y.locator('button', { hasText: 'Start with' }).click(); await same(`${id}-8-boot`, h, y, '.su-menu');
      await tap('Check for updates'); await y.evaluate(() => { window.answers.look = { newer: null }; }); await y.locator('button', { hasText: 'Check for' }).click(); await same(`${id}-9-looked`, h, y, '.su-menu');
      await tap('Quit this menu'); await y.locator('button', { hasText: 'Quit this' }).click(); await h.waitForTimeout(100); await same(`${id}-10-quit`, h, y, '.alert');
      await y.locator('button', { hasText: /^Quit$/ }).click(); const asked = (await y.evaluate(() => window.asked)).map(([n]) => n).join(' '); if (asked !== 'pause boot look quit') fail(`the menu asked for: ${asked}`);
      await y.close(); await h.close();
    }
    await p.close(); await q.close();
  }

  const p = await proto('port-taken'), q = await real({ face: 'setup', w: true, where: [['C:\\Program Files\\movo', 'C:\\Program Files\\movo']], dir: 'C:\\Program Files\\movo', ip: '192.168.1.20' }, { width: 500, height: 400 });
  await p.locator('.slot.webby').getByRole('button', { name: 'Install', exact: true }).click(); await p.locator('.slot.webby').getByRole('button', { name: 'Yes', exact: true }).click(); await p.locator('.su-win h1', { hasText: 'is taken' }).waitFor();
  await q.evaluate(() => window.say('work', { taken: 6686, by: 'node.exe', free: 6687 })); await same('port-taken-1', p, q, '.su-win');
  await p.locator('.su-win input').fill('80'); await q.locator('#port').fill('80'); await p.waitForTimeout(100); await same('port-taken-2-wrong', p, q, '.su-win');
  if (!await q.getByRole('button', { name: 'Use this port' }).isDisabled()) fail('a wrong port can be used');
  await q.locator('#port').fill('6690'); if (await q.evaluate(() => document.activeElement.id) !== 'port') fail('the field loses the focus'); await q.locator('#port').press('Enter');
  if (JSON.stringify(await q.evaluate(() => window.asked)) !== '[["port",{"port":6690}]]') fail('the port isn\'t sent'); await p.close(); await q.close();

  // What the prototype doesn't show
  const menu = { face: 'menu', w: true, mine: true, port: 6686, version: '0.1.0', setupDone: true, paused: false, newer: null, trouble: null, boot: true };
  for (const [name, more] of [['stopped', { state: 'stopped' }], ['port', { state: 'port' }], ['away', { state: 'away' }], ['updating', { state: 'updating' }], ['starting', { state: 'starting' }], ['newer', { state: 'running', newer: '0.2.0', checked: true }], ['trouble', { state: 'running', trouble: 'The last update didn\'t work', checked: true }], ['someone-else', { state: 'running', mine: false }]]) { const z = await real({ ...menu, ...more }, { width: 338, height: 420 }); await z.screenshot({ path: `${out}/menu-${name}${tone}.png` }); console.log(`menu-${name}${tone}: ${(await z.locator('.su-menu').innerText()).replace(/\n+/g, ' / ')}`); await z.close(); }
  const z = await real({ face: 'gone', w: true, all: false, data: 'C:\\ProgramData\\movo' }, { width: 500, height: 340 }); await z.screenshot({ path: `${out}/remove${tone}.png` }); await z.locator('#all').check(); await z.screenshot({ path: `${out}/remove-all${tone}.png` }); await z.evaluate(() => window.say('work', { done: 0 })); await z.screenshot({ path: `${out}/removed${tone}.png` }); await z.close();
}
await b.close(); site.close(); console.log(wrong ? `${wrong} differences` : 'the same as the prototype'); process.exit(wrong ? 1 : 0);
