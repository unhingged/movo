// Draws a picture for every one that the prototype wants and that isn't on this computer. The real posters and stills belong to their films, so they aren't in the repo.
//   node tools/stage/pictures.mjs      Afterwards the prototype, the stage and the tests in tests/cases and web/tests work as they do with the real ones.
// Each has the right name and shape, a colour of its own and the name of its film. A picture that is there already is never replaced. git ignores both folders.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url)), demo = `${root}prototype/demo`;
const from = process.env.MOVO_PLAYWRIGHT || `${root}web/node_modules/playwright-core`;
if (!existsSync(`${from}/package.json`)) { console.error(`The pictures are drawn in a browser, and for that this needs Playwright. There is none in ${from}. Set MOVO_PLAYWRIGHT to a folder of playwright-core.`); process.exit(1); }
const store = `${homedir()}/Library/Caches/ms-playwright`, shells = existsSync(store) ? readdirSync(store).filter((d) => d.startsWith('chromium_headless_shell-')).sort() : [];
const shell = shells.length ? readdirSync(`${store}/${shells.at(-1)}`).map((d) => `${store}/${shells.at(-1)}/${d}/chrome-headless-shell`).find(existsSync) : undefined;

// Which titles have a wide picture is only written in the prototype's own code
const code = readFileSync(`${demo}/title.js`, 'utf8'), list = (name) => { const found = code.match(new RegExp(`\\b${name} = \\[([^\\]]*)\\]`)); if (!found) throw new Error(`prototype/demo/title.js has no list called ${name} any more, and this reads it there.`); return [...found[1].matchAll(/'([^']+)'/g)].map((m) => m[1]); };
const browser = await createRequire(`${from}/package.json`)(from).chromium.launch({ executablePath: shell }), page = await browser.newPage();
await page.goto(`file://${root}prototype/try.html?still`); await page.waitForFunction(() => window.Movo?.titles?.length && window.MovoEpisodes);
const { titles, episodes } = await page.evaluate(() => ({ titles: [...Movo.titles, ...(Movo.soon ?? [])].map((t) => [t.id, t.t]), episodes: Object.entries(MovoEpisodes).flatMap(([id, s]) => s.seasons.flatMap((all, i) => all.flatMap((e, n) => (e[3] ? [[id, i + 1, n + 1]] : [])))) }));
const name = Object.fromEntries(titles), want = [
  ...titles.map(([id, says]) => ({ file: `posters/${id}.jpg`, w: 342, h: 513, says, id })),
  ...episodes.map(([id, s, n]) => ({ file: `stills/${id}-${s}-${n}.webp`, w: 250, h: 140, says: `${s}. ${n}.`, id: `${id}-${s}-${n}` })),
  ...list('WIDE').flatMap((id) => [{ file: `stills/${id}-wide.jpg`, w: 1280, h: 720, says: '', id }, { file: `stills/${id}-logo.png`, w: 800, h: 200, says: name[id] ?? id, id, clear: true }, { file: `stills/${id}-white.png`, w: 800, h: 200, says: name[id] ?? id, id, clear: true }]),
  ...list('PLAIN').map((id) => ({ file: `stills/${id}.wide.webp`, w: 1280, h: 720, says: '', id })),
].filter((p) => !existsSync(`${demo}/${p.file}`));
for (const folder of ['posters', 'stills']) mkdirSync(`${demo}/${folder}`, { recursive: true });

await page.goto('about:blank');
const drawn = await page.evaluate((all) => all.map(({ file, w, h, says, id, clear }) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'), hue = [...id].reduce((n, l) => (n * 31 + l.charCodeAt(0)) % 360, 7);
  if (!clear) { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, `hsl(${hue} 45% 42%)`); g.addColorStop(1, `hsl(${(hue + 50) % 360} 50% 14%)`); x.fillStyle = g; x.fillRect(0, 0, w, h); }
  const size = Math.round(clear ? h * 0.5 : w / 9); x.font = `600 ${size}px sans-serif`; x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(says, w / 2, h / 2, w * 0.9);
  return c.toDataURL({ jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[file.split('.').at(-1)], 0.7).split(',')[1];
}), want);
await browser.close(); want.forEach((p, i) => writeFileSync(`${demo}/${p.file}`, Buffer.from(drawn[i], 'base64')));
console.log(want.length ? `${want.length} pictures drawn, in prototype/demo/posters and prototype/demo/stills` : 'Every picture is there already');
