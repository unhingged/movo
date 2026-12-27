// The real program from end to end on a Mac, without installing anything: its window, the part with the rights, a real movo and the menu.
//   cargo build; node install/desktop/test/real.mjs <program> <folder with a published server> <empty folder>
// Everything lands in that folder, and nothing listens for other computers, so the Mac's firewall has nothing to ask. Port 7717 belongs to another program first, and movo gets 6717. Windows' files and commands are checked too, but nothing here is Windows.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import { alone } from '../../test/alone.mjs';

const [program, server, root] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms)); let wrong = 0;
const is = (ok, what) => { console.log(`  ${ok ? 'ok   ' : 'WRONG'} ${what}`); if (!ok) wrong++; };
const until = async (what, f, most = 90) => { for (const end = Date.now() + most * 1000; Date.now() < end;) { try { const v = await f(); if (v) return v; } catch { /* not yet */ } await wait(150); } throw new Error(`never: ${what}`); };
const ready = async (port) => (await (await fetch(`http://127.0.0.1:${port}/live/ready`)).json()).ok;

for (const os of ['windows', 'mac']) {
  console.log(os); const w = os === 'windows', at = `${root}/${os}`, mark = `${at}/.movo-test`;
  // Only what this test made itself goes away
  if (existsSync(at) && !existsSync(mark)) { console.error(`${at} is there already, and this test didn't make it. Nothing was deleted.`); process.exit(2); }
  rmSync(at, { recursive: true, force: true }); mkdirSync(`${at}/box`, { recursive: true }); writeFileSync(mark, '');
  const home = w ? `${at}/C/Program Files/movo` : `${at}/Library/movo`, app = `${at}/Applications/movo.app`, data = w ? `${at}/C/ProgramData/movo` : `${at}/Library/Application Support/movo`;
  // Without a key movo asks nobody for a newer version, so this test brings one of its own
  writeFileSync(`${at}/movo.pub`, generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ type: 'spki', format: 'pem' }));
  let payload;
  if (w) { cpSync(server, `${at}/box/server`, { recursive: true }); copyFileSync(program, `${at}/box/movo.exe`); execFileSync('zip', ['-qr', '../box.zip', '.'], { cwd: `${at}/box` }); execFileSync(program, ['--add-payload', program, `${at}/box.zip`, `${at}/movo-setup.exe`]); payload = `${at}/movo-setup.exe`; }
  else { payload = `${at}/box/movo.app`; mkdirSync(`${payload}/Contents/MacOS`, { recursive: true }); copyFileSync(program, `${payload}/Contents/MacOS/movo`); cpSync(server, `${payload}/Contents/Resources/server`, { recursive: true }); }

  let window;
  const open = (...more) => { window = spawn(program, ['--pretend', at, '--os', os, '--port', '7717', ...more], { stdio: 'inherit', env: { ...process.env, ...alone, Outside__Releases: 'http://127.0.0.1:7717/releases', Updates__Key: `${at}/movo.pub` } }); window.done = new Promise((r) => window.on('exit', r)); };
  // Runs in the real window, and comes back with the text, the enabled buttons, and where the window is
  const run = (script) => { writeFileSync(`${at}/drive.part`, script); renameSync(`${at}/drive.part`, `${at}/drive.js`); };
  const page = async (press = '') => { rmSync(`${at}/told.json`, { force: true }); run(`(async () => { ${press}; await new Promise((r) => setTimeout(r, 120)); const b = document.querySelector('.alert') ?? document.querySelector('.su-win, .su-menu'); call('told', { what: JSON.stringify({ text: b ? b.innerText : '', fits: document.documentElement.scrollHeight <= innerHeight && [...document.querySelectorAll('button')].every((e) => e.getBoundingClientRect().bottom <= innerHeight) }) }); })()`); const t = await until('the window answers', () => existsSync(`${at}/told.json`) && JSON.parse(readFileSync(`${at}/told.json`, 'utf8')), 15); const { text, fits } = JSON.parse(t.page); return { ...t.window, fits, text: text.replace(/\s*\n+\s*/g, ' / ') }; };
  const press = (t) => `[...document.querySelectorAll('button')].find((b) => b.textContent.includes(${JSON.stringify(t)})).click()`, tap = (t) => page(press(t));
  const last = async (t) => { run(press(t)); if (await Promise.race([window.done.then(() => false), wait(8000).then(() => true)])) is(false, `the window goes after ${t}`); };
  const shows = (t, most) => until(t, async () => { const p = await page(); if (p.text.includes(t)) { await wait(150); if (!(await page()).fits) is(false, `"${t}" is cut off`); return p; } }, most);
  const typed = `const i = document.getElementById('port'); i.value = '6717'; i.dispatchEvent(new Event('input', { bubbles: true }))`;
  const commands = () => readFileSync(`${at}/commands.txt`, 'utf8');

  // The other program on movo's port. It also stands in for the page with the releases, so nothing outside this computer is asked
  let asked = 0; const other = createServer((q, a) => { if (q.url === '/releases') asked++; a.statusCode = 404; a.end(); }).listen(7717, '127.0.0.1');
  try {
    open('--payload', payload);
    let p = await shows('Install movo', 20); is(p.visible && p.size.height > 300, `the setup window is there: ${JSON.stringify(p.size)}`);
    writeFileSync(`${at}/refuse`, ''); await tap('Install'); p = await shows('Nothing was installed'); is(!existsSync(home), 'a no installs nothing'); rmSync(`${at}/refuse`);
    await tap('Install'); p = await shows('Port 7717 is taken'); is(/another program on this computer, node,/i.test(p.text), 'the port is taken, and it says by whom'); is(existsSync(`${home}/movo.json`), 'the files are there already');
    await page(typed); await tap('Use this port');
    p = await shows('movo is running'); is(await ready(6717), 'a real movo answers on the chosen port'); is(p.text.includes('http://localhost:6717'), 'the window says its address');
    is(JSON.stringify(JSON.parse(readFileSync(`${home}/movo.json`))) === JSON.stringify({ app: w ? `${home}/movo.exe` : app, data, listen: 'local', port: 6717 }), 'movo.json holds what the keeper needs');
    const key = `${home}/run/tray.json`; is(existsSync(key), 'the server left the key for the menu');
    const said = commands(), has = (t) => is(said.includes(t), `it would run: ${t}`);
    if (w) { ['sc.exe create movo', 'obj= NT SERVICE\\movo', 'New-NetFirewallRule -DisplayName movo -LocalPort 6717 -Protocol TCP -Profile Private -Action Allow', '*S-1-5-21-1-2-3-1001:(OI)(CI)R', 'sc.exe start movo', '--hidden', '--uninstall'].forEach(has); is(!/INTERACTIVE|S-1-5-4\b/.test(said), 'not everybody who signs in gets the key'); is(existsSync(`${home}/bin/movo.cmd`) && existsSync(`${home}/movo.exe`), 'the program and its command are there'); }
    else {
      ['dscl . -create /Users/_movo', 'launchctl bootstrap system'].forEach(has);
      const rights = execFileSync('ls', ['-led', `${home}/run`]).toString() + execFileSync('ls', ['-le', key]).toString(); const me = execFileSync('id', ['-un']).toString().trim();
      is(/^drwx------/.test(rights), 'the folder with the key is closed'); is((rights.match(new RegExp(`user:${me}.*allow`, 'g')) ?? []).length === 2 && (rights.match(/group:admin.*allow/g) ?? []).length === 2, 'its two readers pass on to the key');
      for (const f of ['Library/LaunchDaemons/com.unhingged.movo.plist', 'Library/LaunchAgents/com.unhingged.movo.menu.plist']) is(/OK/.test(execFileSync('plutil', ['-lint', `${at}/${f}`]).toString()), `${f} is a right plist`);
      execFileSync('sh', ['-n', `${at}/usr/local/bin/movo`]);
    }
    await last('Open movo'); is(commands().includes('open http://localhost:6717'), 'Open movo opens the browser, and the window goes');

    open('--menu'); p = await shows('movo is running', 30); await wait(400); p = await page();
    const icon = p.icon.position.Physical, middle = icon.x + p.icon.size.Physical.width / 2; is(p.visible && p.at.x <= middle && middle <= p.at.x + p.size.width && p.at.y < 200, `the icon is in the bar and the menu under it: ${JSON.stringify([icon, p.at, p.size])}`); is(/Setup isn't finished yet \/ Open movo \/ Pause downloads \/ Start with the computer \/ Check for updates \/ Quit this menu/.test(p.text), 'every line of the menu');
    if (process.env.PAUSE) { console.log('        the menu stays for a look'); await wait(+process.env.PAUSE); }
    p = await tap('Pause downloads'); await wait(600); p = await page(); is(p.text.startsWith('Running, downloads paused'), `Pause downloads: ${p.text.slice(0, 70)}`); await tap('Resume downloads'); await shows('movo is running / ', 10);
    await tap('Check for updates'); p = await until('an answer about updates', async () => { const q = await page(); return !/ Check for updates \/ Quit/.test(q.text) && q; }, 40); is(/is the newest version|is ready|Check for updates again/.test(p.text), `Check for updates: ${p.text.replace(/.*computer \/ (.*) \/ Quit.*/, '$1')}`); is(asked > 0, 'it asked the address in the settings, and that is on this computer');
    await tap('Start with the computer'); await until('off', () => existsSync(`${at}/boot-off`), 10); is(commands().includes(w ? 'sc.exe config movo start= demand' : 'launchctl disable system/com.unhingged.movo'), 'Start with the computer turns off');
    p = await tap('Quit this menu'); is(p.text.startsWith('Quit the movo menu?'), 'it asks first'); await last('Quit'); is(await ready(6717), 'the menu is gone and movo runs on');

    process.kill(+readFileSync(`${at}/keeper.pid`, 'utf8')); await until('movo is down', () => ready(6717).then(() => false, () => true)); rmSync(`${at}/keeper.pid`);
    open('--menu'); p = await shows('movo isn\'t running', 30); await tap('Start movo'); await shows('movo is running'); is(await ready(6717), 'Start movo starts it again'); window.kill(); await window.done;

    // The first setup in the browser, in two calls, and then the menu has one line more
    const jar = {}, api = async (path, body) => { const r = await fetch(`http://localhost:6717/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Movo': '1', ...jar }, body: JSON.stringify(body ?? {}) }); if (r.headers.getSetCookie().length) jar.cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '); if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); };
    await api('/setup/owner', { name: 'Nora', password: 'a long made-up one 1', email: null, serverName: 'Home', code: null }); await api('/setup/done');
    open('--menu'); await shows('Version 0.1.0', 30); await until('the menu is there', async () => (await page()).visible, 10); await tap('New password for the owner'); await until('the link in the browser', () => /open http:\/\/localhost:6717\/new-password#\S{20,}/.test(commands()), 10); is(true, 'New password for the owner opens the page for it'); const opened = Date.now(); const gone = await until('the menu goes', async () => !(await page()).visible, 5).catch(() => false); is(gone, `and the menu goes, after ${Date.now() - opened} ms`); window.kill(); await window.done;
    is(/\/new-password#\S{20,}/.test(execFileSync(`${w ? `${home}/server` : `${app}/Contents/Resources/server`}/Movo.Server`, ['keep', '--home', home, 'run', 'new-password', 'owner']).toString()), 'movo new-password owner in a terminal gives a link too');

    open('--payload', payload, '--setup'); await shows('Install movo', 20); const before = statSync(key).mtimeMs; await tap('Install'); await shows('movo is running'); is(statSync(key).mtimeMs > before && await ready(6717), 'installing over it keeps the port and starts the new one'); window.kill(); await window.done;

    open('--uninstall'); await shows('Remove movo', 20); await tap('Remove'); await shows('movo is gone'); is(!existsSync(home) && existsSync(`${data}/movo.db`), 'the program is gone and the data is still there'); is(await ready(6717).then(() => false, () => true), 'nothing answers any more');
    window.kill(); await window.done;

    if (w) continue;
    // A server that ends as soon as it starts, and then the right one over it
    const bad = `${payload}/Contents/Resources/server/Movo.Server`; renameSync(bad, `${bad}.good`); writeFileSync(bad, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    open('--payload', payload); await shows('Install movo', 20); await tap('Install'); await shows('Port 7717 is taken'); await page(typed); await tap('Use this port'); p = await shows('movo isn\'t running yet', 60); is(/start\.log/.test(p.text) && p.text.includes('Install'), 'a server that doesn\'t start is said plainly, with a way to try again');
    renameSync(`${bad}.good`, bad); await tap('Install'); await shows('movo is running'); is(true, 'the next try goes on from there, with the data of before'); window.kill(); await window.done;
  } catch (e) { is(false, e.message); console.log((await page().catch(() => ({}))).text); console.log(existsSync(`${at}/commands.txt`) ? commands().slice(-1500) : ''); } finally { other.close(); window?.kill(); if (existsSync(`${at}/keeper.pid`)) try { process.kill(+readFileSync(`${at}/keeper.pid`, 'utf8')); } catch { /* gone */ } }
}
console.log(wrong ? `${wrong} wrong` : 'all right'); process.exit(wrong ? 1 : 0);
