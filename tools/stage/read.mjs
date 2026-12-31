// Reads what the prototype's worlds and use cases hold, for the stage: node read.mjs <folder>. The folder is outside the repo.
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url)), to = process.argv[2];
const from = process.env.MOVO_PLAYWRIGHT || `${root}web/node_modules/playwright-core`;
if (!existsSync(`${from}/package.json`)) { console.error(`The prototype is read in a browser, and for that this needs Playwright. There is none in ${from}. Set MOVO_PLAYWRIGHT to a folder of playwright-core.`); process.exit(1); }
const pw = createRequire(`${from}/package.json`)(from);
const store = `${homedir()}/Library/Caches/ms-playwright`, shells = existsSync(store) ? readdirSync(store).filter((d) => d.startsWith('chromium_headless_shell-')).sort() : [];
const shell = shells.length ? readdirSync(`${store}/${shells.at(-1)}`).map((d) => `${store}/${shells.at(-1)}/${d}/chrome-headless-shell`).find(existsSync) : undefined;

const browser = await pw.chromium.launch({ executablePath: shell }), page = await browser.newPage();
await page.goto(`file://${root}prototype/try.html?still`);
await page.waitForFunction(() => window.Movo?.cases?.length > 90);
const all = await page.evaluate(() => {
  const plain = (x) => JSON.parse(JSON.stringify(x)), out = { titles: plain(Movo.titles), soon: plain(Movo.soon || []), services: plain(window.MovoServices || []), episodes: plain(window.MovoEpisodes), worlds: {}, cases: {}, sites: window.MovoMoreSites || '', facts: plain(window.MovoFacts) };
  for (const [id, make] of Object.entries(Movo.worlds)) { const W = make(); Movo.subsFill(W); out.worlds[id] = plain(W); }
  for (const c of Movo.cases) {
    const world = c.world || 'home', W = Movo.worlds[world](); if (c.before) c.before(W); Movo.subsFill(W);
    const web = c.screens.find((s) => s.kind === 'web');
    // as: who is signed in. A use case of the phone has no web screen, and the stage signs in whoever holds the phone
    out.cases[c.id] = { world, title: c.title, as: (web || c.screens[0])?.as || null, web: web ? plain({ as: web.as || null, at: web.at, p: web.p || {}, v: web.v || {} }) : null, data: plain(W) };
  }
  return out;
});

mkdirSync(`${to}/pictures`, { recursive: true });
// The long tail of the made-up list of sites, one per line, for the made-up outside
writeFileSync(`${to}/more-sites.txt`, all.sites);
delete all.sites;
writeFileSync(`${to}/worlds.json`, JSON.stringify(all));
// movo takes pictures as JPEG, and the prototype's episode pictures are WebP
const demo = `${root}prototype/demo`, have = new Set(readdirSync(`${to}/pictures`));
for (const f of readdirSync(`${demo}/posters`).filter((f) => f.endsWith('.jpg') && !have.has(f))) copyFileSync(`${demo}/posters/${f}`, `${to}/pictures/${f}`);
for (const f of readdirSync(`${demo}/stills`).filter((f) => /\.(jpg|png)$/.test(f))) copyFileSync(`${demo}/stills/${f}`, `${to}/pictures/${f}`);
const stills = readdirSync(`${demo}/stills`).filter((f) => f.endsWith('.webp') && !have.has(f.replace('.webp', '.jpg')));
if (stills.length && process.platform === 'darwin') execFileSync('sips', ['-s', 'format', 'jpeg', ...stills.map((f) => `${demo}/stills/${f}`), '--out', `${to}/pictures`], { stdio: 'ignore' });
// Only a Mac has sips. Anywhere else the browser that is open anyway does it
else if (stills.length) {
  await page.goto('about:blank');
  const made = await page.evaluate((all) => Promise.all(all.map(async (d) => { const i = new Image(); i.src = `data:image/webp;base64,${d}`; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }); c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; })), stills.map((f) => readFileSync(`${demo}/stills/${f}`, 'base64')));
  stills.forEach((f, i) => writeFileSync(`${to}/pictures/${f.replace('.webp', '.jpg')}`, Buffer.from(made[i], 'base64')));
}
await browser.close();
console.log(`${Object.keys(all.worlds).length} worlds, ${Object.values(all.cases).filter((c) => c.web).length} use cases with a web screen, ${readdirSync(`${to}/pictures`).length} pictures`);
