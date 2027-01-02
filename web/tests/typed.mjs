// Every field that looks for titles: one question once somebody pauses, at once with Enter, nothing for an empty field, and a question nobody waits for any more is taken back. Enter never takes the first of an
// answer to other words.   node tests/typed.mjs
import { app, at, soon, stop } from './_open.mjs';

let good = 0, bad = 0;
const is = (what, saw, want) => { if (JSON.stringify(saw) === JSON.stringify(want)) good++; else { bad++; console.log(`FAIL ${what}: ${JSON.stringify(saw)}, and not ${JSON.stringify(want)}`); } };
const standing = { kind: 'none', requestId: null, state: null, seasonsHere: 0, seasonsMissing: 0, percent: 0, stuck: null, holdUntil: null, paused: false };
const card = (q) => ({ id: `m-${q}`, kind: 'movie', name: `Film ${q}`, year: 2020, overview: '', rating: 7, genres: [], hasPoster: false, hasBackdrop: false, hasLettering: false, standing });
const found = (q) => ({ titles: [card(q)], people: [], page: 1, pages: 1, oldSince: null, with: [], exactly: null, instead: null, meant: null, called: null, near: [], season: null, total: 1, here: 0 });
const held = (q) => ({ titles: [{ title: card(q || 'all'), resolution: 1080, size: 1, addedAt: '2026-01-01T00:00:00Z', episodesMissing: 0, goneAt: null, seasons: [], lacks: null }], total: 1, size: 1, genres: [], newest: null, instead: null, lacking: 0 });
const site = { id: 'a', name: 'A', text: '', address: '', how: 'torznab', way: 'key', access: 'open', protocol: 'torrent', movies: true, series: true, language: null, notReady: null };
const indexer = { id: 'a', name: 'Northlight', site, address: 'http://a', on: true, trouble: null, milliseconds: 90, askedToday: 1, cap: null, siteCap: null, movies: true, series: true, when: 'normal', leastSeeds: 5, share: 'none', goal: { ratio: 1, hours: null }, skippedCategories: [], everyMinutes: 15, otherAddresses: [], addedAt: '2026-01-01T00:00:00Z' };
const file = { id: 'f1', sets: ['f1'], kind: 'movie', read: 'Clip', year: null, season: null, file: 'f1/Clip.mkv', files: 1, size: 4e9, resolution: 1080, guesses: [], lead: null, same: null, why: 'No title has this name.', minutes: null, runs: null, together: null, folder: '/media/Movies', near: [] };

/** A page whose questions about words wait until the test lets them go. */
async function open(path, answer, more = {}) {
  const asked = [], back = [], open = new Map(), put = [];
  const hold = (r) => { const q = new URL(r.request().url()).searchParams.get('q') ?? ''; if (!q) return r.fulfill({ json: answer('') }); asked.push(q); open.set(q, r); };
  const one = await app({ asks: { '/discover/search': hold, '/library': hold, '/discover/known': (r) => r.fulfill({ json: [] }), ...more(put) } });
  one.page.on('requestfailed', (r) => { const q = new URL(r.url()).searchParams.get('q'); if (q) back.push(q); });
  await one.page.goto(`${at}${path}`);
  return { ...one, asked, back, put, let: async (q) => { await soon(() => open.has(q), Boolean); await open.get(q).fulfill({ json: answer(q) }); } };
}

const BOXES = [
  ['the search', '/search', (p) => p.locator('input').first(), found, () => ({}), false],
  ['the library', '/library', (p) => p.getByLabel('Find in the library'), held, () => ({}), false],
  ['the right title for a file', '/checks', (p) => p.getByLabel('Search for the title'), found, (put) => ({
    '/checks': (r) => r.fulfill({ json: [] }), '/checks/count': (r) => r.fulfill({ json: { waiting: 1 } }), '/downloads': (r) => r.fulfill({ json: { now: [], filed: [], away: [] } }), '/clients': (r) => r.fulfill({ json: [] }),
    '/library/asks': (r) => r.fulfill({ json: { questions: 1, files: 1, items: [file] } }), '/library/asks/clear': (r) => r.fulfill({ json: [] }), '/library/asks/answers': (r) => { put.push(r.request().postDataJSON().answers[0].titleId); return r.fulfill({ json: { undo: null } }); },
  }), true],
  ['a search that only tries', '/indexers', (p) => p.getByLabel('Movie or series'), found, (put) => ({
    '/indexers': (r) => r.fulfill({ json: [indexer] }), '/search/try': (r) => { put.push(r.request().postDataJSON().titleId); return r.fulfill({ status: 500, json: { code: 'unknown', message: 'No.', field: null } }); },
  }), true],
];
for (const [what, path, box, answer, more, takes] of BOXES) {
  const t = await open(path, answer, more), { page, asked, back, put } = t;
  if (path === '/indexers') await page.getByRole('button', { name: 'Try a search' }).first().click();
  const shows = (say) => page.waitForFunction((t) => document.body.innerText.includes(t), say).catch(() => is(`${what}: shows`, 'nothing', say)), field = box(page); await field.waitFor(); await field.fill(''); await page.waitForTimeout(400); asked.length = back.length = 0;
  await field.pressSequentially('hos', { delay: 40 }); await soon(() => asked.length, (n) => n); await page.waitForTimeout(350);
  is(`${what}: one question for three letters`, asked, ['hos']);
  // Nobody has the answer yet, and the words are others by now
  await field.press('Backspace'); await field.press('Backspace'); await field.pressSequentially('ős'); await soon(() => asked.length, (n) => n > 1);
  is(`${what}: with its accents`, asked.slice(1), ['hős']); is(`${what}: the older question is taken back`, await soon(() => back, (b) => b.length), ['hos']);
  await t.let('hős'); await shows('Film hős');
  // Enter doesn't wait, and takes nothing of the answer before
  const from = asked.length; await field.press('x'); await field.press('Enter'); await page.waitForTimeout(120);
  is(`${what}: Enter asks at once`, asked.slice(from), ['hősx']); is(`${what}: and takes nothing that is for other words`, put, []);
  await t.let('hősx'); await shows('Film hősx'); await page.waitForTimeout(350); is(`${what}: and asks once`, asked.slice(from), ['hősx']);
  // The Enter that ends a word of an input method is none
  await field.fill('hősy'); await field.evaluate((e) => e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true }))); is(`${what}: no Enter while a letter is put together`, [asked.slice(from + 1), put], [[], []]);
  await soon(() => asked.length, (n) => n > from + 1); await field.fill(''); await page.waitForTimeout(400);
  is(`${what}: nothing is asked for an empty field`, asked.slice(from + 1), ['hősy']); is(`${what}: and what was on its way is taken back`, back.includes('hősy'), true);
  if (takes) { await field.fill('hősx'); await shows('Film hősx'); await page.waitForTimeout(350); await field.press('Enter'); is(`${what}: Enter takes the first of an answer that fits`, await soon(() => put, (p) => p.length), ['m-hősx']); }
  is(`${what}: no errors`, t.errors, []); await t.close();
}
await stop(); console.log(`${good} fine, ${bad} failed`); process.exit(bad ? 1 : 0);
