// The window of a download app, with answers of its own: movo found the folder by itself and the app doesn't see the test file in it. The reason has to be there, and another folder to choose.   node tests/folder.mjs
import { app, at, stop } from './_open.mjs';

let bad = 0;
const ok = (yes, what, saw = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes || saw === '' ? '' : `: ${JSON.stringify(saw)}`}`); };
const step = (text, good = true) => ({ text, say: null, ok: good }), sees = 'See if SABnzbd finds it in /media/downloads';
const trial = (steps, problem = null) => ({ trial: { steps, problem, fix: null }, version: '5.2.0', theirs: '/media/downloads', ours: problem ? null : '/media/downloads', linked: !problem, guesses: ['/media/downloads', '/data/downloads'] });
const tried = [];
const { page, errors, close } = await app({ asks: {
  '/clients': (r) => r.fulfill({ json: [] }), '/indexers': (r) => r.fulfill({ json: [] }),
  '/clients/sabnzbd/try': (r) => r.fulfill({ json: trial([step('Reach the address')]) }),
  '/clients/sabnzbd/folder': (r) => { const { ours } = r.request().postDataJSON(); tried.push(ours); return r.fulfill({ json: ours === '/data/downloads' ? trial([step('Put a small test file'), step(sees)]) : trial([step('Put a small test file'), step(sees, false)], { code: 'other-folder', message: "This is another folder. SABnzbd doesn't see the test file. Pick a different one.", field: 'ours' }) }); },
} });
await page.goto(`${at}/settings/downloads`);
await page.getByText('Connect a download app').first().click(); await page.getByRole('button', { name: /SABnzbd/ }).last().click();
await page.getByLabel('Address').fill('http://192.168.1.20:8085'); await page.getByLabel('API key').fill('invented'); await page.getByRole('button', { name: 'Test and continue' }).click();

const sheet = page.getByRole('dialog'), field = sheet.getByLabel('movo calls it', { exact: true });
await sheet.getByText(/doesn't see the test file/).waitFor({ timeout: 4000 }).catch(() => {});
ok(await sheet.getByText(/doesn't see the test file/).count(), 'the reason is there', (await sheet.innerText()).replace(/\s+/g, ' ').slice(-160));
ok(await field.count() === 1, 'and a folder to choose');
if (await field.count()) {
  await field.selectOption('/data/downloads'); ok(await field.count() === 1, 'the field stays while somebody chooses'); ok(!await sheet.getByText(/doesn't see the test file/).count(), 'the old reason goes');
  await sheet.getByRole('button', { name: 'Check this folder' }).click(); await sheet.getByText('Downloads will arrive').waitFor({ timeout: 4000 }).catch(() => {});
  ok(await sheet.getByText('Downloads will arrive').count(), 'the other folder works'); ok(JSON.stringify(tried) === '["/media/downloads","/data/downloads"]', 'movo tried both, once each', tried);
}
ok(!errors.length, 'no errors', errors);
await close(); await stop(); console.log(bad ? `${bad} wrong` : 'everything as it should be'); process.exit(bad ? 1 : 0);
