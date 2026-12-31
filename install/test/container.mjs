// What the tests with a real movo in Docker share: how they start it, ask it and clean up. The container is called movo, as in the compose file, and answers on port 6707.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { linkSync, mkdirSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { clear, mine } from './own.mjs';

export const root = fileURLToPath(new URL('../..', import.meta.url)), base = 'http://127.0.0.1:6707', made = 'http://host.docker.internal:7707';
export const count = { failed: 0 };
export const ok = (good, what) => { if (!good) count.failed++; console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}`); return good; };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const docker = (...a) => { const r = spawnSync('docker', a, { encoding: 'utf8', cwd: root, maxBuffer: 1 << 28 }); return { code: r.status, out: `${r.stdout}${r.stderr}`.trim() }; };
export const inside = (cmd) => docker('exec', 'movo', 'sh', '-c', cmd).out;
export const state = () => JSON.parse(docker('inspect', '-f', '{{json .State}}', 'movo').out);
export const until = async (what, there, most = 90) => { for (const end = Date.now() + most * 1000; Date.now() < end; await wait(100)) { const v = await there(); if (v) return v; } throw new Error(`never happened: ${what}`); };
export const answers = () => until('movo answers', () => fetch(`${base}/live/ready`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false));

let cookie = '';
export const api = async (method, path, body) => {
  const r = await fetch(`${base}/api${path}`, { method, headers: { 'X-Movo': '1', cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000) }).catch(() => null); if (!r) return { status: 0 };
  const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; '), t = await r.text(); if (c) cookie = c; return { status: r.status, body: t && r.headers.get('content-type')?.includes('json') ? JSON.parse(t) : t };
};
export const must = async (...a) => { const r = await api(...a); if (r.status < 200 || r.status > 299) throw new Error(`${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.body)}`); return r.body; };

/** Nobody else's container is ever touched. */
export const free = () => { if (docker('ps', '-aq', '--filter', 'name=^movo$').out) { console.log('There is a container called movo on this computer already. Nothing was done.'); process.exit(1); } };

/** Builds the made-up services into a folder of this test. What the compiler says is only shown when it fails. */
export const services = (art) => { const r = spawnSync('dotnet', ['build', `${root}server/Movo.Fakes`, '-v', 'q', '--artifacts-path', art], { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`the made-up services can't be built:\n${r.error ?? ''}${r.stdout}${r.stderr}`); };

/** The made-up outside world on 7707. "folder" is where the made-up SABnzbd keeps its files. */
export const outside = async (art, folder) => {
  services(art);
  // Docker Desktop leads host.docker.internal to localhost. On Linux it is the address of Docker's own network
  const also = process.platform === 'linux' ? ['--also', docker('network', 'inspect', 'bridge', '-f', '{{(index .IPAM.Config 0).Gateway}}').out.trim()] : [];
  const fake = spawn('dotnet', [`${art}/bin/Movo.Fakes/debug/Movo.Fakes.dll`, '--port', '7707', ...also], { stdio: 'ignore', env: { ...process.env, MOVO_FAKE_FOLDER: folder } });
  await until('the made-up services answer', () => fetch('http://127.0.0.1:7707/', { signal: AbortSignal.timeout(2000) }).then(() => true, () => false)); return fake;
};

/** The first page and the owner, as somebody does it who has just started movo. */
export const owner = async () => {
  cookie = ''; await api('POST', '/setup/code', { code: '' }); const code = docker('logs', 'movo').out.match(/type this code there: (\S+)/)?.[1];
  await must('POST', '/setup/owner', { name: 'Nora', password: 'a long made up password 7', email: null, serverName: 'Home', code });
};

/**
 * Docker Desktop's Linux forgets a file of a mounted folder when its memory gets tight, and then the same file has another number (inode). movo has to know it all the same.
 * Here every file is replaced by its own clone: the same content, size and time, and a new number for certain. Two names of one file stay two names of one file.
 */
export const renumber = (folder) => {
  mine(folder);   const groups = new Map(); for (const e of readdirSync(folder, { recursive: true, withFileTypes: true })) if (e.isFile()) { const p = `${e.parentPath}/${e.name}`, i = statSync(p).ino; groups.set(i, [...groups.get(i) ?? [], p]); }
  for (const [first, ...rest] of groups.values()) { execFileSync('cp', process.platform === 'darwin' ? ['-c', '-p', first, `${first}.clone`] : ['-p', first, `${first}.clone`]); renameSync(`${first}.clone`, first); for (const p of rest) { clear(p); linkSync(first, p); } }
};
export const number = (file) => inside(`stat -c '%d:%i' "${file}"`);

/** The real cause: tight memory. The container needs a limit. Many files are read in it until Linux has forgotten this one. Folder is the same place, seen from the container. */
export const crowd = (folder, n = 35_000) => { mkdirSync(folder, { recursive: true }); for (let i = 0; i < n; i++) writeFileSync(`${folder}/${i}`, ''); execFileSync('dd', ['if=/dev/zero', `of=${folder}/large`, 'bs=1048576', 'count=600'], { stdio: 'ignore' }); };
export const press = (file, folder) => { const was = number(file); for (let i = 0; i < 40; i++) { inside(`ls -lR ${folder} >/dev/null; cat ${folder}/large ${folder}/large >/dev/null`); if (number(file) !== was) return true; } return false; };
