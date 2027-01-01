// The page "movo asks" with answers of its own: one press answers, the next question comes, Undo, a failed answer, two tags pressed quickly on a slow network.   node tests/checks.mjs [folder for pictures]
import { app, at, soon, stop } from './_open.mjs';

const shots = process.argv[2]; let bad = 0;
const ok = (yes, what, saw = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes || saw === '' ? '' : `: ${JSON.stringify(saw)}`}`); };
const film = { id: 'dune', kind: 'movie', name: 'Dune', year: 2021 }, series = { id: 'severance', kind: 'series', name: 'Severance', year: 2022 }, folder = { id: 'a', kind: 'movie', path: '/media/Movies', tag: null, says: null };
const check = (o) => ({ id: 'c1', requestId: 'r1', code: 'extra', why: 'One file inside isn\'t an episode.', sure: true, canFile: true, title: film, asked: film, what: 'Movie, 2021', by: [{ id: 'nora', name: 'Nóra' }], release: 'Dune.2021.1080p.WEB.x264', app: 'qBittorrent',
  clues: [{ ok: true, text: 'Name and year fit' }], goes: '/media/Movies/Dune (2021)', howTitle: 'Stored once', howText: 'It takes no extra space and sharing goes on.', tags: [], folderId: null, byTags: '/media/Movies', folders: [folder], rules: [], ruleId: null,
  files: [{ path: 'a.mkv', name: 'Dune.2021.mkv', size: 7e9, kind: 'video', title: null, goes: null, chosen: false }], byHand: false, stays: null, stuck: null, ...o });
const card = (id, name, year, kind = 'movie') => ({ id, kind, name, year, hasPoster: true, standing: { kind: 'none' } });
const ask = (id, guesses, o = {}) => ({ id, sets: [id], kind: 'movie', read: guesses[0]?.name ?? 'Clip', year: null, season: null, file: `${id}/${(guesses[0]?.name ?? 'Clip').replace(/ /g, '.')}.mkv`, files: 1, size: 4e9, resolution: 1080, guesses, lead: guesses.length === 1 ? guesses[0].id : null, same: null, why: 'The file gives no year.', minutes: null, runs: null, together: null, folder: `/media/Movies/${id}`, near: [], nearMore: 0, inside: [], leave: null, was: null, ours: false, ...o });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** What movo has. The calls arrive in the order of their delays, as on poor Wi-Fi. */
function movo({ checks = [], files = [], delays = [], fails = {} }) {
  const has = { all: checks, files, calls: [], n: 0, undone: [] }, without = (r) => { const p = new URL(r.request().url()).searchParams; return p.getAll('without'); };
  const settled = () => ({ here: 1, coming: 0, undo: ['c1'], stayed: null, folder: null });
  const asks = {
    '/checks': (r) => r.fulfill({ json: has.all.filter((x) => !without(r).includes(x.id)) }), '/checks/count': (r) => r.fulfill({ json: { waiting: has.all.length } }), '/downloads': (r) => r.fulfill({ json: { now: [], filed: [], away: [] } }),
    '/tags': (r) => r.fulfill({ json: { rules: [], ask: 'unsure', upperWins: false, movies: [], series: [], languages: [], qualities: [], tags: [] } }), '/clients': (r) => r.fulfill({ json: [] }),
    '/library/asks': (r) => { const w = without(r), left = has.files.filter((x) => !w.includes(x.id)); return r.fulfill({ json: { questions: left.length, files: left.reduce((n, x) => n + x.files, 0), items: left.slice(0, +new URL(r.request().url()).searchParams.get('take')) } }); },
    '/library/asks/clear': (r) => r.fulfill({ json: has.files.filter((x) => x.lead) }),
    '/library/asks/answers': async (r) => { const { answers } = r.request().postDataJSON(), was = has.files; await wait(delays[has.n++] ?? 0); has.calls.push(answers.map((a) => `${a.sets.join('+')}=${a.titleId ?? 'out'}`).join()); if (fails[answers[0].sets[0]]) { const say = fails[answers[0].sets[0]]; delete fails[answers[0].sets[0]]; return r.fulfill(say); } has.files = has.files.filter((x) => !answers.some((a) => a.sets.includes(x.id))); has.undone.push(was); return r.fulfill({ json: { undo: 'u1', files: 1, late: 0 } }); },
    '/library/asks/undo/u1': (r) => { has.files = has.undone.pop(); has.calls.push('undo'); return r.fulfill({ status: 204 }); },
    '/downloads/undo': (r) => { has.calls.push('undo'); return r.fulfill({ status: 204 }); },
    '/discover/search': (r) => r.fulfill({ json: { titles: [card('arrival', 'Arrival', 2016), card('dune-1984', 'Dune', 1984)], people: [], total: 2, pages: 1, page: 1 } }),
    '/checks/c1': async (r) => { const c = r.request().postDataJSON(), late = delays[has.n++] ?? 0; await (late.then ? late : wait(late)); if (c.tags) has.all = has.all.map((x) => ({ ...x, tags: x.tags.map((t) => ({ ...t, on: c.tags.includes(t.tag) })) })); has.calls.push(c); return r.fulfill({ status: 204 }); },
    '/checks/c1/yes': (r) => { has.calls.push(['yes', r.request().postDataJSON()]); has.all = []; return r.fulfill({ json: settled() }); },
    '/checks/c1/leave': (r) => { has.calls.push(['leave']); has.all = []; return r.fulfill({ json: settled() }); },
  };
  return { has, asks };
}
const tag = (t, name, on = false) => ({ tag: t, name, on }), press = (page, name) => page.locator('.as-do').getByRole('button', { name }).click(), says = async (page, text) => { await page.getByRole('heading', { name: text, exact: true }).waitFor(); };
const picture = async (page, name) => { if (!shots) return; await wait(700); await page.screenshot({ path: `${shots}/${name}.png` }); };

// Files: one press each, Undo, skipping, a double press, an answer that fails
{
  const { has, asks } = movo({ files: [ask('f1', [card('arrival', 'Arrival', 2016)]), ask('f2', [card('dune-1984', 'Dune', 1984), card('dune', 'Dune', 2021)], { why: 'Two films have this name.' }), ask('f3', [card('coco', 'Coco', 2017)]), ask('f4', [], { read: 'Clip', guesses: [], why: 'movo found no title with this name.' })], delays: [600], fails: { f3: { status: 500, json: { code: 'unknown', message: "movo couldn't do that. Its log says more.", field: null } } } }), { page, errors, close } = await app({ asks });
  await page.goto(`${at}/checks`); await says(page, 'Is this Arrival?');
  ok(await page.locator('.as-left').innerText() === '4 left', 'it says how many are left', await page.locator('.as-left').innerText());
  await picture(page, 'is');
  await page.locator('.as-do').getByRole('button', { name: /^Yes/ }).dblclick(); await says(page, 'Which Dune is it?');
  ok(await page.locator('.as-left').innerText() === '3 left', 'the next one comes before movo has answered', await page.locator('.as-left').innerText());
  await wait(900); ok(await soon(() => has.calls.join(), Boolean) === 'f1=arrival', 'a double press answers one question', has.calls);
  ok(await soon(() => page.evaluate(() => document.activeElement?.tagName), (x) => x === 'H2') === 'H2', 'the new question has the cursor');
  await page.keyboard.press('2'); await says(page, 'Is this Coco?'); ok(await soon(() => has.calls.at(-1), (x) => x === 'f2=dune') === 'f2=dune', 'the second poster answers with 2', has.calls);
  await page.keyboard.press('z'); await says(page, 'Which Dune is it?'); ok(await soon(() => has.calls.at(-1), (x) => x === 'undo') === 'undo' && has.files.length === 3, 'Z puts it back', has.calls);
  ok(await page.locator('.as-left').innerText() === '3 left', 'and it counts again', await page.locator('.as-left').innerText()); await picture(page, 'which');
  await page.keyboard.press('s'); await says(page, 'Is this Coco?'); await page.keyboard.press('Enter'); await page.getByText("movo couldn't do that").waitFor(); await says(page, 'Is this Coco?'); ok(true, 'an answer that failed brings its question back');
  await page.keyboard.press('Enter'); await says(page, 'What is this?'); ok(await page.getByLabel('Search for the title').inputValue() === 'Clip', 'the search starts with what movo read');
  await page.locator('.as-pick').first().waitFor(); await picture(page, 'what'); await press(page, 'Skip'); await says(page, "That's all for now"); const n = has.calls.length; ok(has.files.length === 2, 'skipped ones are untouched', has.files.map((x) => x.id));
  await page.getByRole('button', { name: 'Look at them again' }).click(); await says(page, 'Which Dune is it?'); ok(has.calls.length === n, 'and come back when asked');
  ok(!errors.length, 'no errors', errors); await close();
}

// All the clear ones in one go
{
  const { has, asks } = movo({ files: [ask('f1', [card('arrival', 'Arrival', 2016)]), ask('f2', [card('coco', 'Coco', 2017)]), ask('f3', [card('dune-1984', 'Dune', 1984), card('dune', 'Dune', 2021)])] }), { page, errors, close } = await app({ asks });
  await page.goto(`${at}/checks`); await page.getByRole('button', { name: 'Yes to the 2 clear ones' }).click(); await picture(page, 'clear'); await page.getByRole('button', { name: 'Yes to all 2' }).click(); await says(page, 'Which Dune is it?');
  await page.getByText('2 titles sorted').waitFor(); ok(has.calls.join() === 'f1=arrival,f2=coco', 'one call for all of them', has.calls);
  await page.getByRole('button', { name: /^Undo/ }).click(); await says(page, 'Is this Arrival?'); ok(await soon(() => has.files.length, (n) => n === 3) === 3, 'one Undo for all of them'); ok(!errors.length, 'no errors', errors); await close();
}

// Tags are under More
{
  // movo answers the first press only when both switches were seen
  let free; const seenBoth = new Promise((r) => { free = r; });
  const { has, asks } = movo({ checks: [check({ tags: [tag('animation', 'Animation'), tag('family', 'Family'), tag('4k', '4K')] })], delays: [seenBoth, 60, 60] }), { page, errors, close } = await app({ asks });
  await page.goto(`${at}/checks`); await page.getByRole('button', { name: 'More' }).click();
  const one = (n) => page.getByRole('switch', { name: n, exact: true }), on = async () => { const l = []; for (const n of ['Animation', 'Family', '4K']) if (await one(n).getAttribute('aria-checked') === 'true') l.push(n); return l.join(); };
  await one('Animation').click(); await wait(300); await one('Family').click();
  const both = await soon(on, (x) => x === 'Animation,Family'); ok(both === 'Animation,Family', 'both switches move before movo has answered', both);
  const seen = new Set(); for (let i = 0; i < 30; i++) { if (i === 12) free(); seen.add(await on()); await wait(40); }
  ok(seen.size === 1, 'neither jumps back while movo is slow', [...seen]);
  await one('4K').click(); await one('Animation').click();
  const kept = () => has.all[0].tags.filter((t) => t.on).map((t) => t.name).join(), now = await soon(kept, (x) => x === 'Family,4K'); await soon(on, (x) => x === now);
  ok(now === 'Family,4K' && await on() === now, 'movo has what the page shows', [now, await on()]);
  await picture(page, 'more-open'); ok(!errors.length, 'no errors', errors); await close();
}

for (const [label, text] of [['Keep it', 'Severance is in the library'], ['Leave it out', 'It stays out of the library']]) {
  const { has, asks } = movo({ checks: [check({ code: 'more', why: 'Season 2 is in there too.', sure: false, requestId: null, title: series, asked: series, what: 'Series, season 2', by: [], goes: '/media/Series/Severance (2022)', folders: [{ ...folder, kind: 'series', path: '/media/Series' }], byTags: '/media/Series',
    stays: label === 'Keep it' ? '/media/downloads/finished' : null, clues: [{ ok: false, text: 'Season 2 is in there too, and nobody asked for it' }, { ok: true, text: 'What was asked for is in the library' }], tags: [tag('4k', '4K')], files: [1, 2, 3].map((n) => ({ path: `${n}`, name: `Severance.S02E0${n}.mkv`, size: 2e9, kind: 'video', title: null, goes: null, chosen: false })) })] });
  const { page, errors, close } = await app({ asks }); await page.goto(`${at}/checks`); await says(page, 'Keep the rest of Severance too?');
  ok(!await page.getByRole('button', { name: 'No, another one' }).count(), 'which title it is isn\'t in question');
  ok(await page.getByText('If you leave it out, the files stay in /media/downloads/finished.').count() === (label === 'Keep it' ? 1 : 0), 'it says where the files stay, and only when they do');
  if (label === 'Keep it') { await picture(page, 'more'); await page.setViewportSize({ width: 420, height: 900 }); await picture(page, 'more-420'); await page.setViewportSize({ width: 1440, height: 900 }); }
  await press(page, label); await page.getByText(text).waitFor(); await says(page, 'All sorted');
  ok(has.calls[0][0] === (label === 'Keep it' ? 'yes' : 'leave'), `"${label}" says "${text}"`, has.calls); ok(!errors.length, 'no errors', errors); await close();
}
// In the setup guide the same question stands under what movo found, with only its answers
for (const [width, dark] of [[1440, true], [900, false], [420, false]]) {
  const { has, asks } = movo({ files: [ask('f1', [card('arrival', 'Arrival', 2016)]), ask('f2', [card('dune', 'Dune', 2021), card('dune-1984', 'Dune', 1984)], { why: 'Two films have this name.' })] });
  const wall = ['her', 'coco', 'parasite', 'whiplash', 'dune', 'severance', 'bluey', 'arcane'].map((id) => ({ id, name: id, kind: 'movie' }));
  const { page, errors, close } = await app({ width, dark, done: false, asks: { ...asks,
    '/setup': (r) => r.fulfill({ json: { hasOwner: true, needsCode: false, at: 'library', far: 'library', skipped: [] } }), '/setup/place': (r) => r.fulfill({ json: '' }),
    '/catalogue': (r) => r.fulfill({ json: { state: 'fine', key: null, fixed: true, region: 'HU', says: null } }), '/library/folders': (r) => r.fulfill({ json: [] }),
    '/library/scan': (r) => r.fulfill({ json: { running: false, reading: null, movies: 15, series: 4, size: 6e11, waiting: 0, unsure: has.files.length, wall, problem: null } }),
  } });
  await page.goto(`${at}/setup`); await says(page, 'Is this Arrival?'); await picture(page, `setup-${width}`);
  if (width === 1440) ok(!await page.locator('.as-more').isVisible() && !await page.locator('.as-left').isVisible(), 'in setup only the question and its answers stand');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `setup, ${width} wide: nothing sticks out`);
  await press(page, 'Yes'); await page.locator('.as-pick').first().waitFor(); ok(has.calls[0] === 'f1=arrival', 'one press answers there too', has.calls);
  if (width === 420) await picture(page, 'setup-which-420'); ok(!errors.length, 'no errors', errors); await close();
}
await stop(); console.log(bad ? `${bad} wrong` : 'everything as it should be'); process.exit(bad ? 1 : 0);
