// The image and the compose file for real, in Docker on this computer: first start, restart, a new version over old data and back, wrong rights, a taken port,
// another user, a new password for the owner, a clean stop, and the image for the other kind of processor.
//   node install/test/docker.mjs <scratch folder>      Uses the port 6707. Makes and removes only its own containers, volumes and images (movo-install-test).
// It makes one container called movo, like the compose file. When there is one already, it stops before it touches anything.
import { execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { aloneRun, shut } from './alone.mjs';
import { own } from './own.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url)), at = own('docker'), port = 6707, image = 'movo-install-test', base = `http://127.0.0.1:${port}`;
if (!at) { console.log('node install/test/docker.mjs <scratch folder>'); process.exit(1); }
const sh = (args, o = {}) => { const r = spawnSync('docker', args, { encoding: 'utf8', ...o }); return { code: r.status, out: `${r.stdout}${r.stderr}`.trim() }; };
const docker = (...args) => { const r = sh(args); if (r.code !== 0) throw new Error(`docker ${args.join(' ')}\n${r.out}`); return r.out; };
setInterval(() => {}, 1000); // Docker takes a call before movo listens and drops it, and then nothing would keep this program alive
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const ok = (good, what) => { if (!good) failed++; console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}`); };
if (docker('ps', '-aq', '--filter', 'name=^movo$')) { console.log('There is a container called movo on this computer already. Nothing was done.'); process.exit(1); }

// ---------- The images ----------
const more = (process.env.MOVO_BUILD_ARGS ?? '').split(' ').filter(Boolean);
const build = (version, tag, ...how) => execFileSync('docker', ['build', '-q', '-f', `${root}install/docker/Dockerfile`, '--build-arg', `VERSION=${version}`, ...more, ...how, '-t', `${image}:${tag}`, root], { stdio: ['ignore', 'pipe', 'inherit'] });
if (!process.env.MOVO_NO_BUILD) { build('0.1.0', '0.1.0'); build('0.2.0', '0.2.0'); }
const about = JSON.parse(docker('image', 'inspect', `${image}:0.1.0`))[0];
ok(about.Config.User === '1000:1000', `it runs as ${about.Config.User}, not as root`);
ok(Object.keys(about.Config.Volumes).join() === '/config', 'one volume, /config');
console.log(`      ${Math.round(about.Size / 1e6)} MB, ${about.Architecture}`);

// ---------- The compose file as people get it, with this image and this port ----------
const folder = `${at}/compose`, file = readFileSync(`${root}install/docker/compose.yaml`, 'utf8'); ok(readFileSync(`${root}README.md`, 'utf8').includes(`\`\`\`yaml\n${file}\`\`\``), 'the README shows this compose file, letter for letter');
sh(['compose', '-p', image, 'down', '-v'], { cwd: at }); mkdirSync(folder, { recursive: true }); mkdirSync(`${at}/media`);
const yaml = (tag, change = (t) => t) => writeFileSync(`${folder}/compose.yaml`, change(shut(file).replace('ghcr.io/unhingged/movo:latest', `${image}:${tag}`).replace('"6686:6686"', `"127.0.0.1:${port}:6686"`).replace('/mnt/storage', `${at}/media`)));
const compose = (...args) => sh(['compose', '-p', image, ...args], { cwd: folder }), up = () => { const r = compose('up', '-d', '--pull', 'never'); if (r.code !== 0) throw new Error(r.out); };

let cookie = '';
const api = async (method, path, body, plain) => {
  const r = await fetch(base + path, { method, headers: { 'X-Movo': '1', cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!r) return { status: 0 }; const set = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '); if (set) cookie = set; const t = await r.text(); return { status: r.status, body: plain ? t : t && r.headers.get('content-type')?.includes('json') ? JSON.parse(t) : t };
};
const until = async (what, there, most = 60) => { for (const end = Date.now() + most * 1000; Date.now() < end; await wait(200)) { const v = await there(); if (v) return v; } throw new Error(`never happened: ${what}`); };
const ready = () => until('movo answers', async () => { const r = await api('GET', '/live/ready'); return r.status !== 0 && r; });
const health = (is) => until(`docker says ${is}`, () => docker('inspect', '-f', '{{.State.Health.Status}}', 'movo') === is, 100);
const person = { name: 'Nora', password: 'a long made up password 7' };
const signIn = async (password = person.password) => { cookie = ''; return (await api('POST', '/api/session', { ...person, password })).status === 200; };
const me = async () => (await api('GET', '/api/me')).body;
/** The code for the first account. movo only shows it once somebody asks. */
const askCode = async () => { await api('POST', '/api/setup/code', { code: '' }); return docker('logs', 'movo').match(/type this code there: (\S+)/)?.[1]; };
const stopped = () => { const s = JSON.parse(docker('inspect', '-f', '{{json .State}}', 'movo')); return s; };
const owns = (path) => docker('exec', 'movo', 'stat', '-c', '%u:%g %a', path);

try {
  console.log('\nFirst start'); yaml('0.1.0'); mkdirSync(`${folder}/movo`); const began = Date.now(); up(); const early = sh(['exec', 'movo', 'movo', 'new-password', 'owner']); await ready(); console.log(`      answers after ${Date.now() - began} ms`); ok(early.code === 1 && early.out === 'This movo has no owner yet. Open it to set it up.' && stopped().Pid > 0 && +docker('inspect', '-f', '{{.RestartCount}}', 'movo') === 0, `somebody who asks for a password before the database is there hurts nothing: ${early.out.split('\n')[0]}`);
  await health('healthy'); ok(true, 'Docker says healthy');
  const page = await api('GET', '/', undefined, true); ok(page.status === 200 && page.body.includes('<title>movo'), 'the page is there');
  const setup = (await api('GET', '/api/setup')).body; ok(setup.hasOwner === false, 'it asks for the first account');
  ok(docker('exec', 'movo', 'id').startsWith('uid=1000 gid=1000'), docker('exec', 'movo', 'id')); ok(docker('exec', 'movo', 'cat', '/proc/1/comm') === 'movo', 'movo itself is the first process, so it hears when Docker stops it');
  ok(setup.needsCode === true, 'from another computer it wants the code from its window'); const code = await askCode(); ok(!!code, 'docker logs movo shows the code');
  const none = sh(['exec', 'movo', 'movo', 'new-password', 'owner']); ok(none.code === 1 && none.out === 'This movo has no owner yet. Open it to set it up.', `without an owner: ${none.out}`);
  const made = await api('POST', '/api/setup/owner', { ...person, email: null, serverName: 'Home', code }); ok(made.status === 200, `the owner has an account${made.status === 200 ? '' : ` ${JSON.stringify(made)}`}`); await api('POST', '/api/setup/done');
  ok(readdirSync(`${folder}/movo`).includes('movo.db'), 'the data is in ./movo');

  console.log('\nRestart'); const t = Date.now(); docker('restart', 'movo'); await until('it answers', async () => (await me())?.person); ok((await me()).person.name === 'Nora', `still signed in after ${Date.now() - t} ms`);

  // Killed from outside its container, as when memory runs out or the power goes. "docker kill" would count as somebody's wish, and then Docker leaves it alone
  console.log('\nmovo dies'); const pid = String(stopped().Pid), box = docker('inspect', '-f', '{{.Config.Hostname}}', 'movo'), died = docker('run', '--rm', '--cap-add', 'SYS_PTRACE', '--pid=host', '--network', 'none', '-u', '0', '--name', `${image}-help`, '--entrypoint', 'sh', `${image}:0.1.0`, '-c', `[ "$(cat /proc/${pid}/comm) $(cat /proc/${pid}/root/etc/hostname)" = "movo ${box}" ] && kill -9 ${pid} && echo gone`), dead = Date.now(); ok(died === 'gone', 'it is gone in the middle of its work');
  await until('it answers', async () => (await me())?.person); ok((await me()).person.name === 'Nora' && +docker('inspect', '-f', '{{.RestartCount}}', 'movo') === 1, `Docker starts it again by itself, still signed in after ${Date.now() - dead} ms`); const sees = sh(['exec', 'movo', 'nslookup', 'example.com']); ok(sees.code !== 0, 'and from in here no other computer can be found');

  console.log('\nA new password for the owner'); let said = docker('exec', 'movo', 'movo', 'new-password', 'owner'); ok(/https?:\/\/\S+/.test(said) && /new password/.test(said), 'docker exec movo movo new-password owner prints a link and a code');
  ok((await me()).person?.name === 'Nora', 'movo runs on'); const secret = said.match(/#(\S+)/)?.[1], typed = said.match(/\n\s+([0-9 ]{4,})\n?$/)?.[1]?.replace(/\D/g, '');
  const open = await api('POST', '/api/password/open', { secret }), next = 'another made up password 8'; await api('POST', '/api/password', { secret, password: next }); ok(open.status === 200 && (await signIn(next)), `the link opens and the new password works${open.status === 200 ? '' : ` ${JSON.stringify(open)}`}`);
  person.password = next; void typed;
  const asRoot = sh(['exec', '-u', '0', 'movo', 'movo', 'new-password', 'owner']); ok(asRoot.code === 0, 'and as root');

  console.log('\nA new version over old data'); yaml('0.2.0'); up(); await until('0.2.0 answers', async () => (await me())?.version === '0.2.0'); ok((await me()).person?.name === 'Nora' && (await me()).serverName === 'Home', 'movo 0.2.0, still signed in, the server is still called Home');
  await api('PUT', '/api/setup/name', { name: 'Home later' }); ok(readdirSync(`${folder}/movo`).includes('before'), 'the data from before is kept for the way back');
  yaml('0.1.0'); up(); await until('0.1.0 answers', async () => (await me())?.version === '0.1.0'); ok((await signIn()) && (await me()).serverName === 'Home', 'one line changed back: movo 0.1.0 with the data from before the update'); ok(readdirSync(`${folder}/movo`).includes('after'), 'and what was new is kept aside');

  console.log('\nA clean stop'); const s = Date.now(); compose('stop'); const how = stopped(); ok(how.ExitCode === 0 && Date.now() - s < 8000, `stops with ${how.ExitCode} after ${Date.now() - s} ms`); ok(!readdirSync(`${folder}/movo`).some((f) => /-wal|-shm|^running/.test(f)), 'nothing half written is left');
  said = compose('run', '--rm', '--no-deps', '--name', `${image}-once`, 'movo', 'new-password', 'owner'); ok(said.code === 0 && /https?:\/\//.test(said.out), `while it is stopped: docker compose run --rm movo new-password owner${said.code ? ` ${said.out}` : ''}`);

  console.log('\nThe port is taken'); const other = createServer((q, r) => r.end('another program')); await new Promise((r) => other.listen(port, '127.0.0.1', r)); const taken = compose('up', '-d', '--pull', 'never'); ok(taken.code !== 0 && /port|address/.test(taken.out), taken.out.split('\n').at(-1)); await new Promise((r) => { other.closeAllConnections(); other.close(r); });
  yaml('0.1.0', (y) => y.replace(`:${port}:`, `:${port}:`)); up(); await ready(); ok(await signIn(), 'and with a free one it starts'); compose('down');
  const twice = sh(['run', '--rm', '--network', 'none', '--name', `${image}-port`, '--entrypoint', 'sh', `${image}:0.1.0`, '-c', 'nc -lk -p 6686 -e true & sleep 1; movo; echo "ends with $?"']); ok(/Port 6686 is taken\./.test(twice.out) && /ends with 76/.test(twice.out), 'inside, with a shared network, movo says it in one line and ends with 76');

  // On a Mac Docker pretends that everybody owns the folder, so a volume with real Linux rights stands in for ./movo
  console.log('\nWrong rights on the data folder'); const volume = `${image}-data`; docker('volume', 'create', volume); const help = (...cmd) => docker('run', '--rm', '-u', '0', '--network', 'none', '--name', `${image}-help`, '--entrypoint', cmd[0], '-v', `${volume}:/config`, `${image}:0.1.0`, ...cmd.slice(1)); help('sh', '-c', 'touch /config/something && chown -R 0:0 /config');
  yaml('0.1.0', (y) => `${y.replace('./movo:/config', `${volume}:/config`)}volumes:\n  ${volume}:\n    external: true\n`); up(); const r = await ready(); ok(r.status === 503 && r.body.ok === false, 'it starts, and says it is not ready');
  const no = await api('GET', '/api/setup'), on = await api('POST', '/api/setup/owner', { ...person, email: null, serverName: 'Home', code: null }); ok(no.status === 422 && no.body.code === 'data' && no.body.message.includes('sudo chown -R 1000:1000 ./movo') && on.body.code === 'data', no.body.message.replace(/\n+/g, ' ')); ok((await api('GET', '/', undefined, true)).status === 200, 'the page is there to show it');
  help('chown', '-R', '1000:1000', '/config'); ok((await api('GET', '/api/setup')).body.hasOwner === false, 'after the command it goes on, without a restart'); await health('healthy'); ok(true, 'and Docker says healthy'); compose('down');

  console.log('\nAnother user'); help('chown', '-R', '1234:1235', '/config'); yaml('0.1.0', (y) => `${y.replace('1000:1000', '1234:1235').replace('./movo:/config', `${volume}:/config`)}volumes:\n  ${volume}:\n    external: true\n`); up(); await until('it is ready', async () => (await api('GET', '/live/ready')).status === 200); cookie = '';
  const second = await api('POST', '/api/setup/owner', { ...person, email: null, serverName: 'Home', code: await askCode() }); ok(second.status === 200, 'the owner has an account'); ok(owns('/config/movo.db').startsWith('1234:1235'), `its files belong to ${owns('/config/movo.db')}`);
  ok(sh(['exec', '-u', '0', 'movo', 'movo', 'new-password', 'owner']).code === 0 && sh(['exec', 'movo', 'movo', 'new-password', 'owner']).code === 0, 'a new password works here too, also as root'); const strange = docker('exec', '-u', '0', 'movo', 'find', '/config', '!', '-user', '1234'); ok(strange === '', `no file in the folder belongs to somebody else${strange && `: ${strange}`}`); compose('down');
  docker('volume', 'rm', volume);

  if (!process.env.MOVO_ONE) { const otherKind = about.Architecture === 'arm64' ? 'amd64' : 'arm64'; console.log(`\n${otherKind}`); build('0.1.0', otherKind, '--platform', `linux/${otherKind}`); docker('run', '-d', '--platform', `linux/${otherKind}`, '--name', `${image}-other`, ...aloneRun, '-p', `127.0.0.1:${port}:6686`, `${image}:${otherKind}`); await until('it is ready', async () => (await api('GET', '/live/ready')).status === 200, 120); ok(true, `the image for ${otherKind} starts and is ready (${docker('exec', `${image}-other`, 'uname', '-m')})`); docker('rm', '-fv', `${image}-other`); }
} catch (e) { failed++; console.log(`FAIL  ${e.message}`); console.log(sh(['logs', '--tail', '30', 'movo']).out); } finally {
  compose('down', '-v'); for (const n of ['once', 'port', 'help', 'other']) sh(['rm', '-fv', `${image}-${n}`]); sh(['volume', 'rm', `${image}-data`]);
  if (!process.env.MOVO_KEEP) for (const t of docker('images', image, '--format', '{{.Tag}}').split('\n').filter(Boolean)) sh(['rmi', `${image}:${t}`]);
}
console.log(failed ? `\n${failed} failed` : '\nAll fine'); process.exit(failed ? 1 : 0);
