// The real pages in a real browser, from the first start to an update: in Docker, and the way Windows and Mac run movo.
//   node install/test/pages.mjs <scratch folder> [docker] [keeper]      Uses the ports 6707 and 7707. Needs MOVO_PLAYWRIGHT, the image movo-install-test:0.1.0 (docker.mjs with MOVO_KEEP=1, or another name in MOVO_IMAGE), dotnet and openssl.
// It builds the web app into server/Movo.Server/wwwroot, a second time with other names for its files, as each new version has. So run it from a copy of the source.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { alone, shut } from './alone.mjs';
import { browser } from '../desktop/test/browser.mjs';
import { image, onlyOne, own, shared } from './own.mjs';
await onlyOne();

const root = fileURLToPath(new URL('../..', import.meta.url)), at = own('pages'), art = shared('built'), parts = process.argv.slice(3), does = (p) => !parts.length || parts.includes(p), port = 6707, side = 7707, base = `http://127.0.0.1:${port}`, pics = `${shared('pictures')}/pages`;
let failed = 0, n = 0; const ok = (good, what) => { if (!good) failed++; console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}`); }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (cmd, args, o = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...o }), sh = (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { encoding: 'utf8', ...o }); return { code: r.status, out: `${r.stdout}${r.stderr}` }; };
mkdirSync(pics, { recursive: true }); setInterval(() => {}, 1000);

const www = `${root}server/Movo.Server/wwwroot`, vite = createRequire(`${root}web/package.json`)('vite');
/** The web app of one version. Every real version has other names for its files, because something in them changed. */
const web = (mark) => vite.build({ root: `${root}web`, configFile: `${root}web/vite.config.ts`, logLevel: 'error', build: { outDir: www, emptyOutDir: true, rollupOptions: { output: { entryFileNames: `assets/[name]-[hash]${mark}.js`, chunkFileNames: `assets/[name]-[hash]${mark}.js` } } } });

const b = await browser(), ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, permissions: ['clipboard-read', 'clipboard-write'] }), wrong = [];
const open = async () => { const p = await ctx.newPage(); p.setDefaultTimeout(20_000); p.on('pageerror', (e) => wrong.push(e.message.split('\n')[0])); return p; };
const press = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' }).or(p.getByRole('link', { name, exact: typeof name === 'string' })).first().click();
const see = (p, text, most = 20_000) => p.getByText(text).first().waitFor({ timeout: most }).then(() => true, async () => { await p.screenshot({ path: `${pics}/not-there-${++n}.png` }); return false; });
const pic = (p, name) => p.screenshot({ path: `${pics}/${String(++n).padStart(2, '0')}-${name}.png` });
const answers = async (v) => { for (let i = 0; i < 300; i++) { const r = await fetch(`${base}/live/ready`, { signal: AbortSignal.timeout(4000) }).then((x) => x.json(), () => null); if (r?.ok && (!v || r.version === v)) return; await wait(200); } throw new Error(`movo ${v ?? ''} never answered`); };
const kill = []; const start = (cmd, args, o) => { const c = spawn(cmd, args, { stdio: 'ignore', env: { ...process.env, ...alone }, ...o }); kill.push(c); return c; };

/** From the first page to the library, as somebody new does it. */
async function setUp(p, code, folder) {
  await p.goto(base); ok(await see(p, 'Set up movo'), 'the first page is the setup'); await pic(p, 'welcome'); await press(p, 'Get started');
  await p.getByLabel('Your name').waitFor(); const asks = await p.getByLabel('Code from movo\'s window').count(); ok(!!asks === !!code, code ? 'it asks for the code from movo\'s window' : 'on the same computer it asks for no code');
  if (code) { await p.getByLabel('Code from movo\'s window').fill('AAAA-2222'); }
  await p.getByLabel('Your name').fill('Nora'); await p.getByLabel('Password', { exact: true }).fill('a long made up phrase 7');
  if (code) { await press(p, 'Create account'); ok(await see(p, 'This isn\'t the code in movo\'s window'), 'a wrong code is refused'); const right = code(); ok(!!right, 'the log shows the right one'); await p.getByLabel('Code from movo\'s window').fill(right ?? ''); }
  await press(p, 'Create account'); ok(await see(p, 'Where should movo look things up?'), 'the account is made'); await pic(p, 'account');
  await p.getByRole('textbox').last().fill('a-made-up-key-0123456789'); await press(p, 'Check and continue'); ok(await see(p, 'Where are your movies and series?'), 'the key for the movie database works');
  if (code) { await press(p, /Add a folder/); await p.getByRole('dialog').waitFor(); await pick(p, folder); await press(p, 'Use this folder'); }
  // The picker doesn't show the scratch folder of a Mac
  else { ok(await p.evaluate(async (path) => (await fetch('/api/library/folders?read=false', { method: 'POST', headers: { 'X-Movo': '1', 'content-type': 'application/json' }, body: JSON.stringify({ path, kind: 'movie', tag: null }) })).ok, folder), 'a folder is added'); await p.reload(); }
  await press(p, 'Read my folders'); await see(p, /folders are empty|movie/); await pic(p, 'folders');
  for (let i = 0; i < 12 && !await p.getByRole('button', { name: 'Open movo' }).count(); i++) { const title = await p.locator('h1').first().innerText(); await p.getByRole('button', { name: 'Skip for now' }).or(p.getByRole('button', { name: 'Continue', exact: true })).first().click(); await p.waitForFunction((t) => document.querySelector('h1')?.innerText !== t, title).catch(() => {}); }
  await pic(p, 'ready'); await press(p, 'Open movo'); await p.waitForURL((u) => !u.pathname.startsWith('/setup')); ok(await p.getByRole('link', { name: 'Library' }).count() > 0, `the setup is through, movo is open at ${new URL(p.url()).pathname}`); await pic(p, 'open');
}
/** Goes down to a folder in the picker, one line after the other. */
async function pick(p, folder) { const box = p.getByRole('dialog').last(); for (const part of folder.split('/').filter(Boolean)) { const line = box.getByRole('button', { name: new RegExp(`^${part}\\b`) }).first(); await line.waitFor({ timeout: 6000 }).catch(() => {}); if (await line.count()) await line.click(); await p.waitForTimeout(250); } }

/** A page that was open before the new version came: its parts are gone from the server. */
async function old(p, link, title, version) {
  const loads = []; p.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) loads.push(r.url()); });
  await p.getByRole('link', { name: link }).first().click(); const there = await p.getByRole('heading', { name: title, level: 1 }).waitFor({ timeout: 15_000 }).then(() => true, () => false); await pic(p, 'open-before');
  ok(there && loads.length === 1, `a page that was open before ${version} goes on to ${link}, and loads itself again once (${loads.length})`); ok(!await p.getByText('This page broke').count(), 'and says nothing about a broken page');
}

try {
  if (does('docker') || does('keeper')) { run('dotnet', ['build', `${root}server/Movo.Fakes`, '-v', 'q', '--artifacts-path', art]); }
  const fakes = () => start('dotnet', [`${art}/bin/Movo.Fakes/debug/Movo.Fakes.dll`, '--port', String(side)]);
  if (does('docker')) {
    console.log('\nDocker'); if (sh('docker', ['ps', '-aq', '--filter', 'name=^movo$']).out.trim()) throw new Error('There is a container called movo on this computer already.');
    await web('-n'); mkdirSync(`${at}/next/movo/server/Movo.Server`, { recursive: true }); cpSync(www, `${at}/next/movo/server/Movo.Server/wwwroot`, { recursive: true });
    run('docker', ['build', '-q', '-f', `${root}install/docker/Dockerfile`, '--build-context', `web=${at}/next`, '--build-arg', 'VERSION=0.2.0', '-t', `${image}:next`, root]);
    mkdirSync(`${at}/movo`); mkdirSync(`${at}/media/movies`, { recursive: true }); const fake = fakes(), compose = (...a) => sh('docker', ['compose', '-p', 'movo-install-pages', ...a], { cwd: at });
    const yaml = (tag) => writeFileSync(`${at}/compose.yaml`, shut(readFileSync(`${root}install/docker/compose.yaml`, 'utf8'), { Outside__Tmdb: `http://host.docker.internal:${side}/tmdb/`, Outside__TmdbImages: `http://host.docker.internal:${side}/tmdb/`, Outside__Releases: `http://127.0.0.1:${side}/latest`, Updates__Key: '/config/movo.pub' }).replace('ghcr.io/unhingged/movo:latest', `${image}:${tag}`).replace('"6686:6686"', `"127.0.0.1:${port}:6686"`).replace('/mnt/storage', `${at}/media`).replace('    restart:', '    pull_policy: never\n    restart:')), up = (tag) => { yaml(tag); const r = compose('up', '-d', '--pull', 'never'); if (r.code !== 0) throw new Error(r.out); };
    // What the first release will look like. Nothing is published, so "latest" is a name on this computer, and the pull has nothing to fetch
    run(`${root}install/release/new-key.sh`, [`${at}/movo.key`], { env: { ...process.env, MOVO_PUB: `${at}/movo/movo.pub` } }); writeFileSync(`${at}/release.json`, JSON.stringify({ version: '0.2.0', news: ['Starts faster with a large library'], files: {} })); run('openssl', ['dgst', '-sha256', '-sign', `${at}/movo.key`, '-out', `${at}/release.json.sig`, `${at}/release.json`]);
    const shop = createServer((q, r) => (q.url === '/latest' ? r.end(JSON.stringify({ tag_name: 'v0.2.0', assets: ['release.json', 'release.json.sig'].map((f) => ({ name: f, browser_download_url: `http://127.0.0.1:${side}/${f}` })) })) : ['/release.json', '/release.json.sig'].includes(q.url) ? r.end(readFileSync(at + q.url)) : r.writeHead(404).end())), latest = (from) => run('docker', ['tag', `${image}:${from}`, `${image}:latest`]);
    try {
      latest('0.1.0'); up('latest'); await answers('0.1.0'); const p = await open(); await setUp(p, () => sh('docker', ['logs', 'movo']).out.match(/type this code there: (\S+)/)?.[1], '/media/movies');
      await press(p, /^Server/); await see(p, 'Restart movo'); await pic(p, 'server'); await press(p, 'Restart'); await p.getByRole('alertdialog').or(p.getByRole('dialog')).getByRole('button', { name: 'Restart' }).click(); ok(await see(p, 'movo is restarting'), 'Restart says that movo is away'); ok(await see(p, 'movo is back', 40_000), 'and the page comes back by itself');
      const q = await open(); await q.goto(`${base}/server`); await see(q, 'Restart movo');
      // movo only takes a release without https from its own computer, and in there that is the container. So a small door in it leads to the shelf out here
      fake.kill(); await wait(500); await new Promise((r) => shop.listen(side, '127.0.0.1', r)); run('docker', ['exec', '-d', 'movo', 'nc', '-lk', '-p', String(side), '-e', 'nc', 'host.docker.internal', String(side)]);
      await p.goto(`${base}/server`); await press(p, 'Check again'); ok(await see(p, 'movo 0.2.0 is ready') && await see(p, 'Starts faster with a large library'), 'the Server page offers 0.2.0 and says what is new'); await pic(p, 'offers'); await press(p, 'Copy the command'); const line = await p.evaluate(() => navigator.clipboard.readText()); ok(line === 'docker compose pull && docker compose up -d', `the button copies: ${line}`);
      latest('next'); const typed = sh('sh', ['-c', line], { cwd: at, env: { ...process.env, COMPOSE_PROJECT_NAME: 'movo-install-pages' } }); ok(typed.code === 0, `typed in the folder with the compose file, it works${typed.code ? `: ${typed.out}` : ''}`); await answers('0.2.0'); await old(q, 'Library', /Library/, '0.2.0');
      await p.goto(`${base}/server`); ok(await see(p, /movo 0\.2\.0/), 'the Server page says 0.2.0'); await pic(p, 'server-0.2.0');
      up('0.1.0'); await answers('0.1.0'); await p.goto(`${base}/server`); ok(await see(p, /Now running 0\.1\.0/) && await see(p, 'movo 0.2.0 is ready'), 'one line changed back: the Server page runs 0.1.0 and offers 0.2.0 again'); await p.close(); await q.close();
    } finally { compose('down', '-v'); sh('docker', ['rmi', `${image}:next`, `${image}:latest`]); fake.kill(); shop.close(); shop.closeAllConnections(); await wait(500); }
  }

  if (does('keeper')) {
    console.log('\nThe way Windows and Mac run it'); const system = `osx-${process.arch}`, home = `${at}/home`, data = `${at}/data`; await ctx.clearCookies();
    writeFileSync(`${at}/news.txt`, 'Shows why a release was refused, not only that it was\nStarts faster with a large library\n'); run(`${root}install/release/new-key.sh`, [`${at}/movo.key`], { env: { ...process.env, MOVO_PUB: `${at}/movo.pub` } });
    const make = async (v, mark) => { await web(mark); run(`${root}install/release/make.sh`, [v, `${at}/rel/${v}`, `${at}/news.txt`, system], { env: { ...process.env, MOVO_KEY: `${at}/movo.key`, MOVO_PUB: `${at}/movo.pub`, MOVO_NO_WEB: '1', MOVO_BUILD: `--artifacts-path ${art}` } }); };
    await make('0.1.0', ''); await make('0.2.0', '-n');
    const bad = `${at}/rel/0.3.0`; mkdirSync(`${bad}/${system}`, { recursive: true }); writeFileSync(`${bad}/${system}/Movo.Server`, '#!/bin/sh\nexit 1\n'); chmodSync(`${bad}/${system}/Movo.Server`, 0o755); run('zip', ['-qry', `../movo-0.3.0-${system}.zip`, '.'], { cwd: `${bad}/${system}` });
    const zip = `${bad}/movo-0.3.0-${system}.zip`; writeFileSync(`${bad}/release.json`, JSON.stringify({ version: '0.3.0', news: ['Something new'], files: { [system]: { name: `movo-0.3.0-${system}.zip`, size: statSync(zip).size, sha256: run('openssl', ['dgst', '-sha256', '-r', zip]).split(' ')[0] } } })); run('openssl', ['dgst', '-sha256', '-sign', `${at}/movo.key`, '-out', `${bad}/release.json.sig`, `${bad}/release.json`]);
    // One port for both: the made-up movie database during the setup, and then the made-up place for releases
    let newest = '0.1.0'; const fake = fakes(), shop = createServer((q, r) => (q.url === '/latest' ? r.end(JSON.stringify({ tag_name: `v${newest}`, assets: readdirSync(`${at}/rel/${newest}`).filter((f) => f !== system).map((f) => ({ name: f, browser_download_url: `http://127.0.0.1:${side}/files/${f}` })) })) : q.url.startsWith('/files/') ? r.end(readFileSync(`${at}/rel/${newest}/${q.url.slice(7)}`)) : r.writeHead(404).end()));
    mkdirSync(home); mkdirSync(`${at}/films`); cpSync(`${at}/rel/0.1.0/${system}`, `${home}/server`, { recursive: true }); writeFileSync(`${home}/movo.json`, JSON.stringify({ data, port, listen: 'here', patience: 30, args: [`--Outside:Releases=http://127.0.0.1:${side}/latest`, `--Updates:Key=${at}/movo.pub`, `--Outside:Tmdb=http://127.0.0.1:${side}/tmdb/`, `--Outside:TmdbImages=http://127.0.0.1:${side}/tmdb/`] }));
    const keeper = start(`${home}/server/Movo.Server`, ['keep', '--home', home]);
    try {
      await answers('0.1.0'); const p = await open(); await setUp(p, null, `${at}/films`); fake.kill(); await wait(500); shop.listen(side, '127.0.0.1'); await press(p, /^Server/); await see(p, 'Restart movo');
      newest = '0.2.0'; await press(p, 'Check again'); ok(await see(p, 'movo 0.2.0 is ready'), 'the Server page offers 0.2.0'); ok(await see(p, 'Starts faster with a large library'), 'and says what is new'); await pic(p, 'offers');
      const q = await open(); await q.goto(`${base}/server`); await see(q, 'movo 0.2.0 is ready');
      await press(p, 'Update to 0.2.0'); ok(await see(p, 'Updating to 0.2.0'), 'the update runs'); await pic(p, 'updating'); ok(await see(p, 'movo is now 0.2.0', 60_000), 'and the open page says when it is through'); await pic(p, 'updated'); await old(p, 'Library', /Library/, '0.2.0'); await old(q, 'Library', /Library/, '0.2.0');
      newest = '0.3.0'; await p.goto(`${base}/server`); await press(p, 'Check again'); await press(p, 'Update to 0.3.0'); await see(p, 'Updating to 0.3.0'); ok(await see(p, '0.3.0 didn\'t start, so movo went back to 0.2.0', 60_000), 'one that doesn\'t start: the page says that movo went back'); ok(await see(p, 'It stopped right after it started.'), 'and why'); await pic(p, 'went-back');
    } finally { keeper.kill('SIGTERM'); await new Promise((r) => (keeper.exitCode === null ? keeper.once('exit', r) : r())); shop.close(); shop.closeAllConnections(); }
  }
} catch (e) { failed++; console.log(`FAIL  ${e.message.split('\n').slice(0, 6).join('\n      ')}`); for (const p of ctx.pages()) await pic(p, 'at-the-end').catch(() => {}); } finally { for (const c of kill) if (c.exitCode === null) c.kill(); await b.close(); }
ok(!wrong.length, `no error on any page${wrong.length ? `: ${[...new Set(wrong)].join(' | ')}` : ''}`); console.log(failed ? `\n${failed} failed` : '\nAll fine'); process.exit(failed ? 1 : 0);
