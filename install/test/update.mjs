// Updates for real on this computer, with made-up releases: one that works, one that breaks the data and stops, one that never answers, one that was
// changed on the way, and the power cut at many moments in the middle. After each one the owner can sign in and everything is as it was.
//   node install/test/update.mjs <scratch folder>      Needs dotnet, openssl and zip. Uses the ports 6707 and 7707. Takes about three minutes.
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { alone } from './alone.mjs';
import { clear, onlyOne, own } from './own.mjs';
await onlyOne();

const root = fileURLToPath(new URL('../..', import.meta.url)), at = own('update'), port = 6707, shop = 7707;
const system = `osx-${process.arch}`, run = (cmd, args, env = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } }).toString();
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), home = `${at}/home`, data = `${at}/data`, base = `http://127.0.0.1:${port}`;
let failed = 0; const ok = (good, what) => { if (!good) failed++; console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}`); };

// ---------- The releases ----------
mkdirSync(at, { recursive: true }); writeFileSync(`${at}/news.txt`, 'Starts faster with a large library\n');
if (!existsSync(`${at}/movo.key`)) run(`${root}install/release/new-key.sh`, [`${at}/movo.key`], { MOVO_PUB: `${at}/movo.pub` });
const make = (v) => existsSync(`${at}/rel/${v}/release.json.sig`) || run(`${root}install/release/make.sh`, [v, `${at}/rel/${v}`, `${at}/news.txt`, system], { MOVO_KEY: `${at}/movo.key`, MOVO_PUB: `${at}/movo.pub`, MOVO_NO_WEB: '1', MOVO_BUILD: `${process.env.MOVO_BUILD ?? ''} --artifacts-path ${at}/art` });
const script = (v, body) => {
  const to = `${at}/rel/${v}`; mkdirSync(`${to}/${system}`, { recursive: true });
  writeFileSync(`${to}/${system}/Movo.Server`, `#!/bin/sh\nfor a in "$@"; do case $a in --data=*) data=\${a#--data=};; esac; done\n${body}\n`); chmodSync(`${to}/${system}/Movo.Server`, 0o755);
  const zip = `movo-${v}-${system}.zip`; execFileSync('zip', ['-qry', `../${zip}`, '.'], { cwd: `${to}/${system}` });
  const sum = run('openssl', ['dgst', '-sha256', '-r', `${to}/${zip}`]).split(' ')[0];
  writeFileSync(`${to}/release.json`, JSON.stringify({ version: v, news: ['Something new'], files: { [system]: { name: zip, size: statSync(`${to}/${zip}`).size, sha256: sum } } }));
  run('openssl', ['dgst', '-sha256', '-sign', `${at}/movo.key`, '-out', `${to}/release.json.sig`, `${to}/release.json`]);
};
['0.1.0', '0.2.0', '0.5.0', '0.6.0'].forEach(make);
script('0.3.0', 'echo "$(date) breaks everything"; echo rubbish > "$data/movo.db"; rm -rf "${data:?}/keys" "$data"/movo.db-*; exit 1');
script('0.4.0', 'exec sleep 600');

let newest = '0.1.0', spoil = false, slow = 0; const asked = [];
const shelf = createServer(async (q, r) => {
  asked.push(q.url); const dir = `${at}/rel/${newest}`;
  if (q.url === '/latest') return r.end(JSON.stringify({ tag_name: `v${newest}`, assets: readdirSync(dir).filter((f) => f !== system).map((f) => ({ name: f, browser_download_url: `http://127.0.0.1:${shop}/${f}` })) }));
  const file = readFileSync(dir + q.url); if (spoil && q.url.endsWith('.zip')) file[file.length >> 1] ^= 1;
  for (let i = 0; i < file.length; i += 1 << 20) { r.write(file.subarray(i, i + (1 << 20))); if (slow) await wait(slow); } r.end();
}).listen(shop, '127.0.0.1');

// ---------- movo, as the installer leaves it ----------
mkdirSync(home, { recursive: true }); cpSync(`${at}/rel/0.1.0/${system}`, `${home}/server`, { recursive: true });
writeFileSync(`${home}/movo.json`, JSON.stringify({ data, port, listen: 'here', patience: 12, args: [`--Outside:Releases=http://127.0.0.1:${shop}/latest`, `--Updates:Key=${at}/movo.pub`] }));
let keeper; const start = () => { keeper = spawn(`${home}/server/Movo.Server`, ['keep', '--home', home], { stdio: 'inherit', env: { ...process.env, ...alone } }); };
const ours = () => run('ps', ['-axo', 'pid=,command=']).split('\n').filter((l) => l.includes(at) && /Movo\.Server|sleep 600/.test(l)).map((l) => +l.trim().split(' ')[0]);
/** The power goes: everything stops where it is, in the middle of a write or not. */
const cut = async () => { for (const p of ours()) try { process.kill(p, 'SIGKILL'); } catch { /* gone already */ } await wait(200); };

let cookie = '';
const api = async (method, path, body) => {
  const r = await fetch(base + path, { method, headers: { 'X-Movo': '1', cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) }).catch(() => null);
  if (!r) return { status: 0 }; const set = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '); if (set) cookie = set; const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
};
const until = async (what, there, most = 60) => { for (const end = Date.now() + most * 1000; Date.now() < end; await wait(200)) { const v = await there(); if (v) return v; } ok(false, `never happened: ${what}`); throw new Error(what); };
const ready = (v) => until(`movo ${v} answers`, async () => { const r = await api('GET', '/live/ready'); return r.status === 200 && (!v || r.body.version === v) && r.body; });
const person = { name: 'Nora', password: 'a long made up password 7' };
const whole = async (v, what) => {
  await ready(v); cookie = ''; const r = await until('signing in', async () => { const s = await api('POST', '/api/session', person); return s.status !== 503 && s.status !== 0 && s; });
  const me = (await api('GET', '/api/me')).body, note = readFileSync(`${home}/versions/journal.json`, 'utf8');
  ok(r.status === 200 && me.person?.name === 'Nora' && me.serverName === name && me.version === v, `${what}: ${me?.version}, ${me?.person?.name} is signed in, the server is called ${me?.serverName}`);
  return JSON.parse(note);
};
const rename = async (to) => { name = to; await api('PUT', '/api/setup/name', { name }); };
const update = async (to) => { newest = to; const l = await api('POST', '/api/server/look'); ok(l.body?.update?.newer === to || JSON.stringify(l.body).includes(to), `it sees ${to}`); const u = await api('POST', '/api/server/update'); ok(u.status === 204, `the update to ${to} begins${u.status === 204 ? '' : ` (${JSON.stringify(u)})`}`); };
const wentBack = (from) => until(`it went back from ${from}`, () => { const j = JSON.parse(readFileSync(`${home}/versions/journal.json`)); return j.state === 'failed' && j.to === from; });
const history = async () => (await api('GET', '/api/server/history')).body.map((h) => h.title ?? h.what ?? JSON.stringify(h));
let name = 'Home one';

try {
  start(); await ready('0.1.0');
  const made = await api('POST', '/api/setup/owner', { ...person, email: null, serverName: name, code: null }); ok(made.status === 200, `the owner has an account${made.status === 200 ? '' : JSON.stringify(made)}`); await api('POST', '/api/setup/done');
  const mode = (statSync(`${home}/run/tray.json`).mode & 0o777).toString(8); ok(mode === '600', `the key for the menu is only for its owner (${mode})`);

  console.log('\nOne that works'); await update('0.2.0');
  let j = await whole('0.2.0', 'after the update'); ok(j.state === 'done', `the journal says ${j.state}`); await until('the copy is gone', () => !existsSync(`${data}/before`)); ok(true, 'the copy of the data is gone');
  await until('the history says so', async () => (await history()).some((h) => h.includes('Updated to 0.2.0'))); ok(true, 'the history says Updated to 0.2.0');
  ok(readdirSync(`${data}/backups`).length > 0, 'a backup was made first');

  console.log('\nOne that breaks the data and stops'); await rename('Home two'); await update('0.3.0'); await wentBack('0.3.0');
  j = await whole('0.2.0', 'after going back'); ok(j.why === 'It stopped right after it started.', `why: ${j.why}`); await until('the history says so', async () => (await history()).some((h) => h.includes('Update to 0.3.0 failed'))); ok(!existsSync(`${home}/versions/0.3.0`), 'the broken version is gone');
  ok(readFileSync(`${data}/after/movo.db`, 'utf8') === 'rubbish\n', 'what the broken one left is kept aside');

  console.log('\nOne that never answers'); await rename('Home three'); await update('0.4.0'); await wentBack('0.4.0'); j = await whole('0.2.0', 'after going back'); ok(j.why === "It didn't answer in time.", `why: ${j.why}`);

  console.log('\nOne that was changed on the way'); spoil = true; await update('0.5.0');
  const said = await until('it says so', async () => { const s = await api('GET', '/api/server'); return JSON.stringify(s.body).includes('signed') && s.body; }); ok(true, `it says: ${said.update?.trouble}`); spoil = false; await whole('0.2.0', 'nothing changed'); ok(!readdirSync(`${home}/versions`).some((f) => f.startsWith('0.5')), 'nothing of it is left');

  console.log('\nThe power cut in the middle'); slow = 20; const seen = {};
  for (let n = 0, ms = 0; n < 24; n++, ms += 260) {
    await rename(`Home cut ${n}`); newest = '0.6.0'; await api('POST', '/api/server/look'); await api('POST', '/api/server/update'); await wait(ms);
    const was = existsSync(`${home}/versions/journal.json`) ? JSON.parse(readFileSync(`${home}/versions/journal.json`)).state ?? 'none' : 'none'; if (n % 4 === 3) { const old = ours(); keeper.kill('SIGKILL'); start(); await until('the movo without a keeper is gone', () => !ours().some((p) => old.includes(p))); } else { await cut(); start(); } // Each fourth time only the keeper dies, and its movo is still finishing
    await ready(); const end = await until('the end of it', async () => { const j = JSON.parse(readFileSync(`${home}/versions/journal.json`)); return j.state !== 'ready' && j.state !== 'now' && j; });
    await whole(end.to === '0.6.0' && end.state === 'done' ? '0.6.0' : '0.2.0', `cut after ${ms} ms, in "${was}"`); if (was === 'ready' || was === 'now') ok(end.state === 'done', `a good version isn't thrown away by it (${end.why ?? end.state})`); seen[`${was} > ${end.state} ${end.to}`] = (seen[`${was} > ${end.state} ${end.to}`] ?? 0) + 1;
    if (end.to === '0.6.0' && end.state === 'done') { // Back to 0.2.0 for the next one, the way somebody would put an older one back by hand
      keeper.kill('SIGTERM'); await until('it stopped', () => ours().length === 0); clear(`${data}/care.json`); mkdirSync(`${home}/versions/0.2.0`, { recursive: true }); cpSync(`${at}/rel/0.2.0/${system}`, `${home}/versions/0.2.0`, { recursive: true }); writeFileSync(`${home}/versions/journal.json`, JSON.stringify({ current: '0.2.0' })); start(); await ready('0.2.0'); cookie = ''; await api('POST', '/api/session', person);
    }
  }
  console.log(seen); slow = 0;

  console.log('\nRestart, stop and start'); const hello = (await api('GET', '/api/server/hello')).body.id, began = Date.now(); await api('POST', '/api/server/restart'); await until('another movo answers', async () => { const h = await api('GET', '/api/server/hello'); return h.status === 200 && h.body.id !== hello; }); ok(true, `a restart takes ${Date.now() - began} ms`);
  await cut(); start(); await whole((await ready()).version, 'after pulling the plug'); await until('the history says so', async () => (await history()).some((h) => /stopped by itself|power cut/.test(h)));
  keeper.kill('SIGTERM'); const t = Date.now(); await until('everything stopped', () => ours().length === 0); ok(!existsSync(`${data}/running`), `it stops cleanly in ${Date.now() - t} ms`);
} catch (e) { failed++; console.log(e.message); } finally { await cut(); shelf.close(); shelf.closeAllConnections(); }
console.log(failed ? `\n${failed} failed` : '\nAll fine'); process.exit(failed ? 1 : 0);
