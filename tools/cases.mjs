// Goes through the prototype's use cases twice, once in the prototype and once in the real app, with the same steps.
// A step that fails in the prototype is a mistake in the test. A step that fails only in the real app is a feature that is missing there.
//
//   node tools/cases.mjs                     every test in tests/cases, against a running stage (tools/README.md)
//   node tools/cases.mjs rq-series co-add    only these
//   node tools/cases.mjs --proto rq-series   only in the prototype, while writing a test
//   --at http://localhost:6700,http://localhost:6710   stages to use, one test at a time on each
//   --out folder                             pictures of every look() and of every failure
//   --part 2/3                               only the second of three parts, each on a computer of its own. GitHub does it like that
//   --webkit                                 the real app in Safari's engine. The prototype stays in Chromium
//
// A test:   export default async (t) => { await t.press('Approve'); await t.see('Approved'); await t.look('approved'); };
//   t.press(name, { n, inside })   a button, link, switch, tab or row by its words; the open sheet comes first
//   t.type(label, text)   t.choose(label, option)   t.see(text)   t.gone(text)   t.count(text) how often it is there now
//   t.go(view, params)    a screen by the prototype's name: 'requests', 'title' ...   t.as(who, view) somebody else looks
//   t.time(steps)         lets downloads run   t.until(text, most) lets time run until it is there
//   t.look(name)          keeps the page of both: afterwards headings, buttons and labels have to be the same, in the same order
//   t.real                true in the real app; t.api('GET', '/requests') asks its server; t.proto(fn, arg) runs in the prototype
//   t.is(value, wanted, what)
//   t.comes(read, wanted, what)   the same for what changes a moment after a press: it reads until it fits. Never a pause and then one look
//   t.youtube.is = 'refused'   what the made-up trailer does from now on in the real app: tools/youtube.mjs
//   export const phone = true   a use case that only has a phone. It is tried in the prototype alone, because the app for phones runs on no page
//   export const phone = 'pad'  the same for an iPad that lies
//   export const agent = '…'     what the browser calls itself, for pages that look different on a phone
//   t.refused(422)        right before a press that movo has to refuse, such as a wrong password: allows one refusal, and it has to come
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { youtube } from './youtube.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), args = process.argv.slice(2);
const take = (name, other) => { const i = args.indexOf(name); return i < 0 ? other : args.splice(i, 2)[1]; }, flag = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const stages = take('--at', 'http://localhost:6700').split(','), out = take('--out', null), [part, parts] = take('--part', '1/1').split('/').map(Number), alone = flag('--proto'), safari = flag('--webkit');
const from = process.env.MOVO_PLAYWRIGHT || `${root}web/node_modules/playwright-core`, pw = createRequire(`${from}/package.json`)(from);
const store = `${homedir()}/Library/Caches/ms-playwright`, shells = existsSync(store) ? readdirSync(store).filter((d) => d.startsWith('chromium_headless_shell-')).sort() : [];
const shell = shells.length ? readdirSync(`${store}/${shells.at(-1)}`).map((d) => `${store}/${shells.at(-1)}/${d}/chrome-headless-shell`).find(existsSync) : undefined;
const ALONE = `.board-header, .cases, .strip, .wire, .slot > header, .slot:not(.webby) { display: none !important; }
  .slot.webby .web { position: fixed !important; inset: 0; z-index: 99; width: auto !important; height: auto !important; border-radius: 0 !important; }`;
const HAND = `.board-header, .cases, .strip, .wire, .slot > header, .island, .slot:not(:first-child) { display: none !important; }
  .device { position: fixed !important; inset: 0; z-index: 99; width: 402px !important; height: 874px !important; padding: 0 !important; border-radius: 0 !important; zoom: 1 !important; rotate: none !important; transition: none !important; } .device > .mv { border-radius: 0 !important; }`;
const PAD = HAND.replace('402px', '1210px').replace('874px', '834px').replace('zoom: 1', 'transform: none !important; zoom: 1');
const flat = (s) => s.replace(/\s+/g, ' ').trim(), WAIT = 5000;
if (out) mkdirSync(out, { recursive: true });

/** What has to be the same: headings, controls and labels, in order. Data (names, times, sizes) is left to see(). */
const outline = (sel) => {
  const box = document.querySelector(sel), open = [...box.querySelectorAll('[role=dialog], .sheet')].filter((e) => e.getBoundingClientRect().height > 0).at(-1), top = open ?? box, list = [];
  for (const e of top.querySelectorAll('h1, h2, h3, button, a[href], select, input, textarea, [role=switch], [role=tab]')) {
    const b = e.getBoundingClientRect(), c = getComputedStyle(e); if (!b.width || !b.height || c.visibility === 'hidden' || e.closest('[aria-hidden=true], .toasts')) continue;
    const kind = /^H\d$/.test(e.tagName) ? 'heading' : /^(SELECT|INPUT|TEXTAREA)$/.test(e.tagName) ? 'field' : 'control';
    // The words of a label without the choices of a select in it, because Safari's engine leaves those out
    const label = e.labels?.[0]?.cloneNode(true); label?.querySelectorAll('select, option').forEach((n) => n.remove());
    const shown = kind === 'field' ? label?.textContent || e.placeholder : e.querySelector('b')?.innerText || e.innerText;
    // What people see. A fuller name that only a screen reader says isn't a difference, and a button with only an icon has no other name
    const text = (kind === 'field' ? e.getAttribute('aria-label') || shown : shown?.trim() || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
    if (text) list.push(`${kind}: ${text}`);
  }
  return list;
};
/* A short message goes away by itself, on a busy computer before the look. So every one is noted when it comes, and compared by its words and its Undo. Numbers are data. */
const listen = (sel) => {
  let last = '';
  const look = () => { const t = document.querySelector(sel)?.querySelector('.toasts .toast'), text = t?.querySelector('span')?.textContent ?? '', now = text && JSON.stringify({ text, undo: !!t.querySelector('button') }); if (now !== last && (last = now)) window.movoSaid(now); };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true });
};
const plain = (m) => `${m.text.replace(/[\d.,]+/g, '#').replace(/\s+/g, ' ').trim()}${m.undo ? ' [Undo]' : ''}`;

class Walk {
  constructor(page, id, real, at, kind = 'web') { Object.assign(this, { page, id, real, at, kind, scope: real ? 'body' : { phone: '.slot .mv.phone', pad: '.slot .mv.pad' }[kind] ?? '.slot.webby .web', looks: {}, first: new Set(), refusals: [], said: [], shown: {}, step: 'start' }); }
  async start() {
    if (this.real) { await this.reset(); return; }
    await this.page.goto(`file://${root}prototype/try.html?theme=light&still&case=${this.id}`);
    await this.page.addStyleTag({ content: { phone: HAND, pad: PAD }[this.kind] ?? ALONE }); await this.page.waitForTimeout(150);
    if (!await this.page.evaluate((id) => Movo.cases.some((c) => c.id === id), this.id)) throw new Error('the prototype has no use case with this name');
  }
  // The stage fills the data of the use case, signs the right person in and says where it starts: { "path": "/requests/r1" }
  async reset() {
    const r = await this.page.request.post(`${this.at}/stage/case/${this.id}`, { timeout: 120_000 }); if (!r.ok()) throw new Error(`the stage doesn't know this use case (${r.status()})`);
    await this.page.goto(this.at + (await r.json()).path); await this.page.waitForLoadState('networkidle').catch(() => {});
  }
  top() { return this.page.locator(this.scope); }
  async find(name, { n = 0, inside } = {}) {
    const want = flat(name), until = Date.now() + WAIT;
    for (;;) {
      const hit = await this.page.evaluateHandle(([sel, want, n, inside]) => {
        const box = document.querySelector(sel), seen = (e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.width > 0 && b.height > 0 && c.visibility !== 'hidden' && c.pointerEvents !== 'none'; }, flat = (s) => (s || '').replace(/\s+/g, ' ').trim();
        const open = [...box.querySelectorAll('[role=dialog], [role=alertdialog], .sheet')].filter(seen).at(-1);
        for (const where of [open, box].filter(Boolean)) {
          let all = [...where.querySelectorAll('button, a[href], [role=button], [role=switch], [role=tab], [role=radio], [role=checkbox], [role=menuitem], [role=option], input[type=checkbox], input[type=radio], label, summary')].filter(seen);
          if (inside) all = all.filter((e) => { for (let p = e.parentElement; p && p !== where.parentElement; p = p.parentElement) if (flat(p.innerText).includes(inside)) return p.getBoundingClientRect().height < 420; return false; });
          const says = (e) => [e.getAttribute('aria-label'), e.innerText, e.querySelector('b')?.innerText, e.labels?.[0]?.innerText].map(flat).filter(Boolean);
          const hits = [all.filter((e) => says(e).includes(want)), all.filter((e) => says(e).some((s) => s.startsWith(want))), all.filter((e) => says(e).some((s) => s.includes(want)))].find((l) => l.length > n);
          if (hits) return hits[n];
        }
        return null;
      }, [this.scope, want, n, inside]);
      if (hit.asElement()) return hit.asElement(); if (Date.now() > until) throw new Error(`nothing to press says "${name}"${inside ? ` near "${inside}"` : ''}`); await this.page.waitForTimeout(80);
    }
  }
  async press(name, o) { this.step = `press "${name}"`; for (let k = 0; ; k++) try { const e = await this.find(name, o); await e.scrollIntoViewIfNeeded({ timeout: 2000 }); await e.evaluate((b) => { window.pressed = false; addEventListener('click', (x) => { window.pressed = x.composedPath().includes(b); }, { capture: true, once: true }); }); await e.click({ timeout: 2500 }); break; }
    // On a busy computer the time can run out after the press has landed. What it did may have taken the button away, and a second press would be one too many
    catch (x) { if (await this.page.evaluate(() => window.pressed === true).catch(() => false)) break; if (k > 1 || /nothing to press/.test(x.message)) throw x; } await this.page.waitForTimeout(this.real ? 200 : 60); }
  async field(label) {
    const until = Date.now() + WAIT;
    for (;;) {
      const hit = await this.page.evaluateHandle(([sel, want]) => { const flat = (s) => (s || '').replace(/\s+/g, ' ').trim(), all = [...document.querySelector(sel).querySelectorAll('input, textarea, select')].filter((e) => e.getBoundingClientRect().height > 0), says = (e) => [e.getAttribute('aria-label'), e.labels?.[0]?.innerText, e.placeholder, e.closest('label, .field, .row')?.innerText].map(flat).filter(Boolean); return all.findLast((e) => says(e).includes(want)) ?? all.findLast((e) => says(e).some((s) => s.startsWith(want))) ?? all.findLast((e) => says(e).some((s) => s.includes(want))) ?? null; }, [this.scope, flat(label)]);
      if (hit.asElement()) return hit.asElement(); if (Date.now() > until) throw new Error(`no field says "${label}"`); await this.page.waitForTimeout(80);
    }
  }
  async type(label, text) { this.step = `type into "${label}"`; const e = await this.field(label); await e.fill(text); await this.page.waitForTimeout(80); }
  async choose(label, option) { this.step = `choose "${option}" in "${label}"`; const e = await this.field(label); await e.selectOption({ label: option }); await this.page.waitForTimeout(120); }
  async words() { return flat(await this.top().evaluate((e) => e.innerText)); }
  async see(text, most = WAIT) { this.step = `see "${text}"`; const until = Date.now() + most; while (!(await this.words()).includes(flat(text))) { if (Date.now() > until) throw new Error(`"${text}" isn't there`); await this.page.waitForTimeout(80); } }
  async gone(text, most = WAIT) { this.step = `gone "${text}"`; const until = Date.now() + most; while ((await this.words()).includes(flat(text))) { if (Date.now() > until) throw new Error(`"${text}" is still there`); await this.page.waitForTimeout(80); } }
  async count(text) { return (await this.words()).split(flat(text)).length - 1; }
  async go(view, params = {}) {
    this.step = `go to ${view}`;
    if (this.real) { const r = await this.page.request.get(`${this.at}/stage/path/${view}`, { params }); if (!r.ok()) throw new Error(`the stage has no address for the screen "${view}"`); const { path } = await r.json();
      // Inside the open app, like the prototype and like somebody who uses the menu: a message with Undo stays, and nothing is loaded anew
      const moved = this.page.url().startsWith(this.at) && await this.page.evaluate((to) => { if (!document.querySelector('.web-shell')) return false; history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate', { state: null })); return true; }, path);
      if (!moved) await this.page.goto(this.at + path);
      await this.page.waitForLoadState('networkidle').catch(() => {}); await this.page.waitForTimeout(150); }
    else { await this.page.evaluate(([v, p, k]) => { const c = Movo.stage.screens.find((s) => s.kind === k); c.root(v, p); Movo.stage.draw(); }, [view, params, this.kind]); await this.page.waitForTimeout(150); }
  }
  async as(who, view, params) {
    this.step = `${who} looks`;
    // First away from the page: what it still asks for would come without a sign-in otherwise, and a refusal counts as a mistake
    if (this.real) { await this.page.goto('about:blank'); await this.page.context().clearCookies({ name: /^(?!stage$)/ }); const r = await this.page.goto(`${this.at}/stage/as/${who}`); if (!r.ok()) throw new Error(`the stage can't sign ${who} in (${r.status()})`); } else await this.page.evaluate(([w, k]) => { Movo.stage.screens.find((s) => s.kind === k).v.as = w; }, [who, this.kind]);
    await this.go(view, params);
  }
  async time(steps = 1) { if (this.real) await this.page.request.post(`${this.at}/stage/time/${steps}`, { timeout: 120_000 }); else await this.page.evaluate((n) => { for (let i = 0; i < n; i++) Movo.tick(Movo.stage.world.W, true); Movo.stage.draw(); }, steps); await this.page.waitForTimeout(this.real ? 250 : 40); }
  async until(text, most = 60) { for (let i = 0; i < most; i++) { if ((await this.words()).includes(flat(text))) return; await this.time(1); } this.step = `let time run until "${text}"`; throw new Error(`"${text}" never came`); }
  // A slow computer may still be drawing. What counts is what stays: the same twice in a row, and not an empty page
  async steady() {
    let now = await this.page.evaluate(outline, this.scope), last;
    for (let i = 0; i < 30 && (!now.length || String(now) !== last); i++) { last = String(now); await this.page.waitForTimeout(120); now = await this.page.evaluate(outline, this.scope); }
    return now;
  }
  async look(name) { this.step = `look "${name}"`; await this.page.waitForTimeout(this.real ? 500 : 350); this.looks[name] = await this.steady(); this.shown[name] = await this.page.evaluate((sel) => { const t = document.querySelector(sel)?.querySelector('.toasts .toast'); return t && { text: t.querySelector('span')?.textContent ?? '', undo: !!t.querySelector('button') }; }, this.scope); if (!this.real && await this.page.evaluate((k) => !Movo.stage.screens.find((c) => c.kind === k).v.stack.length, this.kind)) this.first.add(name); if (out) await this.page.screenshot({ path: `${out}/${this.id}-${name}-${this.real ? 'real' : 'proto'}.png` }); }
  async api(method, path, body) { const r = await this.page.request.fetch(`${this.at}/api${path}`, { method, headers: { 'X-Movo': '1' }, data: body }); return r.headers()['content-type']?.includes('json') ? r.json() : r.text(); }
  // Right before a press that movo has to refuse, such as a wrong password. The browser writes that into its console by itself. Allows exactly one, and it has to come
  refused(status) { if (this.real) this.refusals.push(status); }
  proto(fn, arg) { return this.real ? undefined : this.page.evaluate(fn, arg); }
  async comes(read, wanted, what, most = WAIT) { const until = Date.now() + most; let now = await read(); while (JSON.stringify(now) !== JSON.stringify(wanted) && Date.now() < until) { await this.page.waitForTimeout(80); now = await read(); } this.is(now, wanted, what); }
  is(value, wanted, what = 'value') { if (JSON.stringify(value) !== JSON.stringify(wanted)) throw new Error(`${what}: ${JSON.stringify(value)} instead of ${JSON.stringify(wanted)}`); }
}

// This browser finds this computer and nothing else, also in a moment when no test answers for the outside
const browser = await pw.chromium.launch({ executablePath: shell, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'] }), other = safari ? await pw.webkit.launch() : browser;
// SLOW=300: everything a test asks or presses comes that much later, as on a busy computer, while the page itself goes on as always. What only passes because this side is quick fails then, every time
if (process.env.SLOW) for (const c of new Set([browser, other].map((b) => b._connection))) { const send = c.sendMessageToServer; c.sendMessageToServer = async function (who, ...more) { if (who._type !== 'Route' && who._type !== 'Request') await new Promise((r) => setTimeout(r, +process.env.SLOW)); return send.call(this, who, ...more); }; }
// Each test has a world of its own in the stage, and this cookie names it. When too many are open, the stage gives the oldest to somebody else
const world = async (ctx) => (await ctx.cookies()).find((c) => c.name === 'stage')?.value;
async function go(id, real, at, again = 0) {
  const module = await import(`${root}tests/cases/${id}.mjs`), test = module.default, ctx = await (real ? other : browser).newContext({ viewport: module.phone === 'pad' ? { width: 1210, height: 834 } : module.phone ? { width: 402, height: 874 } : { width: 1440, height: 900 }, colorScheme: 'light', ...(module.agent && { userAgent: module.agent }), ...(real && safari ? {} : { permissions: ['clipboard-read', 'clipboard-write'] }) }), page = await ctx.newPage(), wrong = [];
  page.on('pageerror', (e) => wrong.push(`error on the page: ${e.message.split('\n')[0]}`)); page.on('console', (m) => { // The listener for messages also goes to the frame of a letter, which rightly runs no script
    if (m.type() !== 'error' || !real || m.text().startsWith("Blocked script execution in 'about:srcdoc'")) return; const at = w.refusals.indexOf(+(/^Failed to load resource.* status of (\d+)/.exec(m.text())?.[1] ?? 0)); if (at >= 0) w.refusals.splice(at, 1); else wrong.push(`console: ${m.text().slice(0, 160)}${/^Failed to load/.test(m.text()) && m.location().url ? ` (${new URL(m.location().url).pathname})` : ''}`); });
  const w = new Walk(page, id, real, at, module.phone === 'pad' ? 'pad' : module.phone ? 'phone' : 'web'); w.safari = safari; w.youtube = await youtube(ctx);
  await page.exposeFunction('movoSaid', (m) => { w.said.push(JSON.parse(m)); }); await page.addInitScript(listen, w.scope);
  // A long list leaves out what isn't on screen, and each engine draws that line somewhere else. A test reads all of it
  await page.addInitScript(() => { const all = new CSSStyleSheet(); all.replaceSync('* { content-visibility: visible !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, all]; });
  // Safari's engine never lets a test read the clipboard, so there it reads what the page wrote
  if (real && safari) await page.addInitScript(() => { let kept = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { kept = `${t}`; }, readText: async () => kept } }); });
  // A page whose very first question is refused, before the test can say so: export const refused = [422]
  if (real) w.refusals.push(...(module.refused ?? []));
  let mine, lost = false;
  try { await w.start(); mine = await world(ctx); await test(w); if (w.refusals.length) await page.waitForTimeout(400); if (w.refusals.length) { w.step = 'the end'; throw new Error(`movo should have refused with ${w.refusals.join(' and ')}, and didn't`); } } catch (e) { wrong.unshift(`at ${w.step}: ${e.message.split('\n')[0]}`); if (out) await page.screenshot({ path: `${out}/${id}-FAILED-${real ? 'real' : 'proto'}.png` }).catch(() => {}); } finally { lost = real && !!mine && mine !== await world(ctx).catch(() => null); await ctx.close(); }
  if (lost) return again < 3 ? go(id, real, at, again + 1) : { wrong: ['its world was given to somebody else four times: too many use the stage at once'], looks: {} };
  return { wrong: [...new Set(wrong)], looks: w.looks, first: w.first, said: w.said.map(plain), shown: w.shown };
}

// `first`: pages the prototype opened directly. It has no Back there, and the real app leads to the page above, because a link in an email opens it like that
const all = readdirSync(`${root}tests/cases`).filter((f) => f.endsWith('.mjs') && !f.startsWith('_')).map((f) => f.slice(0, -4)).sort(), todo = (args.length ? args : all).filter((_, i) => i % parts === part - 1), results = [];
// Parts that differ on purpose, with the reason: { "co-add/list": ["control: Check now: there is no public list yet"] }
const known = existsSync(`${root}tests/cases/_known.json`) ? JSON.parse(readFileSync(`${root}tests/cases/_known.json`, 'utf8')) : {};
let next = 0;
// One test that doesn't even load is one failure, and the others go on
const broke = (e) => ({ wrong: [`it didn't start: ${e.message.split('\n')[0]}`], looks: {} });
await Promise.all((alone ? ['', '', '', ''] : stages).map(async (at) => {
  while (next < todo.length) {
    const id = todo[next++], hand = await import(`${root}tests/cases/${id}.mjs`).then((m) => m.phone, () => false), [p, r] = await Promise.all([go(id, false).catch(broke), alone || hand ? null : go(id, true, at).catch(broke)]), notes = p.wrong.map((x) => `the test is wrong, in the prototype ${x}`).concat((r?.wrong ?? []).map((x) => `real app, ${x}`));
    if (r) for (const [name, a] of Object.entries(p.looks)) { const b = r.looks[name], ok = (known[`${id}/${name}`] ?? []).map((k) => k.split(': ').slice(0, 2).join(': ')); if (!b) continue; const x = a.filter((q) => !ok.includes(q)), y = b.filter((q) => !ok.includes(q) && !(q === 'control: Back' && p.first?.has(name) && !a.includes(q))); if (JSON.stringify(x) !== JSON.stringify(y)) { const gone = x.filter((q) => !y.includes(q)), extra = y.filter((q) => !x.includes(q)); notes.push(`look "${name}": ${gone.length || extra.length ? [gone.length && `missing ${gone.join(' | ')}`, extra.length && `too much ${extra.join(' | ')}`].filter(Boolean).join('; ') : `another order, first at ${x.findIndex((q, i) => q !== y[i]) + 1}: ${x.find((q, i) => q !== y[i])} | in the real app ${y.find((q, i) => q !== x[i])}`}`); } }
    // What one side shows in a look, the other has to have said too, at whatever moment
    if (r?.said && p.said && !notes.some((n) => / at /.test(n))) for (const [a, b, who] of [[p, r, 'movo never said'], [r, p, 'the prototype never says']]) for (const m of new Set(Object.values(a.shown).filter(Boolean).map(plain))) if (!b.said.includes(m) && !(known[`${id}/says`] ?? []).some((k) => k.startsWith(m))) notes.push(`${who} "${m}", only: ${b.said.join(' | ') || 'nothing'}`);
    results.push({ id, notes }); console.log(`${notes.length ? 'FAIL' : 'ok  '} ${id}${notes.map((n) => `\n       ${n}`).join('')}`);
  }
}));
// The app for phones and tablets isn't a page, so only use cases with a web screen have to have a test. _known.json can leave one out: { "without": { "si-check": "reason" } }
const page = await browser.newPage(); await page.goto(`file://${root}prototype/try.html?still`);
const web = await page.evaluate(() => Movo.cases.filter((c) => !c.proposal && c.screens.some((s) => s.kind === 'web' && !s.pad)).map((c) => c.id)), without = known.without ?? {}, missing = web.filter((id) => !all.includes(id) && !without[id]);
await browser.close(); if (safari) await other.close();
const bad = results.filter((r) => r.notes.length); if (out) writeFileSync(`${out}/result.json`, JSON.stringify(results, null, 1));
console.log(`\n${results.length - bad.length} of ${results.length} use cases are the same${alone ? ' (prototype only)' : ''}`); if (!args.length) console.log(`${web.length - missing.length - Object.keys(without).length} of ${web.length} web use cases have a test${missing.length ? `. Without one: ${missing.join(' ')}` : ''}${Object.entries(without).map(([id, why]) => `\nleft out: ${id}: ${why}`).join('')}`); process.exit(bad.length || (!args.length && missing.length) ? 1 : 0);
