// Compares how the prototype and the real app move. In look.mjs a card that jumps where it should glide looks the same.
//
//   node tools/moves.mjs [name ...]          a name may end with *, such as title*
//   --at http://localhost:6710               another stage
//   --pages my-pages.json                    another list than tools/stage/pages.json
//
// Two checks, one line each: "ok" or what is missing. A press that moves more than in the prototype is "ok" and says so.
//   A page:  everything that has a data-k in the prototype, so that it can glide, come and go, needs one in the real app too. The names may differ.
//            Things are told apart by what they are and by their first words, without the title in a poster.
//   A press: what glided, came, went, travelled to another list, popped or counted up, on both sides. Then the same press with reduced motion,
//            where nothing may move in the real app. PRESSES below says what is pressed. How long and on which curve is what `npm run motion` in web/ checks.
//
// Needs Playwright: web/node_modules/playwright-core, or MOVO_PLAYWRIGHT="folder of playwright-core".
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { youtube } from './youtube.mjs';

/** A step is what to press, or [what to press, the words to wait for], or { type: [field, text] }, or { until: [text, how often] } to let time run.
    slow: how many milliseconds the made-up OpenSubtitles takes for each answer. Without it, it answers at once, and what movo says meanwhile is gone before it can move. */
const NORA = { proto: 'world=home&screens=web:nora:', world: 'home', as: '/stage/as/nora' };
const PRESSES = [
  { name: 'approve', case: 'admin-approve', steps: ['Approve Past Lives'] },
  { name: 'decline', ...NORA, proto: `${NORA.proto}requests`, real: '/requests', steps: ['Decline Past Lives', "It isn't out in good quality yet", 'Decline'] },
  { name: 'ask', case: 'me-ask', steps: ['Show Dune', 'Ask for it', 'Ask'] },
  { name: 'season', case: 'me-seasons', steps: ['Season 2', 'Ask for it', 'Season 1'] },
  { name: 'choice', case: 'rq-series', steps: ['Small files', 'Tonight'] },
  { name: 'switch', ...NORA, proto: `${NORA.proto}person:id:aron`, real: '/people/aron', steps: ["Approve Áron's requests without asking"] },
  { name: 'title', ...NORA, proto: `${NORA.proto}discover`, real: '/discover', steps: ['Show Dune', 'Arrival', 'Back'] },
  { name: 'top', ...NORA, proto: `${NORA.proto}discover`, real: '/discover', steps: ['Read more', 'Back'] },
  { name: 'trailer', case: 'ti-here', steps: ['Play the trailer, from YouTube', 'Close the trailer', 'More about it', 'Close'] },
  { name: 'menu', ...NORA, proto: `${NORA.proto}overview`, real: '/overview', steps: ['Discover', 'Library', 'Requests', 'Discover', 'Library'] },
  { name: 'answer', case: 'su-many', steps: ["40 files movo isn't sure about", 'Yes ↵', 'Skip', 'Undo'] },
  { name: 'indexer', case: 'co-add', steps: ['Add an indexer', { type: ['Find a site', 'harb'] }, 'NZB Harbor', { type: ['API key', 'harbor-key-1a2b'] }, ['Test and add', 'works and is added']] },
  { name: 'filter', case: 'me-filter', steps: ['Filters', 'Series', '2020s', 'Disney+', ['Show 4 titles', 'Most popular first'], 'Remove 2020s', 'Clear all'] },
  { name: 'soon', case: 'me-soon', steps: ['Night Ferry', 'Ask for it', ['Ask', 'movo waits for'], 'Back'] },
  { name: 'own', case: 'admin-own', steps: ['Make your own', 'Only 4K', 'HDR first', ['Save and use', '4K, HDR first, up to'], 'Good on a TV'] },
  { name: 'level', case: 'co-quality', steps: ['/media/Kids', 'Done'] },
  { name: 'sub-film', case: 'sb-film', slow: 900, steps: ['Hungarian and English subtitles', 'HU', 'Another line', 'Something is wrong with them', "They don't belong to this", ['Fix it', 'These are new'], 'Remove them', 'Undo'] },
  { name: 'sub-time', case: 'sb-film', steps: ['Hungarian and English subtitles', 'HU', 'Something is wrong with them', ['Fix it', 'movo finds nothing to move'], 'Earlier', 'Before', 'After'] },
  { name: 'sub-series', case: 'sb-series', steps: ['2 episodes without Hungarian subtitles', ['Get both', 'Every episode has them'], 'Done'] },
  { name: 'sub-pick', case: 'sb-film', steps: ['Hungarian and English subtitles', 'HU', 'Choose others by hand', ['Use the one: made for another copy', 'subtitles are next to the film'], 'Undo'] },
  { name: 'sub-langs', case: 'sb-overview', steps: ['Languages', 'French', 'More languages', 'Done'] },
  { name: 'sub-history', case: 'sb-history', steps: ['Undo: Knives Out, moved the Hungarian subtitles by 2.4 seconds', 'Do again: Knives Out, moved the Hungarian subtitles by 2.4 seconds'] },
  { name: 'finish', ...NORA, proto: `${NORA.proto}requests`, real: '/requests', steps: [{ until: ['Ready to watch', 2] }] },
];

const root = fileURLToPath(new URL('..', import.meta.url)), only = [], o = {};
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) o[a.slice(2)] = process.argv[++i]; else only.push(a); }
const from = process.env.MOVO_PLAYWRIGHT || `${root}web/node_modules/playwright-core`, pw = createRequire(`${from}/package.json`)(from);
const store = `${homedir()}/Library/Caches/ms-playwright`, shells = existsSync(store) ? readdirSync(store).filter((d) => d.startsWith('chromium_headless_shell-')).sort() : [];
const shell = shells.length ? readdirSync(`${store}/${shells.at(-1)}`).map((d) => `${store}/${shells.at(-1)}/${d}/chrome-headless-shell`).find(existsSync) : undefined;
const browser = await pw.chromium.launch({ executablePath: shell }), plan = JSON.parse(readFileSync(o.pages ?? `${root}tools/stage/pages.json`, 'utf8')), at = o.at ?? plan.at;
const ALONE = `.board-header, .cases, .strip, .wire, .slot > header, .slot:not(.webby) { display: none !important; }
  .slot.webby .web { position: fixed !important; inset: 0; z-index: 99; width: auto !important; height: auto !important; border-radius: 0 !important; box-shadow: none !important; }`;
const known = JSON.parse(readFileSync(`${root}tests/cases/_known.json`, 'utf8')).moves ?? {};
const PROTO = '.slot.webby .web', wanted = (n) => !only.length || only.some((x) => (x.endsWith('*') ? n.startsWith(x.slice(0, -1)) : n === x));

/** Runs in both pages before anything else. */
const RECORD = () => {
  const KIT = ['row', 'card', 'poster', 'group', 'sheet', 'alert', 'toast', 'page', 'tag', 'seg', 'frames', 'toggle', 'rows'];
  window.kind = (e) => { const c = [...e.classList].filter((x) => !/^(on|now|done|has-img|mv|ok|run|wait|bad|ask)$/.test(x)); return KIT.find((k) => c.includes(k)) ?? c.map((x) => x.replace(/^(ad|me|ti|rq|rb|su|co|si|fi|no|mo|ph|do|ix|dl)-/, ''))[0] ?? `${e.parentElement ? kind(e.parentElement) : ''} > ${e.tagName.toLowerCase()}`; };
  window.first = (e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let poster = ''; while (w.nextNode()) { const t = w.currentNode.data.trim().replace(/\s+/g, ' ').slice(0, 40), at = w.currentNode.parentElement; if (!t || at.closest('svg, .mo-fx')) continue; if (!at.closest('.poster')) return t; poster ||= t; } return poster || (e.getAttribute('aria-label') ?? e.querySelector('img[alt]')?.alt ?? ''); };
  window.moved = []; window.shifts = [];
  const WAYS = ['translate', 'scale', 'rotate', 'transform'], play = Element.prototype.animate;
  Element.prototype.animate = function (frames, how) {
    const f = Array.isArray(frames) ? frames : [], uses = (k) => new Set(f.map((x) => String(x[k] ?? ''))).size > 1, ms = typeof how === 'number' ? how : how.duration, inside = this.firstElementChild, box = (s) => this.closest(s);
    if (ms > 1 && WAYS.some(uses)) window.shifts.push(kind(this));
    const w = box('.mo-roll') ? ['counts up', box('.mo-roll').style.cssText.match(/top: ?([\d.]+)/)?.[1] ?? '', 'a number']
      : this.matches('.mo-carry') ? ['travels', this, inside ? kind(inside) : 'row'] : this.matches('.mo-ghost, .mo-gone, .mo-old') || uses('opacity') && +f.at(-1).opacity === 0 ? ['goes', this, this.matches('.mo-old') ? 'page' : kind(this.matches('.mo-ghost, .mo-gone') && inside ? inside : this)]
        : how.pseudoElement ? ['slides', this, kind(this.parentElement)] : uses('opacity') && +f[0].opacity < 0.5 ? ['comes', this, kind(this)] : uses('scale') && !uses('translate') ? ['pops', this, kind(this.parentElement)] : uses('translate') || uses('transform') ? ['glides', this, kind(this)] : null;
    if (w && ms > 1) window.moved.push(w);
    return play.call(this, frames, how);
  };
  addEventListener('transitionrun', (e) => { if (WAYS.includes(e.propertyName) && getComputedStyle(e.target, e.pseudoElement || null).transitionDuration.split(',').some((d) => parseFloat(d) > 0.01)) { window.shifts.push(kind(e.target)); if (!e.target.matches(':hover, :hover *')) window.moved.push(['slides', e.target, kind(e.target)]); } }, true);
};
/** What moved since the last time: how, what, how many different ones. */
const taken = () => { const by = {}; for (const [how, e, what] of window.moved) (by[`${what} ${how}`] ??= new Set()).add(e); const r = { by: Object.fromEntries(Object.entries(by).map(([k, s]) => [k, s.size])), shifts: [...new Set(window.shifts)] }; window.moved = []; window.shifts = []; return r; };
/** What can move on this page, and what is there at all. */
const keyed = (sel) => {
  const seen = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; }, top = document.querySelector(sel);
  return { can: [...top.querySelectorAll('.page [data-k], .over [data-k]')].filter((e) => seen(e) && !e.matches('main, .light, .page, .sheet')).map((e) => [kind(e), first(e)]), words: [...new Set([...top.querySelectorAll('.page *, .over *')].filter(seen).map(first))] };
};

const world = async (c) => (await c.cookies()).find((x) => x.name === 'stage')?.value;
/** The same page in both, in a world of its own. The time stands still in the prototype and on the stage until a step lets it run. more: other pages of that world. */
async function both(p, less, act, more = []) {
  for (let again = 0; ; again++) {
    const look = { viewport: { width: 1440, height: 900 }, reducedMotion: less ? 'reduce' : 'no-preference' }, [a, b] = await Promise.all([browser.newContext(look), browser.newContext(look)]); let mine; await Promise.all([youtube(a), youtube(b)]);
    try {
      const [x, y] = await Promise.all([a, b].map(async (c) => { await c.addInitScript(RECORD); const q = await c.newPage(); q.setDefaultTimeout(8000); return q; }));
      const r = await y.request.post(`${at}/stage/${p.case ? `case/${p.case}` : `world/${p.world}`}`, { timeout: 120_000 }); if (!r.ok()) throw new Error(r.status() === 503 ? 'the stage is full, try again' : `the stage doesn't know ${p.case ?? p.world} (${r.status()})`);
      if (p.slow) await y.request.post(`${at}/stage/slow/${p.slow}`);
      const start = await r.json(), said = []; mine = await world(b); let who;
      for (const q of [p, ...more]) {
        const as = q.as ?? (start.as && `/stage/as/${start.as}`); if (as && as !== who) { await b.clearCookies({ name: /^(?!stage$)/ }); await y.goto(at + (who = as)); }
        await Promise.all([x.goto(`file://${root}prototype/try.html?theme=light&still&${q.proto ?? `case=${q.case}`}`).then(() => x.addStyleTag({ content: ALONE })), y.goto(at + (q.real ?? start.path))]);
        await Promise.all([rest(x), rest(y)]); said.push(await act(x, y, q));
      }
      if (mine !== await world(b)) throw new Error('taken'); return said;
    } catch (e) { if (again > 2 || mine === await world(b).catch(() => mine) && !/full|taken/.test(e.message)) throw e; } finally { await Promise.all([a.close(), b.close()]); }
  }
}
/** Until nothing is asked any more, and a second longer, so everything that moves has begun. */
async function rest(page) {
  let open = 0, last = Date.now(); const by = (n) => (r) => { if (!/\/live\b/.test(r.url())) { open = Math.max(0, open + n); last = Date.now(); } }, up = by(1), down = by(-1), end = Date.now() + 8000;
  page.on('request', up); page.on('requestfinished', down); page.on('requestfailed', down);
  while (Date.now() < end && (open || Date.now() - last < 1000)) await page.waitForTimeout(50);
  page.off('request', up); page.off('requestfinished', down); page.off('requestfailed', down);
}
async function step(page, sel, how) {
  const real = sel === 'body', seen = () => page.evaluate((q) => document.querySelector(q).innerText, sel);
  const [s, words] = Array.isArray(how) ? how : [how]; await page.evaluate(taken);
  if (s.type) { await page.locator(sel).getByLabel(s.type[0]).last().fill(s.type[1]); return; }
  if (s.until) {
    for (let i = 0; (await seen()).split(s.until[0]).length - 1 < s.until[1]; i++) { if (i > 60) throw new Error(`"${s.until[0]}" never came`); if (real) await page.request.post(`${at}/stage/time/1`, { timeout: 120_000 }); else await page.evaluate(() => { Movo.tick(Movo.stage.world.W, true); Movo.stage.draw(); }); await page.waitForTimeout(500); }
    return rest(page);
  }
  const hit = await page.evaluateHandle(([q, want]) => {
    const flat = (t) => (t ?? '').replace(/\s+/g, ' ').trim(), top = document.querySelector(q), can = (e) => [...e.querySelectorAll('button, a, [role="switch"], [role="checkbox"]')].filter((x) => x.getBoundingClientRect().height > 0 && !x.closest('.mo-fx')), over = [...top.querySelectorAll('.over')].map(can).filter((l) => l.length).at(-1), all = over ?? can(top);
    const says = (e) => [e.getAttribute('aria-label'), e.innerText].map(flat).filter(Boolean); return all.find((e) => says(e).includes(want)) ?? all.find((e) => says(e).some((t) => t.startsWith(want)));
  }, [sel, s]);
  if (!hit.asElement()) throw new Error(`nothing to press says "${s}" in the ${real ? 'real app' : 'prototype'}. There is: ${(await page.evaluate((q) => { const top = document.querySelector(q), can = (e) => [...e.querySelectorAll('button, a, [role="switch"]')].filter((x) => x.getBoundingClientRect().height > 0), l = [...top.querySelectorAll('.over')].map(can).filter((x) => x.length).at(-1) ?? can(top); return l.map((e) => e.getAttribute('aria-label') ?? e.innerText.split('\n')[0]).filter(Boolean); }, sel)).slice(-12).join(' | ')}`);
  await hit.asElement().scrollIntoViewIfNeeded(); await hit.asElement().click(); if (words) await page.locator(sel).getByText(words).first().waitFor({ timeout: 20_000 }); await rest(page);
}

const few = (all) => { const l = all.filter(Boolean); return l.slice(0, 5).join(', ') + (l.length > 5 ? ` and ${l.length - 5} more` : ''); }, named = (s) => (typeof s === 'string' ? s : Array.isArray(s) ? s[0] : s.type ? `type ${s.type[0]}` : s.until[0]);
/** Pages of one world. Opening them changes nothing, so they share it. */
async function pages([p, ...more]) {
  return both(p, true, async (x, y, q) => {
    try {
      for (const s of q.press ?? []) await x.locator(PROTO).locator(s).first().click(); for (const s of q.pressReal ?? q.press ?? []) await y.locator('body').locator(s).first().click(); if (q.press || q.pressReal) await Promise.all([rest(x), rest(y)]);
      return compare(...await Promise.all([x.evaluate(keyed, PROTO), y.evaluate(keyed, 'body')]));
    } catch (e) { return [null, e.message.split('\n')[0]]; }
  }, more);
}
function compare(m, n) {
  // The same words can be on several things, so each of the real app counts for one
  const left = n.can.map(([, t]) => t), lost = {}, away = [], only = (l, k) => l.can.filter((x) => x[0] === k).length === 1; let ok = 0;
  for (const [k, t] of m.can) { const i = left.indexOf(t); if (only(m, k) && only(n, k)) ok++; else if (i >= 0) { left.splice(i, 1); ok++; } else if (n.words.includes(t)) (lost[k] ??= []).push(t); else away.push(t); }
  const l = Object.entries(lost), other = away.length ? `. Not on the page of the real app: ${few(away.map((t) => `"${t}"`))}` : '';
  return [!l.length, l.length ? `${l.map(([k, t]) => `${t.length} × ${k} without data-k (${few(t)})`).join('; ')}${other}` : `${ok} things can move${other}`];
}
async function press(p) {
  const [[on], [less]] = await Promise.all([false, true].map((calm) => both(p, calm, async (x, y) => {
    const said = []; for (const s of p.steps) { await Promise.all([step(x, PROTO, s), step(y, 'body', s)]); said.push(await Promise.all([x.evaluate(taken), y.evaluate(taken)])); } return said;
  })));
  const bad = [], more = [], reasons = [];
  p.steps.forEach((s, i) => {
    const [a, b] = on[i].map((r) => r.by), all = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort(), say = (l) => `"${named(s)}": ${l.map((k) => `${k} ${a[k] ?? 0} → ${b[k] ?? 0}`).join(', ')}`;
    // Only the one movement that has a reason in tests/cases/_known.json: "moves": { "filter": { "Series: card comes": "why" } }
    const why = (k) => known[p.name]?.[`${named(s)}: ${k}`], lost = all.filter((k) => (a[k] ?? 0) > (b[k] ?? 0) && !(why(k) && reasons.push(`${k}, ${why(k)}`))), extra = all.filter((k) => (a[k] ?? 0) < (b[k] ?? 0)); if (lost.length) bad.push(say(lost)); if (extra.length) more.push(say(extra));
    const [own, real] = less[i].map((r) => r.shifts); if (real.length) bad.push(`"${named(s)}" with reduced motion: ${real.join(', ')} still ${real.length > 1 ? 'move' : 'moves'}${own.length ? ', in the prototype too. Nothing may' : ''}`);
  });
  const n = on.flatMap(([a]) => Object.values(a.by)).reduce((x, y) => x + y, 0);
  const also = (reasons.length ? `\n       known: ${reasons.join('; ')}` : '') + (more.length ? `\n       more in the real app, fine only when it comes from loading: ${more.join('; ')}` : '');
  return [[!bad.length, bad.length ? `missing, prototype → real app\n       ${bad.join('\n       ')}${also}` : `${more.length ? 'nothing is missing' : 'the same'}, ${n} movements, and none with reduced motion${also}`]];
}

// Eight pages of one world at a time, a use case or a press by itself
const sets = PRESSES.filter((p) => wanted(p.name)).map((p) => ({ names: [`press ${p.name}`], run: () => press(p) })), rows = [...plan.pages.filter((p) => wanted(p.name)).reduce((m, p) => { const k = p.case ? `case ${p.name}` : p.world; return m.set(k, [...(m.get(k) ?? []), p]); }, new Map()).values()];
for (const l of rows) for (let i = 0; i < l.length; i += 8) { const some = l.slice(i, i + 8); sets.push({ names: some.map((p) => p.name), run: () => pages(some) }); }
if (!sets.length) { console.log(`Nothing has this name. Presses: ${PRESSES.map((p) => p.name).join(' ')}. Pages: tools/stage/pages.json`); process.exit(1); }
const said = []; let next = 0, bad = 0, all = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (next < sets.length) {
    const k = next++, { names, run } = sets[k]; let l; try { l = await run(); } catch (e) { l = names.map(() => [null, e.message.split('\n')[0]]); }
    said[k] = l.map(([ok, text], i) => { all++; if (!ok) bad++; return ok === null ? `????  ${names[i]}: could not compare, ${text}` : `${ok ? 'ok  ' : 'FAIL'} ${names[i]}: ${text}`; }).join('\n');
  }
}));
console.log(said.join('\n')); await browser.close(); console.log(bad ? `\n${bad} of ${all} differ or could not be compared` : `\nall ${all} are the same`); process.exit(bad ? 1 : 0);
