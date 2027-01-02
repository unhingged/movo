// Folders on one disk that each have a line of their own in the Compose file: what movo says about it, and how far a copy is. The stage has one line for all of them, so these answers are made up.
// The words are compared with the prototype.   node tests/apart.mjs
import { app, at, proto, soon, stop } from './_open.mjs';

let bad = 0;
const ok = (yes, what, saw = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes || saw === '' ? '' : `: ${JSON.stringify(saw)}`}`); };
const same = (real, drawn, what) => ok(real === drawn && !!real, `${what}, as in the prototype`, { real, drawn });
const words = async (x) => (await x.first().innerText()).replace(/\s+/g, ' ').trim();

const place = (path) => ({ path, there: true, free: 1.8e12, total: 8e12, disk: 'Storage', diskKind: 'Hard disk', fault: null });
const qb = { kind: 'qBittorrent', name: 'qBittorrent', address: 'http://qbittorrent:8080', user: 'admin', usesKey: false, answers: true, trouble: null, help: null, refused: false, version: '5.3.2', folder: null, linked: null };
const facts = { title: null, year: null, resolution: 2160, source: 'WEB-DL', codec: null, hdr: true, dolbyVision: false, audio: null, languages: [], seasons: [], episodes: [], group: null, proper: false, aired: null, subtitles: [] };
const load = (id, name, over) => ({ id, requestId: null, title: { id, kind: 'movie', name, year: 2016, poster: null }, what: 'Movie', release: name, facts, app: 'qBittorrent', state: 'filing', percent: 100, size: 14e9, speed: 0, secondsLeft: null, paused: false, stuck: null, way: [], at: 2, tags: [], checkId: null, ...over });
const copy = { percent: 40, minutesLeft: 2 };
const request = { id: 'r32', titleId: 'past-lives', kind: 'movie', titleName: 'Past Lives', year: 2023, by: [{ id: 'lili', name: 'Lili' }], askedAt: '2026-12-30T10:00:00Z', state: 'importing', percent: 100, minutesLeft: null, stuck: null, holdUntil: null, paused: false, seasons: [], episodes: [], qualityId: null, languages: [], release: null, declinedBecause: null, steps: [], copy };
const page1 = { request, mine: false, mayChange: false, mayCancel: true, mayUndo: false, followed: false, swap: false, boss: 'Nóra', note: null, askerLeft: null, more: null, wish: { seasons: [], episodes: [], qualityId: null, languages: [], start: 'now', startAt: null, folderId: null }, was: null, seasons: [], choices: { all: [], default: 'hd', languages: [], folder: null }, folders: [], look: { looking: false, at: null, found: 0, asked: 0, answered: 0, again: null, noIndexer: false }, gets: null, asAsked: null, qualities: [], languages: [], fixes: [], offers: [], parts: [], talk: [], questions: [], speed: null, goes: null, free: null, comes: null, fileProblem: null, qualityGone: false, old: null, stays: false, both: null };

/** above: the folder that can get the one line, or null when the paths have nothing in common. */
function home(above) {
  const [movies, series, done] = above ? ['/media/Movies', '/media/Series', '/media/downloads'] : ['/movies', '/series', '/downloads'], sent = [], put = [];
  let kept = false, at1 = movies;
  const folder = (id, path, kind, titles) => ({ id, path, kind, tag: null, titles, free: 1.8e12, total: 8e12, state: 'fine', says: null, vanished: 0, readAt: null, qualityId: null, mayHaveQuality: true });
  const list = (path, parent, names) => ({ path, name: path.split('/').at(-1), parent, folders: names.map((name) => ({ name, path: `${path}/${name}`, says: null, free: 1.8e12, isDisk: !path, things: 3 })), canRead: true, canWrite: true, free: 1.8e12, total: 8e12, usedFor: null, problem: null, inContainer: true, things: names.length });
  const json = (v) => (r) => r.fulfill({ json: typeof v === 'function' ? v(r) : v });
  return { sent, put, asks: {
    '/files/places': json((r) => { if (r.request().method() === 'PATCH') { sent.push(r.request().postDataJSON()); kept = true; } return { unfinished: place(null), finished: place(done), movies: place(at1), series: place(series), temp: false, skipFull: false, after: 'auto', linked: false, oneDisk: true, byTag: 0, torrentApp: 'qBittorrent', tempWorks: true, suggested: null, usenet: null, usenetSuggested: null, usenetSoon: null, docker: true, apart: { folders: [at1, series], above, kept } }; }),
    '/clients': json([qb]),
    '/library/folders': json(() => [folder('m', at1, 'movie', 15), folder('s', series, 'series', 4)]),
    '/library/folders/m': json((r) => { put.push(r.request().postDataJSON()); at1 = put.at(-1).path; return folder('m', at1, 'movie', 15); }),
    '/folders': json((r) => { const p = new URL(r.request().url()).searchParams.get('path') ?? ''; return p === '/media/Movies' ? list(p, '/media', []) : p === '/media' ? list(p, '', ['Movies', 'Series', 'downloads']) : list('', null, ['media']); }),
    '/downloads': json({ now: [load('arrival', 'Arrival', { detail: 'Copying, 40%, about 2 minutes', copy }), load('dune', 'Dune', { detail: 'Waiting for another copy' }), load('past-lives', 'Past Lives', { requestId: 'r32', detail: 'Waiting for another copy' })], filed: [], silent: [] }),
    '/requests': json({ waiting: { lines: [], count: 0 }, moving: { lines: [{ ...request, copy: null, followed: false, more: null }], count: 1 }, ready: { lines: [], count: 0 }, declined: { lines: [], count: 0 }, left: { limit: null, left: null, again: null }, newest: null }),
    '/requests/r32': json(page1),
    '/health': json({ at: '2026-12-30T10:00:00Z', groups: [{ group: 'files', lines: [{ id: 'places-apart', level: 'attention', title: 'movo copies every new film', text: 'Your folders are on one disk, but each has its own line in the Compose file. With one line for all of them a new film is there at once.', path: '/settings/places', group: 'files', icon: 'copy', act: { label: 'See how', open: '/settings/places', post: null }, off: false }] }] }),
  } };
}

for (const [id, above] of [['fi-line', '/media'], ['fi-paths', null]]) for (const width of [1440, 390]) {
  const { asks, sent } = home(above), W = await app({ asks, width }), P = await proto(`case=${id}&still`, { width }), drawn = P.page.locator(P.box), what = `${id}, ${width} wide`;
  await W.page.goto(`${at}/settings/places`);
  const note = (x) => x.locator('.note').filter({ hasText: 'movo copies every new film' });
  await note(W.page).waitFor(); same(await words(note(W.page)), await words(note(drawn)), `${what}: what movo says`);
  for (const x of [W.page, drawn]) await x.getByRole('button', { name: 'See how to change it' }).click();
  same(await words(W.page.getByRole('dialog')), await words(drawn.getByRole('dialog')), `${what}: how to change it`);
  const over = await W.page.getByRole('dialog').evaluate((d) => [...d.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > d.getBoundingClientRect().right + 1).length); ok(!over, 'nothing stands out of the window', over);
  for (const x of [W.page, drawn]) { await x.getByRole('dialog').getByRole('button', { name: 'Done' }).click(); await x.getByRole('button', { name: 'Keep it like this' }).click(); }
  const fine = (x) => x.getByText('All set, nothing to do here'); await fine(W.page).waitFor(); await fine(drawn).waitFor();
  ok(!await note(W.page).count() && !await note(drawn).count(), `${what}: whoever keeps it isn't told again`); ok(sent.length === 1 && sent[0].apart === true, 'movo hears about it once', sent);
  ok(!W.errors.length, 'no errors', W.errors); await W.close(); await P.close();
}

{ // The same films at a new path
  const { asks, put } = home(null), W = await app({ asks }), P = await proto('case=fi-paths&still'), drawn = P.page.locator(P.box);
  await W.page.goto(`${at}/settings/folders`); await drawn.getByRole('button', { name: 'See how to change it' }).click(); await drawn.getByRole('dialog').getByRole('button', { name: 'Folders' }).click();
  for (const [x, name] of [[W.page, 'the page'], [drawn, 'the prototype']]) {
    await x.getByRole('button', { name: /^\/movies/ }).click(); await x.getByRole('button', { name: 'Change the path of /movies' }).click();
    const d = x.getByRole('dialog').last(); await d.getByText('Where is it now?').waitFor(); await d.getByRole('button', { name: /^media/ }).click(); await d.getByRole('button', { name: /^Movies/ }).click(); await d.getByRole('button', { name: 'Use this folder' }).click();
    await x.getByRole('alertdialog').waitFor(); ok(true, `${name} asks before it takes the new path`);
  }
  same(await words(W.page.getByRole('alertdialog')), await words(drawn.getByRole('alertdialog')), 'the question');
  ok(!put.length, 'and nothing is changed before the answer', put);
  for (const x of [W.page, drawn]) await x.getByRole('button', { name: 'Yes, use it' }).click();
  await soon(() => put.length, (n) => n > 0); await W.page.evaluate(() => import('/src/api/client.ts').then((m) => { m.queries.invalidateQueries({ queryKey: ['library'] }); })); // as the live event does
  for (const [x, name] of [[W.page, 'the page'], [drawn, 'the prototype']]) { await x.getByRole('button', { name: 'Change the path of /media/Movies' }).waitFor(); ok(true, `${name} shows the new path`); }
  ok(put.length === 1 && put[0].path === '/media/Movies' && put[0].kind === 'movie', 'movo hears the new path once', put); ok(!W.errors.length, 'no errors', W.errors);
  await W.close(); await P.close();
}

{ // How far a copy is
  const { asks } = home('/media'), W = await app({ asks }), P = await proto('case=fi-copy&still'), R = await proto('case=fi-adding&still'), part = (x, t) => x.locator('.row .body').getByText(t, { exact: true });
  await W.page.goto(`${at}/downloads`);
  for (const [t, times] of [['Copying, 40%, about 2 minutes', 1], ['Waiting for another copy', 2], ['Past Lives', 1]]) for (const [x, name] of [[W.page, 'the page'], [P.page.locator(P.box), 'the prototype']]) ok(await soon(() => part(x, t).count(), (n) => n === times) === times, `${name}: ${t}`);
  for (const [x, name] of [[W.page, 'the page'], [P.page.locator(P.box), 'the prototype']]) { const full = await x.locator('[role=progressbar]').evaluateAll((l) => l.map((e) => e.getAttribute('aria-valuenow'))); ok(full.join() === '40,100,100', `${name}: the bars stand at 40, 100 and 100`, full); ok(!await x.getByRole('button', { name: /^Pause/ }).count(), `${name}: a copy has no Pause`); }
  await W.page.goto(`${at}/requests/r32`);
  for (const t of ['Adding to the library, 40%', 'About 2 min left']) for (const [x, name] of [[W.page, 'the page'], [R.page.locator(R.box), 'the prototype']]) ok(await soon(() => x.getByText(t, { exact: true }).count(), (n) => n > 0) > 0, `${name}: ${t}`);
  await W.page.goto(`${at}/health`); const line = W.page.locator('[data-k=places-apart]'); await line.waitFor();
  ok(await line.getByRole('link', { name: 'See how' }).or(line.getByRole('button', { name: 'See how' })).count() === 1, 'the health page leads there'); ok(!W.errors.length, 'no errors', W.errors);
  await W.close(); await P.close(); await R.close();
}
await stop(); console.log(bad ? `${bad} wrong` : 'All fine'); process.exit(bad ? 1 : 0);
