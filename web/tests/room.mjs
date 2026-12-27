// "Make room" with answers of its own: movo looks at the requests that wait a moment after the room is there, and the page still says how many carried on.   node tests/room.mjs
import { app, at, stop } from './_open.mjs';

let bad = 0;
const ok = (yes, what, saw = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes || saw === '' ? '' : `: ${JSON.stringify(saw)}`}`); };
const line = (id, name) => ({ id, titleId: id, kind: 'movie', titleName: name, year: 2023, by: [{ id: 'nora', name: 'Nóra' }], askedAt: '2026-12-27T10:00:00Z', state: 'nothing', percent: 0, minutesLeft: null, stuck: { code: 'space', text: 'No room for it', unfinished: false, missing: false }, holdUntil: null, paused: false, seasons: [] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// late: how long after the answer movo has looked at each of them. Before 0 it has looked while the page still waits for the answer. Null: it still has no room
for (const [what, late, says, most] of [['late', [1200], '58 GB freed. 1 download carried on.', 2500], ['quick', [-300], '58 GB freed. 1 download carried on.', 1000], ['for one of two', [400, null], '58 GB freed. 1 download carried on.', 4500], ['for none', [null], '58 GB freed', 4500], ['with nobody waiting', [], '58 GB freed', 1000]]) {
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
  const { page, errors, close } = await app({ asks }); await page.goto(`${at}/`);
  await page.getByRole('button', { name: 'Make room' }).click(); await page.getByRole('checkbox', { name: /Dune/ }).click();
  await page.getByRole('button', { name: 'Delete 1 title' }).click(); await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
  // Something else loads the list anew while the page waits, as a live event does
  await wait(550); const before = asked; await page.evaluate(() => import('/src/api/client.ts').then((m) => { m.queries.invalidateQueries({ queryKey: ['requests'] }); })); await wait(100); if (what === 'quick') ok(asked > before, 'the list was loaded again before the answer came', asked);
  const said = page.getByText(/GB freed/); await said.waitFor({ timeout: 6000 }).catch(() => {});
  const took = Date.now() - answered, saw = await said.count() ? (await said.first().innerText()).trim() : 'nothing';
  ok(saw === says, `looked ${what}: "${says}"`, saw); ok(took < most, 'and nobody waits longer than needed', took); ok(!await page.getByRole('dialog').count(), 'the sheet is closed'); ok(!errors.length, 'no errors', errors);
  await close();
}
await stop(); console.log(bad ? `${bad} wrong` : 'everything as it should be'); process.exit(bad ? 1 : 0);
