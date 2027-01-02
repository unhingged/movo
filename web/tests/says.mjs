// What movo says by itself: the small message at the bottom, and the words beside a button. One at a time, how long, Undo, where a press goes, and that no error comes as a message.
// node tests/says.mjs
// LETTERS=Verdana node tests/says.mjs    the same with other letters. On Linux they are about as wide as these
import { readdirSync, readFileSync } from 'node:fs';
import { app, at, soon, stop, web, webkit } from './_open.mjs';

let bad = 0;
const ok = (yes, what, saw = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes || saw === '' ? '' : `: ${JSON.stringify(saw)}`}`); };

// ---------- Every call in the source ----------
/** What is between the brackets of a call, and its parts */
function call(s, from) {
  const parts = []; let deep = 0, start = from, i = from;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'") { i++; while (s[i] !== c) i += s[i] === '\\' ? 2 : 1; continue; }
    if (c === '`') { i++; let curly = 0; while (s[i] !== '`' || curly) { if (s[i] === '\\') i++; else if (s[i] === '$' && s[i + 1] === '{') { curly++; i++; } else if (s[i] === '}' && curly) curly--; i++; } continue; }
    if ('([{'.includes(c)) deep++;
    if (')]}'.includes(c)) { if (!deep) break; deep--; }
    if (c === ',' && !deep) { parts.push(s.slice(start, i).trim()); start = i + 1; }
  }
  parts.push(s.slice(start, i).trim()); return parts;
}
/* These have no Undo, and the page doesn't show them: it happened elsewhere, goes on later, or can't be taken back. Everything else either offers Undo or belongs beside the button */
const TOLD = ['Indexer removed', 'movo is now', 'Restored', 'No email for now', 'Phones hear nothing', 'runs movo now', 'removed`', 'was removed`', 'The new password is saved', 'you already had an account', 'carried on', 'gets the question', 'You hear when there is another copy', "'other'} one", 'gets a message', 'Looking for another one', 'waiting download', 'downloads to', 'freedLine', 'looks for subtitles from now on', 'movo can save here now', 'There are new ones', 'There are no other', 'subtitles are here', 'movo keeps looking', 'of their sites', 'can be read again', 'It waits again', 'This is a message'];
const files = readdirSync(`${web}src`, { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !/^kit\/(says|talk)\./.test(f)), calls = [];
for (const f of files) { const s = readFileSync(`${web}src/${f}`, 'utf8'); for (const m of s.matchAll(/(?<![\w.])toast\(/g)) calls.push([f, call(s, m.index + 6)]); if (/useToast|copyText\(/.test(s) && !/^kit\/(Copy|text)\./.test(f)) ok(false, `${f} says and copies with what the kit gives`); }
const errors = calls.filter(([, p]) => /\.message\b|problem\(|\berror\b/.test(p[0])), bare = calls.filter(([, p]) => (!p[1] || p[1] === 'undefined') && p[0] !== 'done' && !TOLD.some((t) => p[0].includes(t))), stops = calls.filter(([, p]) => /\.['"`]$/.test(p[0]));
ok(calls.length > 30, `${calls.length} messages in the source`); ok(!errors.length, 'none of them is an error', errors); ok(!bare.length, 'the ones without Undo say what the page does not show', bare); ok(!stops.length, 'and none ends with a full stop', stops);
const lost = calls.filter(([, p]) => /^\(\) => void\s/.test(p[1] ?? '')); ok(!lost.length, 'Undo gives its promise back, so movo can say when it fails', lost);

// ---------- In the browser ----------
const open = async (o) => {
  const a = await app(o); await a.page.goto(`${at}/kit`); await a.page.waitForSelector('#said');
  if (process.env.LETTERS) await a.page.addStyleTag({ content: `.mv { --body: ${process.env.LETTERS} !important; font-family: ${process.env.LETTERS} !important; }` });
  await a.page.evaluate(() => import('/src/kit/says.ts').then((m) => { window.says = m; window.done = []; }));
  const pill = a.page.locator('#movo > .toasts > .toast');
  /* What a press on its button meets in the very frame in which it comes. Asked in the page: from here each question takes its time, and on a busy computer the moment is over before the last one */
  const first = (text) => a.page.evaluate((t) => new Promise((done) => {
    says.toast(t, () => {});
    const look = () => { const r = document.querySelector('#movo > .toasts > .toast button')?.getBoundingClientRect(), n = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (n) done(n.closest('.toast button') ? 'Undo' : n.closest('.toast') ? 'pill' : 'page'); else requestAnimationFrame(look); };
    look();
  }), text);
  return { ...a, pill, first, text: async () => (await pill.count() ? (await pill.locator('> span').innerText()).trim() : ''), say: (text, undo, sign) => a.page.evaluate(([t, u, s]) => says.toast(t, u ? () => { done.push(u); } : undefined, s), [text, undo, sign]) };
};
{ // One at a time, and how long
  const s = await open(); await s.page.clock.install(); await s.page.clock.pauseAt(new Date(Date.now() + 1000));
  const after = async (ms) => { await s.page.clock.runFor(ms); return s.text(); }, is = (want) => soon(s.text, (x) => x === want);
  await s.say('Past Lives is off this row.'); ok(await is('Past Lives is off this row') === 'Past Lives is off this row', 'the last full stop goes', await s.text());
  ok(await after(3100) !== '' && await after(200) === '', 'one without a button goes after 3.2 seconds', await s.text());
  await s.say('Declined', 'a'); await is('Declined'); ok(await after(5900) === 'Declined' && await after(200) === '', 'one with Undo after 6');
  const long = 'Rule removed. Its files stay where they are, and new ones go to the other folder from now on'; await s.say(long); await is(long); ok(await after(long.length * 65 - 100) === long && await after(200) === '', 'a long sentence stays longer');
  await s.say('The first one'); await s.say('The second one'); ok(await is('The second one') === 'The second one' && await s.pill.count() === 1, 'the newest takes the place, and there is only one', await s.text());
  await s.say('Declined', 'b'); await is('Declined'); await s.say('English subtitles are here'); ok(await s.text() === 'Declined', 'one with Undo is not pushed away by one without', await s.text()); await after(400);
  await s.pill.getByRole('button', { name: 'Undo' }).click(); ok((await s.page.evaluate(() => done)).join() === 'b' && await is('English subtitles are here') === 'English subtitles are here', 'Undo does it, and then the one that waited comes', await s.text());
  await after(4000); await s.say('Declined', 'c'); await is('Declined'); await after(4000); const r = await s.pill.boundingBox(); await s.page.mouse.move(r.x + 30, r.y + 20); ok(await after(20_000) === 'Declined', 'it stays while the mouse is on it', await s.text());
  await s.page.mouse.move(5, 5); ok(await after(1300) === 'Declined' && await after(900) === '', 'and goes soon after', await s.text());
  await s.say('Declined', 'd'); await is('Declined'); await after(400); await s.pill.getByRole('button').focus(); ok(await after(20_000) === 'Declined', 'and while the keyboard is on Undo');
  ok(!s.errors.length, 'no errors', s.errors); await s.close();
}
{ // Undo that fails
  const s = await open(), fail = (status, message) => s.page.evaluate(([c, m]) => { window.tries = 0; says.toast('Declined', () => { tries++; return Promise.reject(Object.assign(new Error(m), { status: c })); }); }, [status, message]), undo = async () => { await s.page.waitForTimeout(350); await s.pill.getByRole('button').click(); };
  await fail(503, 'movo is busy.'); await undo(); ok(await soon(s.text, (x) => x === "movo couldn't take that back") === "movo couldn't take that back" && await s.pill.getByRole('button').innerText() === 'Try again', 'when Undo does not get through movo says so and offers it again', await s.text());
  await undo(); await soon(() => s.page.evaluate(() => tries), (n) => n === 2); ok(await s.page.evaluate(() => tries) === 2, 'and tries again');
  await fail(409, 'It was answered already.'); await undo(); ok(await soon(s.text, (x) => x === 'It was answered already') === 'It was answered already' && !await s.pill.getByRole('button').count(), 'where movo says why, its words come, and nothing to press', await s.text()); await s.close();
}
{ // Over a film nothing has a place for words
  const s = await open(); await s.page.evaluate(() => { window.asks = 0; says.wentWrong(new Error("movo doesn't answer"), "That didn't work", () => (++asks < 2 ? Promise.reject(new Error('no')) : 'done')); }); await s.pill.waitFor(); await s.page.waitForTimeout(450);
  ok(await s.text() === "That didn't work" && await s.pill.getByRole('button').innerText() === 'Try again', 'nobody answered: it says so, and offers it again', await s.pill.innerText()); await s.pill.getByRole('button').click(); await s.page.waitForTimeout(700);
  ok(await s.page.evaluate(() => asks) === 1 && await s.text() === "That didn't work", 'still nobody: it says so once more'); await s.pill.getByRole('button').click(); ok(await soon(() => s.page.evaluate(() => asks), (x) => x === 2) === 2 && await soon(() => s.page.locator('.toast:not(.mo-gone *)').count(), (x) => !x) === 0, 'and when it works, it goes');
  await s.page.evaluate(() => says.wentWrong(Object.assign(new Error('You asked for this already.'), { status: 409 }), "That didn't work", () => {})); ok(await soon(s.text, (x) => x === 'You asked for this already') === 'You asked for this already' && !await s.pill.getByRole('button').count(), 'where movo says why, only its words come');
  await s.page.evaluate(() => document.querySelector('.mv').requestFullscreen()); await s.page.evaluate(() => says.toast('There are new ones')); ok(await s.page.evaluate(() => !!document.fullscreenElement?.querySelector('.toasts')), 'in full screen the message is in the picture'); await s.close();
}
{ // Pressed again, the same button takes it back itself
  const s = await open(), save = s.page.getByRole('button', { name: 'Save changes' }); await save.click(); await s.say('Arrival is marked as watched', 'x'); await s.pill.waitFor();
  await s.page.getByRole('button', { name: 'Check', exact: true }).click(); ok(await s.pill.count() === 1, 'another button leaves it there'); await save.click(); ok(await soon(() => s.page.locator('.toast:not(.mo-gone *)').count(), (x) => !x) === 0, 'the button it came from takes the message away', await s.text()); await s.close();
}
for (const [name, o] of [['wide', {}], ['wide and dark', { dark: true }], ['narrow', { width: 402, height: 800 }], ['narrow and dark', { width: 360, height: 740, dark: true }]]) { // Place, sizes and where a press goes
  const s = await open(o), W = o.width ?? 1440, H = o.height ?? 900, under = (x, y) => s.page.evaluate(([a, b]) => { const n = document.elementFromPoint(a, b); return n.closest('.toast button') ? 'Undo' : n.closest('.toast') ? 'pill' : 'page'; }, [x, y]);
  const first = await s.first('Declined'); ok(first === 'page', `${name}: in the first moment a press goes to what lies under it`, first);
  await s.page.waitForTimeout(450); const p = await s.pill.boundingBox(), b = await s.pill.getByRole('button').boundingBox(), m = W > 720 ? 234 : 0, mid = b.x + b.width / 2;
  ok(Math.abs(p.x + p.width / 2 - (m + (W - m) / 2)) < 1.5 && Math.round(H - p.y - p.height) === (m ? 24 : 84), 'in the middle of the page, at the bottom', p); ok(Math.round(p.height) === 50 && Math.round(b.height) === 36, 'the pill is 50 high and Undo 36', [p.height, b.height]);
  const hits = [await under(mid, p.y + 2), await under(mid, p.y + p.height - 2), await under(p.x + 30, p.y + 25)]; ok(hits.join() === 'Undo,Undo,page', 'Undo takes a press over the whole height, and the rest lets it through', hits);
  await s.say('Rule removed. Its files stay where they are, and new ones go to /media/library/movies/Ultra HD', 'y'); await s.page.waitForTimeout(600); const l = await s.pill.boundingBox(); ok(l.width <= 460.5 && l.x >= 15.5 && l.x + l.width <= W - 15.5 && l.height < 80, 'a long one fits', l);
  const film = (on) => s.page.evaluate((x) => { document.querySelector('#film')?.remove(); if (x) { const n = document.createElement('div'); n.id = 'film'; n.className = 'wp'; n.style.cssText = 'position: fixed; inset: 0'; document.querySelector('.mv').append(n); } const z = (q) => +getComputedStyle(document.querySelector(q)).zIndex || 0; return x && z('.toasts') > z('#film'); }, on);
  const over = await film(true); await s.page.waitForTimeout(300); const f = await s.pill.boundingBox(); ok(over && Math.round(f.y) === 76 && Math.abs(f.x + f.width / 2 - W / 2) < 1.5, 'over a film it is on top, in the middle and under the round buttons', [over, f]); await film(false);
  const c = await s.page.evaluate(() => { const v = getComputedStyle(document.querySelector('.toast')), n = (k) => v.getPropertyValue(k).trim(), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), lum = (c) => c.map((x) => ((x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((t, x, i) => t + x * [0.2126, 0.7152, 0.0722][i], 0), than = (a, z) => { const [x, y] = [lum(a), lum(z)].sort((i, j) => j - i); return (x + 0.05) / (y + 0.05); };
    const fill = n('--pill').split(',').map(Number), part = +n('--pill-part'), over = [0, 255].map((g) => fill.map((x) => x * part + g * (1 - part))); return [['words', '--pill-ink', 4.5], ['the warning sign', '--pill-fail', 3]].map(([k, name, least]) => [k, Math.min(...over.map((g) => than(rgb(n(name)), g))), least]); });
  for (const [k, is, least] of c) ok(is >= least, `${k} keep ${least} to 1 over white and over black`, is);
  ok(!s.errors.length, 'no errors', s.errors); await s.close();
}
{ // Less movement: the same, without the way
  const s = await open({ less: true }); const n = await s.first('Declined'); ok(n === 'page', 'with less movement a press in the first moment goes through too', n); await s.close();
}
{ // Beside the button
  const s = await open(), words = s.page.locator('.at-it'); if (!webkit) await s.page.context().grantPermissions(['clipboard-write']);
  await s.page.getByRole('button', { name: 'Check', exact: true }).click(); ok(await words.innerText() === 'movo is up to date' && await words.evaluate((n) => n.parentElement.matches('.acts') && !!n.parentElement.querySelector('button')), 'the answer to a check stands beside its button'); ok(!await s.pill.count(), 'and is no message');
  ok((await s.page.locator('p.unseen[role="status"]').innerText()).trim() === 'movo is up to date', 'a screen reader hears it');
  await s.page.getByRole('button', { name: 'Save changes' }).click(); ok(await words.count() === 1 && await words.getAttribute('role') === 'alert' && await words.innerText() === 'This name is taken', 'an error takes its place', await words.allInnerTexts());
  await s.page.getByRole('button', { name: 'More' }).click(); ok(!await words.count(), 'and goes with the next press');
  /* The page itself watches the button: two seconds are over before the last question from here arrives on a busy computer */
  const copy = s.page.getByRole('button', { name: 'Copy', exact: true }).first(); await copy.evaluate((b) => {
    const wide = b.getBoundingClientRect().width, saw = window.saw = { says: '', off: 0, message: false }; let from;
    const look = () => {
      const did = document.querySelector('.b.did'), now = performance.now(); saw.message ||= !!document.querySelector('#movo > .toasts > .toast');
      if (did) { from ??= now; saw.says = did.innerText; saw.off = Math.max(saw.off, Math.abs(did.getBoundingClientRect().width - wide)); }
      if (from && !did) saw.lasts = Math.round(now - from); else requestAnimationFrame(look);
    };
    look();
  });
  await copy.click(); const saw = await soon(() => s.page.evaluate(() => window.saw), (x) => x.lasts);
  ok(saw.says === 'Copied' && saw.off < 1, 'a button that copies says so itself, and stays as wide as it was', saw); ok(!saw.message, 'without a message'); ok(saw.lasts > 1000 && saw.lasts < 4000, 'for two seconds', saw);
  await s.page.evaluate(() => { const b = document.querySelector('#said').previousElementSibling.querySelector('button'); says.here('The disk is full', 'fail', b); b.parentElement.remove(); }).catch((e) => ok(false, e.message)); ok(await soon(s.text, (x) => x === 'The disk is full') === 'The disk is full', 'when its place is gone an error comes as a message', await s.text()); await s.close();
}
await stop(); console.log(bad ? `${bad} wrong` : 'everything as it should be'); process.exit(bad ? 1 : 0);
