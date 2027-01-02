// "Make room" with answers of its own: movo looks at the requests that wait a moment after the room is there, and the page still says how many carried on. Then a large library: which titles
// the sheet shows, the next ones, an answer that fails, an older movo, and a deletion that frees nothing.   node tests/room.mjs
import { app, at, soon, stop } from './_open.mjs';

let bad = 0;
const ok = (yes, what, saw = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes || saw === '' ? '' : `: ${JSON.stringify(saw)}`}`); };
const line = (id, name) => ({ id, titleId: id, kind: 'movie', titleName: name, year: 2023, by: [{ id: 'nora', name: 'Nóra' }], askedAt: '2026-12-27T10:00:00Z', state: 'nothing', percent: 0, minutesLeft: null, stuck: { code: 'space', text: 'No room for it', unfinished: false, missing: false }, holdUntil: null, paused: false, seasons: [] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// late: how long after the answer movo has looked at each of them. Before 0 it has looked while the page still waits for the answer. Null: it still has no room
for (const [what, late, says, most] of [['late', [1200], '58 GB freed, and 1 download carried on', 2500], ['quick', [-300], '58 GB freed, and 1 download carried on', 1000], ['for one of two', [400, null], '58 GB freed, and 1 download carried on', 4500], ['for none', [null], '58 GB freed', 4500], ['with nobody waiting', [], '58 GB freed', 1000]]) {
  let answered = Infinity, asked = 0;
  const all = late.map((_, i) => line(`r${i}`, ['Past Lives', 'Aftersun'][i])), group = (lines) => ({ lines, count: lines.length });
  const asks = {
    '/overview': (r) => r.fulfill({ json: { waiting: group([]), moving: group([]), newest: null } }),
    '/library/folders': (r) => r.fulfill({ json: [{ id: 'm', kind: 'movie', path: '/media/Movies', tag: null, free: 6.4e9, total: 4e12, titles: 9 }] }),
    '/requests': (r) => { asked++; return r.fulfill({ json: { asking: group([]), moving: group(all.map((x, i) => (late[i] !== null && Date.now() - answered >= late[i] ? { ...x, stuck: null, state: 'searching' } : x))), ready: group([]), declined: group([]), left: { limit: null, left: null, again: null }, boss: 'Nóra', newest: null } }); },
    '/files/room': async (r) => {
      if (r.request().method() === 'GET') return r.fulfill({ json: { free: 6.4e9, titles: [{ title: { id: 'dune', kind: 'movie', name: 'Dune', year: 2021 }, size: 58.4e9, quality: '4K', addedAt: null, frees: 58.4e9, why: null, seen: 'x' }] } });
      answered = Date.now() + 700; await wait(700); return r.fulfill({ json: { freed: 58.4e9, gone: ['Dune'], kept: [] } });
    },
  };
  const { page, errors, close } = await app({ asks });
  // The page itself notes when the answer came, when it said so and what. From here it would also be measured how busy this computer is, and the message could be gone again
  await page.addInitScript(() => {
    const ask = window.fetch; window.fetch = async (...a) => { const r = await ask(...a); if (a[1]?.method === 'POST' && a[0].endsWith('/files/room')) window.answered = performance.now(); return r; };
    addEventListener('DOMContentLoaded', () => new MutationObserver(() => { const it = [...document.querySelectorAll('body *')].filter((e) => /GB freed/.test(e.textContent)).at(-1); if (it) { window.said ??= performance.now(); window.saw = it.innerText.trim(); } }).observe(document.body, { subtree: true, childList: true, characterData: true }));
  });
  await page.goto(`${at}/`);
  await page.getByRole('button', { name: 'Make room' }).click(); await page.getByRole('checkbox', { name: /Dune/ }).click();
  await page.getByRole('button', { name: 'Delete 1 title' }).click(); await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
  // Something else loads the list anew while the page waits, as a live event does
  await wait(550); const before = asked; await page.evaluate(() => import('/src/api/client.ts').then((m) => { m.queries.invalidateQueries({ queryKey: ['requests'] }); })); if (what === 'quick') ok(await soon(() => asked, (n) => n > before) > before, 'the list was loaded again before the answer came', asked);
  await page.waitForFunction(() => window.said, null, { timeout: 20_000 }).catch(() => {});
  const [took, saw] = await page.evaluate(() => [Math.round(window.said - window.answered), window.saw ?? 'nothing']);
  ok(saw === says, `looked ${what}: "${says}"`, saw); ok(took < most, 'and nobody waits longer than needed', took); ok(!await page.getByRole('dialog').count(), 'the sheet is closed'); ok(!errors.length, 'no errors', errors);
  await close();
}
/* A library of 1,455 titles on a full disk, and another disk. older: a movo that gives twelve and says no more. freed: what each part of a deletion frees */
const NAMES = 'Dune,Interstellar,Arrival,Oppenheimer,Coco,Whiplash,Her,Parasite,Amelie,Stalker,Heat,Alien'.split(',');
async function large({ total = 1455, older = false, freed = 9e9, breaks = [], dead = [], stops = Infinity, disks = 2, ...o } = {}) {
  const gone = new Set(), asked = [], posts = [], fails = [...breaks];
  const all = Array.from({ length: total }, (_, i) => ({ title: { id: `t${i}`, kind: 'movie', name: NAMES[i] ?? `Title ${i + 1}`, year: 2001 }, size: (90 - i / 40) * 1e9, quality: '4K', addedAt: new Date(Date.now() - (i ? i * 40 : 1040) * 864e5).toISOString(), frees: (90 - i / 40) * 1e9, why: null, seen: `s${i}` }));
  const disk = (path, name) => ({ path, name, kind: 'Hard disk', state: 'fine', free: 21e9, total: 24e12, movies: 1, series: 0, unnamed: 0, downloads: 0, other: 0, titles: total, lately: 0, latelyTitles: 0, folders: [] });
  const asks = {
    '/overview': (r) => r.fulfill({ json: { waiting: { lines: [], count: 0 }, moving: { lines: [], count: 0 }, newest: null } }),
    '/library/folders': (r) => r.fulfill({ json: [{ id: 'm', kind: 'movie', path: '/movies/library', tag: null, free: 21e9, total: 24e12, titles: total }] }),
    '/files/storage': (r) => { asked.push('storage'); return older ? r.fulfill({ status: 404, json: { code: 'missing', message: "This isn't here.", field: null } }) : r.fulfill({ json: { disks: [disk('/movies', '/movies'), disk('/series', '/series')].slice(0, disks), titles: total, movies: total, series: 0, size: 1, qualities: [] } }); },
    '/files/room': async (r) => {
      if (r.request().method() === 'POST') { const { titles } = r.request().postDataJSON(); posts.push(titles.length); if (posts.length > stops) return r.fulfill({ status: 409, json: { code: 'busy', message: 'The disk stopped answering.', field: null } }); titles.forEach((t) => gone.add(t.titleId)); return r.fulfill({ json: { freed, gone: titles.map((t) => all.find((x) => x.title.id === t.titleId).title.name), kept: [] } }); }
      const u = new URL(r.request().url()), skip = older ? 0 : +(u.searchParams.get('skip') ?? 0), take = older ? 12 : +(u.searchParams.get('take') ?? 12), left = all.filter((t) => !gone.has(t.title.id)); asked.push(u.search);
      if (!skip && dead.length) return r.fulfill({ status: 409, json: { code: 'busy', message: dead.shift(), field: null } });
      if (skip && fails.length) return r.fulfill({ status: 409, json: { code: 'busy', message: fails.shift(), field: null } });
      return r.fulfill({ json: { free: 21e9, titles: left.slice(skip, skip + take), ...(older ? {} : { total: left.length, size: 1, path: '/movies' }) } });
    },
  };
  const a = await app({ asks, ...o }), sheet = a.page.getByRole('dialog', { name: 'Make room' }); await a.page.goto(`${at}/`); await a.page.getByRole('button', { name: 'Make room' }).click(); await sheet.locator('.ps-of').or(sheet.getByRole('button', { name: 'Try again' })).first().waitFor();
  const says = async (text) => { await sheet.getByText(text, { exact: true }).waitFor({ timeout: 20_000 }).catch(() => {}); return (await sheet.locator('.ps-of').innerText()).trim(); };
  return { ...a, sheet, asked, posts, says, rows: () => sheet.getByRole('checkbox').count(), more: sheet.getByRole('button', { name: 'Show more' }), again: sheet.getByRole('button', { name: 'Try again' }), toast: async (t) => { await a.page.getByText(t).waitFor({ timeout: 20_000 }).catch(() => {}); return (await a.page.locator('.toast').innerText().catch(() => 'nothing')).trim(); } };
}
const pick = async (s, ...names) => { for (const n of names) await s.sheet.getByRole('checkbox', { name: new RegExp(`^${n},? `) }).or(s.sheet.getByRole('checkbox').filter({ has: s.page.locator('b', { hasText: new RegExp(`^${n}$`) }) })).first().click(); };
const erase = async (s, n) => { await s.sheet.getByRole('button', { name: `Delete ${n} title${n > 1 ? 's' : ''}` }).click(); const q = s.page.getByRole('alertdialog').or(s.page.getByRole('dialog', { name: /^Delete/ })).last(), text = await q.innerText(); await q.getByRole('button', { name: 'Delete', exact: true }).click(); return text; };

const focused = (s) => s.page.evaluate(() => (document.activeElement?.querySelector('b') ?? document.activeElement)?.textContent);
{ // Which ones, and the next ones, for the mouse and for the keyboard
  const s = await large({ breaks: ['The disk is asleep.'] }), text = 'The 12 largest of 1,455 titles on /movies, the fullest disk.'; let saw = await s.says(text);
  ok(saw === text, `it says "${text}"`, saw); ok(await s.rows() === 12, 'and shows twelve', await s.rows()); ok(/added 2 years ago/.test(await s.sheet.getByRole('checkbox').first().innerText()), 'and says how long they are here in years', await s.sheet.getByRole('checkbox').first().innerText());
  await pick(s, 'Dune'); await s.more.click(); await s.again.waitFor(); const note = (await s.sheet.locator('.note').innerText()).replace(/\s+/g, ' ');
  ok(note === "The next ones didn't load The disk is asleep. Try again", 'an answer that fails has its own words', note); ok(await s.rows() === 12 && !await s.more.count(), 'what was there stays, with one button', await s.rows());
  await s.again.click(); saw = await s.says('The 36 largest of 1,455 titles on /movies, the fullest disk.'); ok(/^The 36 /.test(saw) && await s.rows() === 36 && !await s.sheet.locator('.note').count(), 'Try again brings the next 24', [saw, await s.rows()]);
  ok(s.asked.at(-1) === '?skip=12&take=24', 'and asks for those only', s.asked); ok(await s.sheet.getByRole('checkbox', { checked: true }).count() === 1, 'what was chosen stays chosen');
  await s.more.focus(); await s.page.keyboard.press('Enter'); saw = await s.says('The 60 largest of 1,455 titles on /movies, the fullest disk.'); const on = await soon(() => focused(s), (x) => x === 'Title 37'); ok(/^The 60 /.test(saw) && on === 'Title 37', 'the keyboard goes on at the first new one', [saw, on]);
  // The posters of this library are missing. That is only found out on the way down, and nothing may jump then
  await s.page.evaluate(() => { window.moved = 0; const play = Element.prototype.animate; Element.prototype.animate = function (...x) { if (this.matches('.row') && /"translate":"0px -?[1-9]/.test(JSON.stringify(x[0]))) window.moved++; return play.apply(this, x); }; });
  await s.sheet.getByRole('checkbox').nth(38).hover(); for (let i = 0; i < 6; i++) { await s.page.mouse.wheel(0, 200); await wait(50); } await wait(500); const moved = await s.page.evaluate(() => window.moved); ok(moved === 0, 'no row moves by itself while somebody scrolls', moved);
  // Seven go in two parts, because movo answers after each, and the question names four at most
  await pick(s, ...NAMES.slice(1, 7)); const q = await erase(s, 7), said = await s.toast(/freed/); ok(/Dune, Interstellar, Arrival and 4 more will be deleted from the disk\. This can't be undone\./.test(q), 'the question names four at most', q); ok(s.posts.join() === '6,1' && said === '18 GB freed', 'seven go in two parts, and both are counted', [s.posts, said]); ok(!s.errors.length, 'no errors', s.errors); await s.close();
}
{ // The last ones: the button goes, and the keyboard goes on at the first new one
  const s = await large({ total: 19, disks: 1, breaks: ['The disk is asleep.'] }); let saw = await s.says('The 12 largest of 19 titles.'); ok(saw === 'The 12 largest of 19 titles.', 'with one disk it has no name', saw);
  await s.more.focus(); await s.page.keyboard.press('Enter'); await s.again.waitFor(); const back = await soon(() => focused(s), (x) => x === 'Try again'); ok(back === 'Try again', 'when it fails the keyboard is on Try again', back);
  await s.page.keyboard.press('Enter'); saw = await s.says('19 titles, the largest first.'); const on = await soon(() => focused(s), (x) => x === 'Title 13'); ok(saw === '19 titles, the largest first.' && !await s.more.count() && on === 'Title 13', 'after the last ones the keyboard is on the first new one', [saw, on]); await s.close();
}
for (const [n, freed, says] of [[1, 0, '1 title deleted'], [3, 0, '3 titles deleted'], [1, 4e5, '1 MB freed']]) { const s = await large({ freed }); await pick(s, ...NAMES.slice(0, n)); await erase(s, n); const saw = await s.toast(/freed|deleted$/); ok(saw === says, `${freed} bytes measured: "${says}"`, saw); await s.close(); }
{ // It stops after the first part
  const s = await large({ freed: 0, stops: 1 }); await pick(s, ...NAMES.slice(0, 7)); await erase(s, 7); const note = s.sheet.locator('.note.need'); await note.waitFor(); const saw = (await note.innerText()).replace(/\s+/g, ' '); ok(/^6 titles deleted, but not everything is gone Dune, .* and Whiplash are gone\. The disk stopped answering\.$/.test(saw), 'what went before it stopped is said', saw); ok(await s.sheet.count() === 1, 'and the sheet stays'); await s.close();
}
{ const s = await large({ older: true }), saw = await s.says('The 12 largest titles.'), foot = await s.sheet.locator('.foot').innerText(); ok(saw === 'The 12 largest titles.', 'an older movo: "The 12 largest titles."', saw); ok(foot.startsWith('A newer movo on your server shows the others too.') && !await s.more.count() && await s.rows() === 12, 'and it says how to get at the others', foot); ok(!s.asked.includes('storage'), "it isn't asked for what it doesn't know", s.asked); await s.close(); }
{ const s = await large({ dead: ['The library is being read.'] }), saw = (await s.sheet.locator('.in').innerText()).replace(/\s+/g, ' '); ok(/This didn't load The library is being read\. Try again/.test(saw), 'when nothing loads it says why', saw); await s.again.click(); const then = await s.says('The 12 largest of 1,455 titles on /movies, the fullest disk.'); ok(/^The 12 largest of/.test(then) && await s.rows() === 12, 'and Try again brings the list', then); await s.close(); }
{ const s = await large({ total: 0 }), saw = await s.says('There is nothing here yet that could go.'); ok(saw === 'There is nothing here yet that could go.' && !await s.sheet.locator('.group').count(), 'an empty library says so', saw); await s.close(); }
if (process.env.LOOK) for (const [w, dark] of [[1440, false], [1440, true], [390, false], [390, true]]) { const s = await large({ width: w, dark, breaks: ['The disk is asleep.'] }), at_ = (k) => `${process.env.LOOK}/w-${k}-${w}${dark ? '-dark' : ''}.png`; await s.says('The 12 largest of 1,455 titles on /movies, the fullest disk.'); await pick(s, 'Arrival'); await wait(500); await s.page.screenshot({ path: at_('top') }); await s.more.scrollIntoViewIfNeeded(); await wait(200); await s.page.screenshot({ path: at_('end') }); await s.more.click(); await s.again.waitFor(); await s.again.scrollIntoViewIfNeeded(); await wait(300); await s.page.screenshot({ path: at_('fail') }); await s.close(); }
await stop(); console.log(bad ? `${bad} wrong` : 'everything as it should be'); process.exit(bad ? 1 : 0);
