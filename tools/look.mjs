// Compares a page of the real app with the same screen of the prototype, at the same size. The owner wants them 1:1.
//
//   node tools/look.mjs <pages.json> <out folder> [name ...]
//
// pages.json: { "at": "http://localhost:6700", "pages": [{ "name": "requests", "proto": "screens=web:nora:requests", "real": "/requests",
//   "as": "/stage/as/nora", "press": ["text=All 24"], "pressReal": ["text=All 24"], "scroll": "[data-k=sh-soon]", "set": "c.f.kind = 'gaps'", "hide": ".ti-film > *", "tube": "refused", "sizes": [[1440, 900]], "dark": true }] }
// set: what to change in the prototype first, with W (its world) and c (its web screen). hide: what can't be the same. tube: tools/youtube.mjs.
// For every page: <name>-<width>[-dark].png with the prototype on the left, the real app on the right and what differs in red below,
// and in the terminal: words, order, styles and sizes that differ. "Only here" are parts by class name.
//
// Needs Playwright: web/node_modules/playwright-core, or MOVO_PLAYWRIGHT="folder of playwright-core".
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { youtube } from './youtube.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), [file, out, ...only] = process.argv.slice(2);
if (!file || !out) { console.log('node tools/look.mjs <pages.json> <out folder> [name ...]'); process.exit(1); }
const from = process.env.MOVO_PLAYWRIGHT || `${root}web/node_modules/playwright-core`, pw = createRequire(`${from}/package.json`)(from);
const store = `${homedir()}/Library/Caches/ms-playwright`, shells = existsSync(store) ? readdirSync(store).filter((d) => d.startsWith('chromium_headless_shell-')).sort() : [];
const shell = shells.length ? readdirSync(`${store}/${shells.at(-1)}`).map((d) => `${store}/${shells.at(-1)}/${d}/chrome-headless-shell`).find(existsSync) : undefined;
const browser = await pw.chromium.launch({ executablePath: shell }), plan = JSON.parse(readFileSync(file, 'utf8'));
const known = JSON.parse(readFileSync(`${root}tests/cases/_known.json`, 'utf8')).pages ?? {};
mkdirSync(out, { recursive: true });

// The board around the prototype goes away and its web screen fills the window
const ALONE = `.board-header, .cases, .strip, .wire, .slot > header, .slot:not(.webby), .slot.webby ~ .slot.webby { display: none !important; }
  .slot.webby .web { position: fixed !important; inset: 0; z-index: 99; width: auto !important; height: auto !important; border-radius: 0 !important; box-shadow: none !important; }`;

/** Everything one can see: words in order, and for each kind of part (its class names) how it looks. */
const read = (sel) => {
  const top = document.querySelector(sel), kinds = {}, words = [], r = (n) => Math.round(n * 10) / 10;
  const seen = (e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.width > 0 && b.height > 0 && c.visibility !== 'hidden' && +c.opacity > 0.05; };
  const skip = new Set(['mv', 'web', 'screen', 'light', 'dark', 'still']);
  for (const e of top.querySelectorAll('*')) {
    if (!seen(e) || e.closest('svg') !== null && e.tagName !== 'svg') continue;
    const c = getComputedStyle(e), b = e.getBoundingClientRect(), own = [...e.classList].filter((k) => !skip.has(k)).sort().join('.');
    const text = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data.trim()).filter(Boolean).join(' ');
    if (text) words.push({ text, x: r(b.x), y: r(b.y), w: r(b.width), h: r(b.height), font: `${c.fontSize} ${c.fontWeight}`, color: c.color });
    const parent = [...(e.parentElement?.classList ?? [])].filter((k) => !skip.has(k)).sort().join('.');
    const kind = own ? `.${own}` : parent ? `.${parent} > ${e.tagName.toLowerCase()}` : null;
    if (!kind || kinds[kind]) continue;
    kinds[kind] = { font: `${c.fontSize}/${c.lineHeight} ${c.fontWeight} ${c.letterSpacing}`, face: c.fontFamily.split(',')[0], color: c.color, back: c.backgroundColor, pad: c.padding, margin: c.margin, round: c.borderRadius, gap: c.gap, border: c.borderWidth, shadow: c.boxShadow.slice(0, 80), show: c.display, height: own ? r(b.height) : 0, width: own ? r(b.width) : 0 };
  }
  return { kinds, words };
};

async function open(page, url, css) { await page.goto(url); if (css) await page.addStyleTag({ content: css }); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(700); }
async function press(page, steps, where) { for (const s of steps ?? []) { await page.locator(where).locator(s).first().click(); await page.waitForTimeout(500); } }

const signedIn = async (page, at) => { const r = await page.request.get(`${at}/api/me`); return r.ok() && !!(await r.json().catch(() => null))?.person; };
const world = async (context) => (await context.cookies()).find((c) => c.name === 'stage')?.value;

async function one(p, [w, h], dark, again = 0) {
  const name = `${p.name}-${w}${dark ? '-dark' : ''}`, look = { viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' };
  const [a, b] = await Promise.all([browser.newContext(look), browser.newContext(look)]), [x, y] = await Promise.all([a.newPage(), b.newPage()]);
  for (const q of [x, y]) q.setDefaultTimeout(6000);
  await Promise.all([youtube(a), youtube(b, p.tube)]);
  let mine, lost = false;
  try {
    // A world of its own for this page, so nobody else's test changes it meanwhile
    if (p.world || p.case) { let r; for (let i = 0; i < 30; i++) { r = await y.request.post(`${plan.at}/stage/${p.case ? `case/${p.case}` : `world/${p.world}`}`, { timeout: 120_000 }); if (r.status() !== 503) break; await y.waitForTimeout(3000); } if (!r.ok()) throw new Error(r.status() === 503 ? `the stage is full (503), try ${p.case ?? p.world} again` : `the stage doesn't know ${p.case ?? p.world} (${r.status()})`); const start = await r.json(); p.real ??= start.path; p.as ??= start.as && `/stage/as/${start.as}`; }
    mine = await world(b);
    if (p.as) { const r = await y.goto(plan.at + p.as); if (!r.ok()) throw new Error(`${p.as} answers ${r.status()}: ${(await r.text()).slice(0, 120)}`); }
    await Promise.all([open(x, `file://${root}prototype/try.html?theme=${dark ? 'dark' : 'light'}&still&${p.proto}`, ALONE), open(y, plan.at + p.real)]);
    // Something the prototype can't be asked for in its address, such as a chosen filter
    if (p.set) { await x.evaluate((s) => { const { world, screens } = window.Movo.stage; new Function('W', 'c', s)(world.W, screens[0]); window.Movo.stage.draw(); }, p.set); await x.waitForTimeout(300); }
    await Promise.all([press(x, p.press, '.slot.webby'), press(y, p.pressReal ?? p.press, 'body')]);
    // What stands further down, such as one row of Discover: both sides bring it to the same height
    if (p.scroll) for (const [page, where] of [[x, '.slot.webby'], [y, 'body']]) await page.locator(where).locator(p.scroll).first().evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })).then(() => page.waitForTimeout(500));
    // The prototype has everything at once, and the real app may still be asking its server
    await y.waitForFunction(() => ![...document.querySelectorAll('.loading, [role=status]')].some((e) => e.textContent.trim() === 'Loading' && e.getClientRects().length), null, { timeout: 15_000 }).catch(() => {});
    // Somebody else may have been given this world meanwhile. Then the page shows theirs, and nothing here means anything
    if (mine && mine !== await world(b) || p.as && !/nobody/.test(p.as) && !(await signedIn(y, plan.at))) { lost = true; throw new Error('its world was taken'); }
    // What can't be the same: in the prototype a few pictures stand in for the trailer
    if (p.hide) for (const q of [x, y]) await q.addStyleTag({ content: `${p.hide} { visibility: hidden !important; }` });
    const [m, n] = await Promise.all([x.evaluate(read, '.slot.webby .web'), y.evaluate(read, 'body')]);
    // Two pages that don't exist look much alike
    if (m.words.some((q) => q.text === "This screen isn't drawn yet.")) throw new Error('the prototype has no such screen');
    if (n.words.some((q) => q.text === 'There is nothing here')) throw new Error(`the real app has nothing at ${p.real}`);
    const [i, j] = (await Promise.all([x.screenshot(), y.screenshot()])).map((s) => s.toString('base64'));
    const z = await a.newPage(); await z.setViewportSize({ width: w * 2 + 16, height: h * 2 + 16 });
    await z.setContent(`<body style="margin:0;background:#55c"><img id=i src="data:image/png;base64,${i}"><img id=j style="margin-left:16px" src="data:image/png;base64,${j}"><canvas id=c width=${w} height=${h} style="display:block;margin-top:12px"></canvas>`);
    const off = await z.evaluate(async ([w, h]) => {
      const data = (id) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(document.getElementById(id), 0, 0); return g.getImageData(0, 0, w, h); };
      await Promise.all([...document.images].map((q) => q.decode())); const a = data('i'), b = data('j'), g = document.getElementById('c').getContext('2d'), o = g.createImageData(w, h); let n = 0;
      for (let k = 0; k < a.data.length; k += 4) { const d = Math.max(Math.abs(a.data[k] - b.data[k]), Math.abs(a.data[k + 1] - b.data[k + 1]), Math.abs(a.data[k + 2] - b.data[k + 2])), bad = d > 24, l = 235 + (a.data[k] * 0.08); if (bad) n++; o.data[k] = bad ? 220 : l; o.data[k + 1] = bad ? 30 : l; o.data[k + 2] = bad ? 30 : l; o.data[k + 3] = 255; }
      g.putImageData(o, 0, 0); return n / (w * h);
    }, [w, h]);
    await z.screenshot({ path: `${out}/${name}.png` });
    return say(name, m, n, off);
  } catch (e) {
    if (lost || mine && mine !== await world(b)) { if (again < 4) return await one(p, [w, h], dark, again + 1); return `\n## ${name}: COULD NOT COMPARE: the stage gave its world away five times, too many use it at once`; }
    return `\n## ${name}: COULD NOT COMPARE: ${e.message.split('\n')[0]}`;
  } finally { await Promise.all([a.close(), b.close()]); }
}

function say(name, m, n, off) {
  const lines = [], A = Object.keys(m.kinds), B = Object.keys(n.kinds), few = (l) => l.slice(0, 24).join('  ') + (l.length > 24 ? `  and ${l.length - 24} more` : '');
  const a = m.words.map((q) => q.text), b = n.words.map((q) => q.text), gone = a.filter((t) => !b.includes(t)), extra = b.filter((t) => !a.includes(t));
  if (gone.length) lines.push(`  words only in the prototype: ${few(gone.map((t) => JSON.stringify(t.slice(0, 60))))}`);
  if (extra.length) lines.push(`  words only in the real app: ${few(extra.map((t) => JSON.stringify(t.slice(0, 60))))}`);
  const both = a.filter((t, i) => b.includes(t) && a.indexOf(t) === i && a.lastIndexOf(t) === i && b.indexOf(t) === b.lastIndexOf(t)), order = both.map((t) => b.indexOf(t));
  if (order.some((v, i) => i && v < order[i - 1])) lines.push(`  the same words in another order: ${few(both.filter((_, i) => i && order[i] < order[i - 1]))}`);
  for (const t of both) { const p = m.words[a.indexOf(t)], q = n.words[b.indexOf(t)], d = [['x', 1], ['y', 1], ['w', 1.5], ['h', 1]].filter(([k, by]) => Math.abs(p[k] - q[k]) > by).map(([k]) => `${k} ${p[k]} → ${q[k]}`); if (p.font !== q.font) d.push(`font ${p.font} → ${q.font}`); if (p.color !== q.color) d.push(`color ${p.color} → ${q.color}`); if (d.length) lines.push(`  "${t.slice(0, 40)}": ${d.join(', ')}`); }
  const left = A.filter((k) => !B.includes(k)), right = B.filter((k) => !A.includes(k));
  if (left.length) lines.push(`  parts only in the prototype: ${few(left)}`);
  if (right.length) lines.push(`  parts only in the real app: ${few(right)}`);
  for (const k of A.filter((k) => B.includes(k))) { const p = m.kinds[k], q = n.kinds[k], d = Object.keys(p).filter((s) => (s === 'height' || s === 'width' ? Math.abs(p[s] - q[s]) > 1.5 : p[s] !== q[s] && !near(p[s], q[s]))).map((s) => `${s} ${p[s]} → ${q[s]}`); if (d.length) lines.push(`  ${k}: ${d.join(', ')}`); }
  const why = known[name.replace(/-\d+(-dark)?$/, '')];
  return `\n## ${name}: ${(off * 100).toFixed(1)}% of the picture differs, ${lines.length} notes\n${why ? `  known: ${why}\n` : ''}${lines.join('\n')}`;
}

/** The same but for a rounding: a colour that was mixed in another order differs in the fifth digit. */
function near(a, b) {
  const num = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g, [m, n] = [a, b].map((s) => String(s).match(num) ?? []);
  return m.length > 0 && m.length === n.length && String(a).replace(num, '#') === String(b).replace(num, '#') && /^(color|okl|rgb|lab|lch)/.test(String(a)) && m.every((v, i) => Math.abs(v - n[i]) <= (/^rgb/.test(String(a)) ? 0 : 0.0005));
}

const jobs = plan.pages.filter((p) => !only.length || only.includes(p.name)).flatMap((p) => (p.sizes ?? plan.sizes ?? [[1440, 900]]).flatMap((s) => (p.dark ?? plan.dark ? [[p, s, false], [p, s, true]] : [[p, s, false]])));
const said = []; let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (next < jobs.length) { const k = next++; said[k] = await one(...jobs[k]); } }));
console.log(said.join('\n')); await browser.close();
