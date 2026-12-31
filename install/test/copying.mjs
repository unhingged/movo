// movo ends while it copies a film to another disk: by its own Restart, by Docker's stop, and by the power cut. Afterwards the film is whole, once, and in its new place.
//   node install/test/copying.mjs <scratch folder>      Port 6707, made-up movie database on 7707. Needs the image movo-install-test:0.1.0 (docker.mjs with MOVO_KEEP=1, or another name in MOVO_IMAGE), dotnet, and 3 GB of room.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { shut } from './alone.mjs';
import { renumber } from './container.mjs';
import { clear, onlyOne, ours, own, shared } from './own.mjs';
await onlyOne();

const root = fileURLToPath(new URL('../..', import.meta.url)), at = own('copying'), art = shared('built'), base = 'http://127.0.0.1:6707', volume = 'movo-install-second-disk', name = 'The Quiet Harbor (2021)'; let failed = 0, cookie = '';
const ok = (good, what) => { if (!good) failed++; console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}`); }, wait = (ms) => new Promise((r) => setTimeout(r, ms)); setInterval(() => {}, 1000);
const docker = (...a) => { const r = spawnSync('docker', a, { encoding: 'utf8', cwd: root }); return { code: r.status, out: `${r.stdout}${r.stderr}`.trim() }; }, compose = (...a) => docker('compose', '-p', 'movo-install-copying', '-f', `${at}/compose.yaml`, ...a), inside = (cmd) => docker('exec', 'movo', 'sh', '-c', cmd).out;
const api = async (method, path, body) => { const r = await fetch(`${base}/api${path}`, { method, headers: { 'X-Movo': '1', cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000) }).catch(() => null); if (!r) return { status: 0 }; const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; '); if (c) cookie = c; const t = await r.text(); return { status: r.status, body: t && r.headers.get('content-type')?.includes('json') ? JSON.parse(t) : t }; };
const must = async (...a) => { const r = await api(...a); if (r.status < 200 || r.status > 299) throw new Error(`${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const until = async (what, there, most = 90) => { for (const end = Date.now() + most * 1000; Date.now() < end; await wait(100)) { const v = await there(); if (v) return v; } throw new Error(`never happened: ${what}`); };
const answers = () => until('movo answers', async () => (await fetch(`${base}/live/ready`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false)));

if (docker('ps', '-aq', '--filter', 'name=^movo$').out) { console.log('There is a container called movo on this computer already. Nothing was done.'); process.exit(1); }
for (const d of ['movo', `media/Movies/${name}`]) mkdirSync(`${at}/${d}`, { recursive: true });
execFileSync('dotnet', ['build', `${root}server/Movo.Fakes`, '-v', 'q', '--artifacts-path', art], { stdio: 'ignore' }); const fake = spawn('dotnet', [`${art}/bin/Movo.Fakes/debug/Movo.Fakes.dll`, '--port', '7707'], { stdio: 'ignore', env: { ...process.env, MOVO_FAKE_FOLDER: `${at}/sabnzbd` } });
const film = `media/Movies/${name}/${name}.mkv`; execFileSync('dd', ['if=/dev/urandom', `of=${at}/${film}`, 'bs=1048576', 'count=2500'], { stdio: 'ignore' }); const sum = execFileSync('openssl', ['dgst', '-sha256', '-r', `${at}/${film}`], { encoding: 'utf8' }).split(' ')[0];
writeFileSync(`${at}/compose.yaml`, `${shut(readFileSync(`${root}install/docker/compose.yaml`, 'utf8'), { Outside__Tmdb: 'http://host.docker.internal:7707/tmdb/', Outside__TmdbImages: 'http://host.docker.internal:7707/tmdb/' }).replace('ghcr.io/unhingged/movo:latest', ours).replace('"6686:6686"', '"127.0.0.1:6707:6686"').replace('/mnt/storage', `${at}/media`).replace('/media\n', `/media\n      - ${volume}:/second\n`)}volumes:\n  ${volume}:\n    external: true\n`);
const part = () => +inside('find /media /second -name "*.part" -exec stat -c %s {} + 2>/dev/null | head -1') || 0;
try {
  docker('volume', 'create', volume); docker('run', '--rm', '-u', '0', '--network', 'none', '--name', 'movo-install-help', '--entrypoint', 'sh', '-v', `${volume}:/second`, ours, '-c', 'mkdir -p /second/Movies && chown -R 1000:1000 /second');
  const up = compose('up', '-d', '--pull', 'never'); if (up.code !== 0) throw new Error(up.out); await answers();
  await api('POST', '/setup/code', { code: '' }); const code = docker('logs', 'movo').out.match(/type this code there: (\S+)/)?.[1];
  await must('POST', '/setup/owner', { name: 'Nora', password: 'a long made up password 7', email: null, serverName: 'Home', code }); await must('PUT', '/catalogue/key', { key: 'a-made-up-key-0123456789', region: 'US' });
  const folder = async (path) => (await must('GET', '/library/folders')).find((f) => f.path === path)?.id; for (const p of ['/media/Movies', '/second/Movies']) await must('POST', '/library/folders', { path: p, kind: 'movie', tag: p.startsWith('/second') ? 'kids' : null }); await must('POST', '/setup/done');
  const first = await folder('/media/Movies'), second = await folder('/second/Movies'); await until('movo knows the film', async () => (await api('GET', '/library/folders')).body?.find?.((f) => f.id === first)?.titles === 1);
  const move = async (to) => { await must('POST', '/downloads/m-101/fix', { titleId: null, tags: null, folderId: to }); return until('the copy grows', async () => { const s = part(); return s > 100e6 && s; }); };
  const whole = async (from, to) => { const file = `${to}/${name}/${name}.mkv`; await until(`the film is at ${file}`, () => inside(`test -f "${file}" && ! test -e "${from}/${name}/${name}.mkv" && echo yes`) === 'yes', 180); const now = inside(`sha256sum "${file}"`).split(' ')[0], all = inside('find /media /second -type f').split('\n').filter(Boolean); ok(now === sum && all.length === 1, `the film is whole, once, at ${file}${all.length === 1 ? '' : ` (${all.join(', ')})`}`); };
  const state = () => JSON.parse(docker('inspect', '-f', '{{json .State}}', 'movo').out);

  // The made-up database calls it Kőház. Without ICU in the image .NET leaves accents where they are, and then this file isn't suggested
  console.log('\nA name with accents'); mkdirSync(`${at}/media/downloads`); for (const n of ['Kohaz.2020.1080p.WEB-DL.x264-MADEUP.mkv', 'Something.Else.2020.1080p.WEB-DL.x264-MADEUP.mkv']) writeFileSync(`${at}/media/downloads/${n}`, Buffer.alloc(3e6, 1));
  const signIn = { address: 'http://host.docker.internal:7707/sabnzbd', user: null, password: null, key: '0123456789abcdef0123456789abcdef' }, tried = await must('POST', '/clients/sabnzbd/try', signIn); await must('PUT', '/clients/sabnzbd', { signIn, theirs: tried.theirs ?? '/', ours: '/media/downloads' });
  const asked = await must('POST', '/requests', { titleId: 'm-107', seasons: null, episodes: null, qualityId: null }), id = asked.request?.id ?? asked.requestId ?? asked.id; if (!id) throw new Error(JSON.stringify(asked)); const files = await must('GET', `/requests/${id}/files`), says = files.map((f) => `${f.name}: ${f.fits}`).join(', ');
  ok(files.length === 2 && files.every((f) => f.fits === f.name.startsWith('Kohaz')), `movo knows that Kohaz is Kőház (${says})`); await must('POST', `/requests/${id}/cancel`); await must('DELETE', '/clients/sabnzbd'); clear(`${at}/media/downloads`);

  console.log('\nmovo\'s own Restart'); let s = await move(second), t = Date.now(); const before = (await must('GET', '/server/hello')).id, starts = state().StartedAt; await must('POST', '/server/restart'); await until('another movo answers', async () => { const h = await api('GET', '/server/hello'); return h.status === 200 && h.body.id !== before; }); ok(Date.now() - t < 10_000 && state().StartedAt === starts, `pressed at ${Math.round(s / 1e6)} MB: movo is back after ${Date.now() - t} ms, in the same container`); await whole('/media/Movies', '/second/Movies');
  console.log('\ndocker stop'); s = await move(first); t = Date.now(); docker('stop', 'movo'); ok(state().ExitCode === 0 && Date.now() - t < 9000, `stopped at ${Math.round(s / 1e6)} MB: ends with ${state().ExitCode} after ${Date.now() - t} ms`); docker('start', 'movo'); await answers(); await whole('/second/Movies', '/media/Movies');
  console.log('\nThe power cut'); s = await move(second); docker('kill', 'movo'); ok(state().ExitCode === 137, `cut at ${Math.round(s / 1e6)} MB`);
  // Meanwhile the film gets another number, as Docker Desktop does it when memory is tight
  renumber(`${at}/media`);
  docker('start', 'movo'); await answers(); await whole('/media/Movies', '/second/Movies');
  const log = docker('logs', 'movo').out.split('\n').filter((l) => /^(fail|crit)|Unhandled/.test(l)); ok(!log.length, `nothing went wrong in movo's log${log.length ? `: ${log.slice(0, 3).join(' | ')}` : ''}`);
} catch (e) { failed++; console.log(`FAIL  ${e.message}`); console.log(docker('logs', '--tail', '15', 'movo').out); } finally { compose('down', '-v'); docker('volume', 'rm', volume); fake.kill(); clear(`${at}/media`); }
console.log(failed ? `\n${failed} failed` : '\nAll fine'); process.exit(failed ? 1 : 0);
