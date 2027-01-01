// Every moment of the prototype's "See how movo moves", played in the prototype and in the web app (/kit/motion): the same things
// have to move, equally long, on the same curve and over the same way.   npm run motion [moment ...]
import { app, at, proto, stop } from './_open.mjs';

// Notes every animation that starts. Ways are rounded to 2 px: the menu beside the page isn't the same length
const RECORD = () => {
  const names = () => Object.fromEntries(['glide', 'snap', 'pop', 'soft', 'leave'].map((n) => [getComputedStyle(document.documentElement).getPropertyValue(`--mo-${n}`).trim().replace(/\s+/g, ''), n])), play = Element.prototype.animate; window.moved = [];
  Element.prototype.animate = function (frames, o) {
    const cls = [...this.classList].filter((c) => !/^(web|light|dark|still|screen)$/.test(c) || this.matches('i.light')).sort().join('.') || `${[...(this.parentElement?.classList ?? [])].join('.')} > ${this.tagName.toLowerCase().replace(/^a$/, 'button')}`, round = (v) => String(v).replace(/-?\d+(\.\d+)?(e-?\d+)?/g, (n) => (Math.abs(n) > 12 ? Math.round(n / 2) * 2 : Math.round(n * 100) / 100));
    if (o.duration !== 1) window.moved.push({ t: performance.now(), what: `${cls.replace(/^(main)$/, 'main')}${o.pseudoElement ?? ''} ${o.duration}ms${o.delay ? ` after ${o.delay}` : ''} ${names()[String(o.easing).replace(/\s+/g, '')] ?? o.easing} ${o.fill} ${frames.map((f) => Object.entries(f).map(([k, v]) => `${k} ${round(v)}`).join(', ')).join(' > ')}` });
    return play.call(this, frames, o);
  };
  // What the styles play: the wall, and the light in a frame (that one goes round and round, so once is enough)
  addEventListener('animationstart', (e) => { const x = `${e.target.className.trim().replace(/\s+/g, ' ')} plays ${e.animationName} ${e.elapsedTime}s in, ${getComputedStyle(e.target, e.pseudoElement || null).animationDuration.split(',')[0]}`; if (e.animationName !== 'mo-light') window.moved.push({ t: performance.now(), what: x }); }, true);
  // How often the page with the moments was left or came back. A slow computer can do both between two looks
  const start = () => [...document.querySelectorAll('.mo-wall')].some((n) => !n.closest('.mo-fx')); let here = start(); window.turns = 0;
  new MutationObserver(() => { if (start() !== here) { here = !here; window.turns++; } }).observe(document, { childList: true, subtree: true });
};
// A moment is over when whoever left the page is back, nothing is about to move or still moves, and the browser has drawn three times without anything new. How long that
// takes is up to the computer: it draws late when it's busy, and what the styles play is only written down with the next picture
const rest = (p, turns = 0) => p.evaluate((wanted) => new Promise((ok, no) => {
  const until = performance.now() + 20_000; let calm = 0, n = -1;
  const look = () => {
    const moves = window.turns < wanted || document.getAnimations().some((a) => a.timeline === document.timeline && (a.pending || a.playState === 'running') && a.effect.getComputedTiming().endTime !== Infinity);
    calm = moves || window.moved.length !== n ? 0 : calm + 1; n = window.moved.length;
    if (calm > 2) ok(); else if (performance.now() > until) no(new Error(window.turns < wanted ? "the page with the moments didn't come back" : 'it never came to rest')); else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}), turns);
// name, what to press, how long to watch at least, and what is there at the end when that comes by a clock
const MOMENTS = [
  ['poster flies and comes home', 'Play: The poster comes along', 2300], ['sections', 'Play: Changing sections', 1700], ['first time on Discover', 'Play: Seeing Discover for the first time', 2300],
  ['frames until ready', 'Play: Asked until ready', 5600, () => document.querySelector('[data-k="g-frames"] .frames.full')], ['sheet opens', 'Play: A sheet', 500], ['sheet closes', 'Done', 400], ['question opens', 'Play: A question', 500], ['question closes', 'Cancel', 400], ['message comes and goes', 'Play: A message', 3800, () => !document.querySelector('.toasts:not(.mo-gone) .toast')],
  ['approve', 'Approve Past Lives', 900], ['approve the last', 'Approve Arrival', 900], ['put back', 'Put them back', 700], ['another order', 'Reorder: the list in another order', 600], ['one less', 'Take one away: one poster', 600], ['one back', 'Bring one back: one poster', 600],
  ['a button that waits', 'Test: A button that waits', 2300, () => document.body.innerText.includes('It turned into a tick')], ['a tick', 'A tick', 500], ['a choice', 'Month', 500], ['something wrong', 'Check: An entry that is wrong', 500], ["setup's wall", "Play: Setup's wall", 1900, () => document.querySelectorAll('.mo-wall .poster').length === 6],
];
// Another page has other content: how many posters come and where one flies from is up to that. In the prototype downloads go on
// meanwhile, so its Library gets a new film while it's open: how a card makes room is played in the lists below
const NAV = ['poster flies and comes home', 'sections', 'first time on Discover'];
// Where a sheet, a question and a message are every 50 ms, with everything on the page held still at that moment
const FRAMES = [['Play: A sheet', '.sheet', 420], ['Play: A question', '.alert', 300], ['Play: A message', '.toast', 380]];
// All of it in one go, because a message is gone by itself after a while
const frames = (p, box, what, ms) => p.evaluate(([b, w, most]) => {
  const out = [], all = () => document.getAnimations().filter((a) => a.timeline === document.timeline);
  for (let at = 0; at <= most; at += 50) { all().forEach((a) => { a.pause(); a.currentTime = at; }); const n = document.querySelector(`${b} > :not(.mo-fx) ${w}`), r = n.getBoundingClientRect(), c = getComputedStyle(n); out.push([r.x, r.y, r.width, r.height].map((x) => Math.round(x * 2) / 2).join(' ') + ` ${(+c.opacity).toFixed(2)}`); }
  all().filter((a) => a.effect.getComputedTiming().endTime !== Infinity).forEach((a) => a.finish()); return out;
}, [box, what, ms]);
const only = process.argv.slice(2); let bad = 0;
await Promise.all([['', {}], [' in a narrow window', { width: 420 }], [' with less movement', { less: true }]].map(async ([how, o]) => {
  const P = await proto('world=home&screens=web:nora:motion', o), W = await app({ role: 'owner', ...o }); await W.page.goto(`${at}/kit/motion`); await W.page.waitForSelector('.mo-list');
  const both = [[P.page, P.page.locator(P.box)], [W.page, W.page.locator('#movo')]]; for (const [p] of both) { await p.evaluate(RECORD); await rest(p); }
  for (const [name, press, watch, end] of MOMENTS) {
    if (only.length && !only.some((x) => name.includes(x))) continue;
    const [a, b] = await Promise.all(both.map(async ([p, box], i) => { await p.evaluate(() => { window.moved.length = window.turns = 0; }); const n = box.getByRole('button', { name: press, exact: true }).or(box.getByRole('checkbox', { name: press, exact: true })).last(); await n.scrollIntoViewIfNeeded(); await p.waitForTimeout(150); await n.click(); await p.waitForTimeout(watch); if (end) await p.waitForFunction(end); await rest(p, NAV.includes(name) ? 2 : 0); return p.evaluate((nav) => { const l = window.moved.map((m) => m.what); return nav ? [...new Set(l.filter((x) => !/^(mo-roll|card (160|280|360)ms)/.test(x)).map((x) => x.replace(/^(mo-fly[^ ]*).*?(\d+ms.*?)translate\([^)]*\) scale\([^)]*\)/, '$1 $2 from where it was').replace(/^card 320ms( after \d+)?/, 'card 320ms, 22 between')))] : l; }, NAV.includes(name)); }).map((x) => x.catch((e) => [`FAILED ${e.message.split('\n')[0]}`])));
    const left = a.slice(), extra = b.filter((x) => { const i = left.indexOf(x); if (i < 0) return true; left.splice(i, 1); return false; });
    if (left.length || extra.length || (!a.length && !o.less)) { bad++; console.log(`FAIL ${name}${how} (${a.length} and ${b.length})`); left.slice(0, 7).forEach((x) => console.log(`       prototype ${x.slice(0, 230)}`)); extra.slice(0, 7).forEach((x) => console.log(`       web app   ${x.slice(0, 230)}`)); } else console.log(`ok   ${name}${how}: ${a.length ? `${a.length} movements` : 'nothing moves in either'}`);
  }
  for (const [press, what, ms] of only.length ? [] : FRAMES) {
    const l = await Promise.all(both.map(async ([p, box], i) => { await box.getByRole('button', { name: press, exact: true }).last().click(); await p.waitForSelector(`${i ? '#movo' : P.box} > :not(.mo-fx) ${what}`); const out = await frames(p, i ? '#movo' : P.box, what, ms); await p.keyboard.press('Escape'); await p.waitForTimeout(400); await rest(p); return out; }));
    const off = l[0].findIndex((x, i) => x !== l[1][i]); if (off >= 0) { bad++; console.log(`FAIL ${what} frame by frame${how}: at ${off * 50} ms ${l[0][off]} in the prototype, ${l[1][off]} in the web app`); } else console.log(`ok   ${what} frame by frame${how}: ${l[0].length} frames`);
  }
  // A poster leans towards the pointer and catches the light there
  if (!only.length) {
    const l = await Promise.all(both.map(async ([p, box]) => { const n = box.locator('.mo-list .poster').first(); await n.evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(500); const r = await n.boundingBox(); await p.mouse.move(r.x + r.width * 0.2, r.y + r.height * 0.3); await p.mouse.move(r.x + r.width * 0.25, r.y + r.height * 0.3); await p.waitForTimeout(900); await rest(p); return n.evaluate((e) => [getComputedStyle(e).transform, getComputedStyle(e, '::before').translate, getComputedStyle(e, '::before').opacity].map((x) => x.replace(/-?\d+\.\d+(e-?\d+)?/g, (v) => String(Math.round(v * 100) / 100))).join(' | ')); }));
    // The light follows the pointer, and a list that stands a fraction of a pixel lower moves it by a few hundredths of a percent. All else has to be the same
    const PERCENT = /-?\d+(?:\.\d+)?(?=%)/g, [a, b] = l.map((x) => (x.match(PERCENT) ?? []).map(Number)), same = l[0].replace(PERCENT, '') === l[1].replace(PERCENT, '') && a.length === b.length && a.every((n, i) => Math.abs(n - b[i]) <= 0.1);
    if (!same || (!o.less && !l[0].startsWith('matrix3d'))) { bad++; console.log(`FAIL a poster leans${how}: ${l[0]} in the prototype, ${l[1]} in the web app`); } else console.log(`ok   a poster leans${how}: ${l[0]}`);
  }
  if (W.errors.length) { bad++; console.log(`FAIL errors${how}: ${[...new Set(W.errors)].join(' | ')}`); } await P.close(); await W.close();
}));
await stop(); console.log(bad ? `${bad} moments differ` : 'every moment is the same'); process.exit(bad ? 1 : 0);
