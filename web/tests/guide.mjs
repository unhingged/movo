// The setup guide with and without the step for the movie database's key.   node tests/guide.mjs
// A movo that was started with a key has nothing to ask. Any other has to, because it finds no title without one.
import { app, at, soon, stop } from './_open.mjs';

let good = 0, bad = 0;
const is = (what, value, wanted) => { if (JSON.stringify(value) === JSON.stringify(wanted)) good++; else { bad++; console.log(`FAIL ${what}: ${JSON.stringify(value)} instead of ${JSON.stringify(wanted)}`); } };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function guide(what, { key, place = null, role = 'owner', slow = 0, late = 0 }, look) {
  const saved = [], heard = [], { page, errors, close } = await app({ role, done: false, asks: {
    '/setup': (r) => r.fulfill({ json: { hasOwner: !!role, needsCode: false, at: place, far: place, skipped: [] } }),
    '/setup/place': async (r) => { const { at: to, skipped } = r.request().postDataJSON(), wait1 = saved.push(to) === 1 ? late : 0; await wait(wait1); heard.push([to, skipped]); return r.fulfill({ json: '' }); },
    '/catalogue': async (r) => { await wait(slow); return r.fulfill({ json: { state: key ? 'fine' : 'missing', key: null, fixed: key, region: 'HU', says: null } }); },
    '/folders': (r) => r.fulfill({ json: [] }), '/subtitles/settings': (r) => r.fulfill({ json: { service: 'off', user: null, used: 0, most: 0, goesOnAt: null, since: null, home: ['en'], skip: true, foreign: true, sounds: false, old: false, all: [{ code: 'en', name: 'English' }], readers: [], waiting: 0, oldCount: 0, sweep: null, locked: [], last: null, credit: { text: '', name: '', url: '' }, key: null, keyFixed: false, keyRefused: false } }),
    '/catalogue/scores': (r) => r.fulfill({ json: { imdb: { on: true, state: 'fine' }, omdb: { on: true, state: 'missing' } } }),
  } });
  try {
    await page.goto(`${at}/setup`); await page.waitForSelector('.su-rail');
    await look({ page, saved, heard, steps: () => page.locator('.su-rail li').allInnerTexts(), of: () => page.innerText('.su-of') });
    is(`${what}: errors on the page`, errors, []);
  } catch (e) { bad++; console.log(`FAIL ${what}: ${e.message.split('\n')[0]}`); } finally { await close(); }
}
const given = ['Welcome', 'Your account', 'Folders', 'Your library', 'Quality', 'Indexers', 'Download app', 'Jellyfin', 'Subtitles', 'Scores', 'Messages', 'Household', 'Ready'], asked = given.toSpliced(2, 0, 'Movie database');

try {
  await guide('with a key', { key: true }, async ({ page, steps, of }) => {
    await page.waitForSelector('.su-of'); is('with a key: steps', await steps(), given); is('with a key: first after the account', await of(), 'Step 2 of 12'); is('with a key: where', await page.innerText('.su-rail .now'), 'Folders');
  });
  await guide('without a key', { key: false }, async ({ page, steps, of }) => {
    await page.waitForSelector('.su-of'); is('without a key: steps', await steps(), asked); is('without a key: first after the account', await of(), 'Step 2 of 13'); is('without a key: where', await page.innerText('.su-rail .now'), 'Movie database');
  });
  // Nobody may land on another step while movo doesn't know yet which steps there are
  for (const key of [true, false]) await guide(`a slow answer, ${key ? 'with' : 'without'} a key`, { key, place: 'indexers', slow: 700 }, async ({ page, saved, of }) => {
    is('while it waits: no step', await page.locator('.su-of').count(), 0); await page.waitForSelector('.su-of');
    is('afterwards: the step from before', await page.innerText('.su-rail .now'), 'Indexers'); is('afterwards: its number', await of(), key ? 'Step 5 of 12' : 'Step 6 of 13'); is('nothing was saved on the way', saved, []);
  });
  await guide('nobody is signed in', { key: false, role: null }, async ({ page, steps }) => { await page.getByRole('button', { name: 'Get started' }).click(); await page.waitForSelector('.su-of'); is('before there is an account: no step twice', new Set(await steps()).size, (await steps()).length); });
  // Two steps skipped quickly, and the first answer takes its time: movo hears of them one after the other, the last one last
  await guide('two quick presses', { key: true, place: 'player', slow: 0, late: 600 }, async ({ page, saved, heard }) => {
    for (const next of ['Subtitles', 'Scores']) { await page.getByRole('button', { name: 'Skip for now' }).click(); await page.waitForFunction((n) => document.querySelector('.su-rail .now')?.textContent === n, next); }
    await page.waitForTimeout(1500); await soon(() => heard.length, (n) => n > 1); is('two quick presses: what movo noted', heard, [['subtitles', ['player']], ['scores', ['player', 'subtitles']]]); is('two quick presses: asked', saved, ['subtitles', 'scores']);
  });
} finally { await stop(); }
console.log(`${good} fine, ${bad} not`); process.exit(bad ? 1 : 0);
