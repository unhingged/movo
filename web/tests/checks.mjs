// "Is this right?" with answers of its own: two tags pressed quickly on a slow network, and the question about what came along.   node tests/checks.mjs [folder for pictures]
import { app, at, stop } from './_open.mjs';

const shots = process.argv[2]; let bad = 0;
const ok = (yes, what, saw = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes || saw === '' ? '' : `: ${JSON.stringify(saw)}`}`); };
const film = { id: 'dune', kind: 'movie', name: 'Dune', year: 2021 }, series = { id: 'severance', kind: 'series', name: 'Severance', year: 2022 }, folder = { id: 'a', kind: 'movie', path: '/media/Movies', tag: null, says: null };
const check = (o) => ({ id: 'c1', requestId: 'r1', code: 'extra', why: 'One file inside isn\'t an episode.', sure: true, canFile: true, title: film, asked: film, what: 'Movie, 2021', by: [{ id: 'nora', name: 'Nóra' }], release: 'x', app: 'qBittorrent',
  clues: [{ ok: true, text: 'Name and year fit' }], goes: '/media/Movies/Dune (2021)', howTitle: 'Linked', howText: 'A second name for the same file. It takes no extra space and sharing goes on.', tags: [], folderId: null, byTags: '/media/Movies', folders: [folder], rules: [], ruleId: null,
  files: [{ path: 'a.mkv', name: 'Dune.2021.mkv', size: 7e9, kind: 'video', title: null, goes: null, chosen: false }], byHand: false, ...o });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** What movo has. The calls arrive in the order of their delays, as on poor Wi-Fi. */
function movo(first, delays = []) {
  const has = { all: [first], calls: [], n: 0, loads: 0 };
  const asks = {
    '/checks': (r) => { has.loads++; return r.fulfill({ json: has.all }); }, '/checks/count': (r) => r.fulfill({ json: { waiting: has.all.length } }), '/downloads': (r) => r.fulfill({ json: { now: [], filed: [], away: [] } }),
    '/tags': (r) => r.fulfill({ json: { rules: [], ask: 'unsure', upperWins: false, movies: [], series: [], languages: [], qualities: [], tags: [] } }), '/clients': (r) => r.fulfill({ json: [] }),
    '/checks/c1': async (r) => { const c = r.request().postDataJSON(); await wait(delays[has.n++] ?? 0); if (c.tags) has.all = has.all.map((x) => ({ ...x, tags: x.tags.map((t) => ({ ...t, on: c.tags.includes(t.tag) })) })); has.calls.push(c); return r.fulfill({ status: 204 }); },
    '/checks/c1/yes': (r) => { has.calls.push('yes'); has.all = []; return r.fulfill({ json: { here: 1, coming: 0, undo: ['c1'], stayed: null, folder: null } }); },
    '/checks/c1/leave': (r) => { has.calls.push('leave'); has.all = []; return r.fulfill({ json: { here: 1, coming: 0, undo: ['c1'], stayed: null, folder: null } }); },
  };
  return { has, asks };
}
const tag = (t, name, on = false) => ({ tag: t, name, on });

{
  const { has, asks } = movo(check({ tags: [tag('animation', 'Animation'), tag('family', 'Family'), tag('4k', '4K')] }), [900, 60, 60]), { page, errors, close } = await app({ asks });
  await page.goto(`${at}/checks`);
  const one = (n) => page.getByRole('switch', { name: n, exact: true }), on = async () => { const l = []; for (const n of ['Animation', 'Family', '4K']) if (await one(n).getAttribute('aria-checked') === 'true') l.push(n); return l.join(); };
  await one('Animation').click(); await wait(300); await one('Family').click(); await wait(100);
  ok(await on() === 'Animation,Family', 'both switches move at once', await on());
  const seen = new Set(); for (let i = 0; i < 30; i++) { seen.add(await on()); await wait(40); }
  ok(seen.size === 1, 'neither jumps back while movo is slow', [...seen]);
  await one('4K').click(); await one('Animation').click(); await wait(700);
  const now = has.all[0].tags.filter((t) => t.on).map((t) => t.name).join();
  ok(now === 'Family,4K' && await on() === now, 'movo has what the page shows', [now, await on()]);
  ok(!errors.length, 'no errors', errors); await close();
}

for (const [press, says] of [['Keep it', 'It\'s in the library'], ['Leave it out', 'It stays out of the library']]) {
  const { has, asks } = movo(check({ code: 'more', why: 'Season 2 is in there too.', sure: false, requestId: null, title: series, asked: series, what: 'Series, season 2', by: [], goes: '/media/Series/Severance (2022)', folders: [{ ...folder, kind: 'series', path: '/media/Series' }], byTags: '/media/Series',
    stays: press === 'Keep it' ? '/media/downloads/finished' : null, clues: [{ ok: false, text: 'Season 2 is in there too, and nobody asked for it' }, { ok: true, text: 'What was asked for is in the library' }], tags: [tag('4k', '4K')], files: [1, 2, 3].map((n) => ({ path: `${n}`, name: `Severance.S02E0${n}.mkv`, size: 2e9, kind: 'video', title: null, goes: null, chosen: false })) }));
  const { page, errors, close } = await app({ asks }); await page.goto(`${at}/checks`); await page.locator('.fi-do').waitFor();
  const buttons = await page.locator('.fi-do button').allInnerTexts(); ok(buttons.join() === 'Keep it,Leave it out', `the question about season 2 has two answers`, buttons);
  ok(!await page.getByRole('button', { name: 'Another title' }).count(), 'which title it is isn\'t in question');
  ok(await page.getByText('If you leave it out, the files stay in /media/downloads/finished.').count() === (press === 'Keep it' ? 1 : 0), 'it says where the files stay, and only when they do');
  if (shots && press === 'Keep it') { await wait(500); await page.screenshot({ path: `${shots}/more.png` }); await page.setViewportSize({ width: 420, height: 900 }); await wait(300); await page.screenshot({ path: `${shots}/more-420.png` }); await page.setViewportSize({ width: 1440, height: 900 }); }
  await page.getByRole('button', { name: press }).click(); await page.getByText(says).waitFor();
  ok(has.calls.join() === (press === 'Keep it' ? 'yes' : 'leave'), `"${press}" says "${says}"`, has.calls); ok(!errors.length, 'no errors', errors); await close();
}
await stop(); console.log(bad ? `${bad} wrong` : 'everything as it should be'); process.exit(bad ? 1 : 0);
