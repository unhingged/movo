// The compose file with Caddy in front, for real: movo believes Caddy and nobody else. Caddy's own certificate stands in for a real one.
//   node install/test/proxy.mjs <scratch folder>      Uses the ports 6707 and 7707. Needs the image movo-install-test:0.1.0 (docker.mjs with MOVO_KEEP=1, or another name in MOVO_IMAGE), and fetches caddy:2-alpine.
import { spawnSync } from 'node:child_process';
import { request } from 'node:https';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { shut } from './alone.mjs';
import { onlyOne, ours, own } from './own.mjs';
await onlyOne();

const from = fileURLToPath(new URL('../docker/proxy/', import.meta.url)), at = own('proxy'); let failed = 0;
const ok = (good, what) => { if (!good) failed++; console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}`); }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const docker = (...a) => { const r = spawnSync('docker', a, { encoding: 'utf8', cwd: at }); return { code: r.status, out: `${r.stdout}${r.stderr}`.trim() }; }, compose = (...a) => docker('compose', '-p', 'movo-install-proxy', ...a);
mkdirSync(at, { recursive: true });
if (docker('ps', '-aq', '--filter', 'name=^movo$').out) { console.log('There is a container called movo on this computer already. Nothing was done.'); process.exit(1); }
for (const d of ['movo', 'caddy', 'media']) mkdirSync(`${at}/${d}`, { recursive: true });
writeFileSync(`${at}/compose.yaml`, shut(readFileSync(`${from}compose.yaml`, 'utf8')).replace('    image: caddy:2-alpine\n', '    image: caddy:2-alpine\n    dns: 127.0.0.1\n').replace('ghcr.io/unhingged/movo:latest', ours).replace('127.0.0.1:6686:6686', '127.0.0.1:6707:6686').replace('"443:443"', '"127.0.0.1:7707:443"').replace('/mnt/storage', `${at}/media`));
writeFileSync(`${at}/Caddyfile`, readFileSync(`${from}Caddyfile`, 'utf8').replace('reverse_proxy', 'tls internal\n\treverse_proxy'));

const outside = (method, path, body, more = {}) => new Promise((done) => {
  const r = request({ host: '127.0.0.1', port: 7707, servername: 'movo.example.com', rejectUnauthorized: false, method, path, headers: { host: 'movo.example.com', 'x-movo': '1', ...(body && { 'content-type': 'application/json' }), ...more } }, (a) => { let t = ''; a.on('data', (d) => { t += d; }); a.on('end', () => done({ status: a.statusCode, body: t, cookies: a.headers['set-cookie'] ?? [], headers: a.headers })); });
  r.on('error', () => done({ status: 0 })); r.setTimeout(5000, () => r.destroy()); if (body) r.write(JSON.stringify(body)); r.end();
});
setInterval(() => {}, 1000);
try {
  const up = compose('up', '-d'); if (up.code !== 0) throw new Error(up.out);
  for (let n = 0; n < 150 && (await outside('GET', '/live/ready')).status !== 200; n++) await wait(400);
  ok((await outside('GET', '/live/ready')).status === 200, 'movo answers at https://movo.example.com');
  const setup = JSON.parse((await outside('GET', '/api/setup')).body); ok(setup.needsCode === true, 'a visitor through the proxy needs the code to become the owner');
  await outside('POST', '/api/setup/code', { code: '' }); const code = docker('logs', 'movo').out.match(/type this code there: (\S+)/)?.[1];
  const made = await outside('POST', '/api/setup/owner', { name: 'Nora', password: 'a long made up password 7', email: null, serverName: 'Home', code }); ok(made.status === 200, 'with the code the owner has an account');
  ok(made.cookies.length > 0 && made.cookies.every((c) => /;\s*secure/i.test(c)), 'movo knows it was https: its cookies are only sent that way');
  // Wrong passwords count for the visitor's own address. If movo believed a made-up one, each try would look like somebody new
  const tries = async (send) => { let last; for (let n = 0; n < 60; n++) { last = await send({ 'x-forwarded-for': `203.0.113.${n + 1}` }); if (last === 429) return n; } return 999; };
  const past = await tries(async (h) => (await fetch('http://127.0.0.1:6707/api/session', { method: 'POST', headers: { 'X-Movo': '1', 'content-type': 'application/json', ...h }, body: JSON.stringify({ name: `x${Math.random()}`, password: 'wrong wrong 1' }) })).status);
  ok(past < 60, `somebody who goes past the proxy and makes up addresses is stopped after ${past} tries`);
  const through = await tries(async (h) => (await outside('POST', '/api/session', { name: `x${Math.random()}`, password: 'wrong wrong 1' }, h)).status); ok(through < 60, `and through the proxy after ${through} more: on a Mac Docker gives both the same address`);
} catch (e) { failed++; console.log(`FAIL  ${e.message}`); } finally { compose('down', '-v'); }
console.log(failed ? `\n${failed} failed` : '\nAll fine'); process.exit(failed ? 1 : 0);
