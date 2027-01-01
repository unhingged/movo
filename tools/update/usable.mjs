// After an update movo is usable right away. The version that people have gets a full data folder, then the new one starts over it on a slow disk, and a clock runs:
//   within 5 s     a line in the log, and something answers at the port
//   until then     nobody is left without an answer for longer than a second: an app that hears nothing says that movo is gone
//   within 30 s    signing in, who I am, Discover, a title, the library, the best rated and the start of a film, each in less than a second, also the first time
//   after that     the same for some minutes, also thirty at once, while movo does its work in the background and makes a backup
//   little memory  all of this once more with 1 GB, which is full of files that were read before. Linux keeps those, and on Windows Docker's Linux keeps them until nothing is left
//   busy           and once more while something else wants both processors and the whole disk all the time. movo gets half of the disk then, so the start may take twice as long and an answer 3 s
//   at the end     everything people made is as it was, also back in the old version, and also when the power failed in the middle of the update
//   node tools/update/usable.mjs <new image> [old image]      The old one is ghcr.io/unhingged/movo:latest when nothing else is said
//     --films 2000  --minutes 2  --base 200  --strips 300  --play 300  --glimpses 100 (MB)      --keep: the filled data stays for the next run      --app <folder>: the new one is this folder over /app of the new image, for work on movo      --cuts 0.5,2,6: when the power fails, in seconds
// Needs only Docker, Node and Python 3. Makes and removes its own containers and volumes (movo-usable-...) and uses the ports 6709 and 6710. Nothing in it gets out to the internet.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { Worker } from 'node:worker_threads';
import { FIRST, nameOf, world, yearOf } from './world.mjs';

const flags = {}, plain = []; for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a === '--keep') flags.keep = true; else if (a.startsWith('--')) flags[a.slice(2)] = process.argv[++i]; else plain.push(a); }
const [fresh, old = 'ghcr.io/unhingged/movo:latest'] = plain, size = (k, d) => +(flags[k] ?? d), FILMS = size('films', 2000), MINUTES = size('minutes', 2), CUTS = (flags.cuts ?? '0.5,2,6').split(',').filter(Boolean).map(Number);
if (!fresh) { console.log('node tools/update/usable.mjs <new image> [old image]'); process.exit(1); }
const N = 'movo-usable', base = 'http://127.0.0.1:6709', SECOND = 1000, scratch = mkdtempSync(`${tmpdir()}/movo-usable-`);

// A run that somebody stops cleans up too
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { clean(); rmSync(scratch, { recursive: true, force: true }); process.exit(1); });

// ---------- Tools ----------
let failed = 0; const said = [], ok = (good, what) => { if (!good) failed++; console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}`); said.push([good, what]); return good; }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const docker = (...a) => { const r = spawnSync('docker', a, { encoding: 'utf8', maxBuffer: 1 << 28 }); return { code: r.status, out: `${r.stdout}${r.stderr}`.trim() }; }, must = (...a) => { const r = docker(...a); if (r.code) throw new Error(`docker ${a.join(' ').slice(0, 300)}\n${r.out.slice(-1500)}`); return r.out; };
const root = (image, script) => must('run', '--rm', '--network', 'none', '-u', '0', '-v', `${N}-data:/all`, '-v', `${N}-media:/media`, '--entrypoint', 'bash', image, '-c', `set -e\n${script}`);
const clean = (all) => { docker('rm', '-fv', N); if (!flags.keep || all) docker('volume', 'rm', `${N}-data`, `${N}-media`); };
const until = async (what, there, most = 120) => { for (const end = Date.now() + most * SECOND; Date.now() < end; await wait(100)) { const v = await there(); if (v) return v; } throw new Error(`never happened: ${what}`); };
/** One question. Never throws: a movo that doesn't answer is what this test looks for. */
const ask = async (who, path, { method = 'GET', body, raw, most = 30 * SECOND } = {}) => {
  const from = performance.now(), took = () => Math.round(performance.now() - from);
  try {
    const r = await fetch(base + path, { method, headers: { 'X-Movo': '1', cookie: who?.cookie ?? '', ...(raw ? { 'content-type': 'application/octet-stream' } : body && { 'content-type': 'application/json' }) }, body: raw ?? (body && JSON.stringify(body)), signal: AbortSignal.timeout(most) }), t = await r.text(), c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    if (c && who) who.cookie = c; return { status: r.status, ms: took(), body: r.headers.get('content-type')?.includes('json') && t ? JSON.parse(t) : t };
  } catch (e) { return { status: 0, ms: took(), body: e.cause?.code ?? e.name }; }
};
const need = async (who, method, path, body, raw) => { const r = await ask(who, `/api${path}`, { method, body, raw }); if (r.status < 200 || r.status > 299) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(r.body).slice(0, 400)}`); return r.body; };
const nora = { name: 'Nora', password: 'a long made up password 7' }, ben = { name: 'Ben', password: 'another made up password 8' };

// ---------- A movo in a container ----------
const slow = () => {
  // The whole disk that the data lies on, as the kernel calls it. A part of a disk can't be limited
  const disk = `/dev/${must('run', '--rm', '-u', '0', '--network', 'none', '-v', `${N}-data:/all`, '--entrypoint', 'sh', old, '-c', 'd=$(readlink -f /sys/dev/block/$(mountpoint -d /all 2>/dev/null || stat -c "%Hd:%Ld" /all)); [ -e "$d/partition" ] && d=${d%/*}; basename "$d"')}`;
  return ['--cpus', '2', '--memory', '2g', '--memory-swap', '2g', '--device-read-bps', `${disk}:20mb`, '--device-write-bps', `${disk}:20mb`, '--device-write-iops', `${disk}:100`];
};
const start = (image, out, how = [], then = []) => {
  docker('rm', '-f', N); const env = { HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', NO_PROXY: 'localhost,127.0.0.1,host.docker.internal', Outside__Tmdb: `${out.address}/tmdb/`, Outside__TmdbImages: `${out.address}/tmdb/`, Outside__Imdb: `${out.address}/imdb/` };
  must('run', '-d', '--name', N, '--dns', '127.0.0.1', '--add-host', 'host.docker.internal:host-gateway', '-p', '127.0.0.1:6709:6686', '--mount', `type=volume,src=${N}-data,dst=/config,volume-subpath=run`, '-v', `${N}-media:/media`, ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), ...(flags.app && out.fresh ? ['-v', `${flags.app}:/app:ro`] : []), ...how, image, ...then);
};
const ready = () => until('movo is ready', async () => { const r = await ask(null, '/live/ready', { most: 3 * SECOND }); return r.status === 200 && r.body.version; }), log = () => docker('logs', N).out;
const written = () => { const m = docker('exec', N, 'cat', '/sys/fs/cgroup/io.stat').out; return Math.round([...m.matchAll(/wbytes=(\d+)/g)].reduce((s, x) => s + +x[1], 0) / 1e6); };

// ---------- What people made ----------
const facts = async () => {
  const requests = await need(nora, 'GET', '/requests'), lines = Object.values(requests).filter((g) => g?.lines).flatMap((g) => g.lines), words = await need(nora, 'GET', '/subtitles/settings'), own = await need(nora, 'GET', `/subtitles/titles/m-${FIRST + 3}`);
  return {
    people: (await need(nora, 'GET', '/people')).map((p) => [p.id, p.name, p.role, p.email]).sort(), server: (await need(nora, 'GET', '/server')).name, requests: lines.map((l) => [l.id, l.titleId]).sort(), 'places in films': (await need(ben, 'GET', '/play/carry-on')).map((c) => [c.titleId, c.at]).sort(), 'films seen': JSON.stringify(await need(ben, 'GET', '/play/seen')),
    settings: [(await need(nora, 'GET', '/play/settings')).atOnce, words.home, words.sounds], 'subtitles somebody added': JSON.stringify(own).includes('"hu"'), library: (await need(nora, 'GET', '/library')).total,
  };
};
const same = async (was, when) => { const is = await facts().catch((e) => ({ why: e.message })), gone = Object.keys(was).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(is[k])); ok(!gone.length, `${when}: ${gone.length ? gone.map((k) => `${k} was ${JSON.stringify(was[k]).slice(0, 200)}, is ${JSON.stringify(is[k] ?? is.why)?.slice(0, 200)}`).join('; ') : 'everything people made is as it was'}`); };
const signIn = (who, most) => ask(who, '/api/session', { method: 'POST', body: { name: who.name, password: who.password }, most });

// ---------- The data folder of somebody who has movo for long ----------
async function fill(out) {
  // One film of 90 minutes with 2,000 names, so that it takes its room only once. What movo makes of it, it makes for each of them
  root(old, `mkdir -p /all/run; chmod 700 /all/run; chown 1000:1000 /all/run; cd /media; ffmpeg -v error -f lavfi -i testsrc=s=1280x720:r=24 -f lavfi -i sine=r=48000 -t 60 -c:v libx264 -preset veryfast -b:v 120k -maxrate 120k -bufsize 240k -g 48 -pix_fmt yuv420p -c:a aac -b:a 32k /tmp/a.mkv; ffmpeg -v error -stream_loop 89 -i /tmp/a.mkv -c copy all.mkv
    mkdir Movies; for n in $(seq 0 ${FILMS - 1}); do t="Made up film $n ($((1960 + n % 65))) {tmdb-$((${FIRST} + n))}"; mkdir "Movies/$t"; ln all.mkv "Movies/$t/$t.mkv"; done; chown -R 1000:1000 /media`);
  start(old, out); const version = await ready(); await ask(null, '/api/setup/code', { method: 'POST', body: { code: '' } }); const code = await until('the code in the log', () => log().match(/type this code there: (\S+)/)?.[1], 20);
  await need(nora, 'POST', '/setup/owner', { name: nora.name, password: nora.password, email: 'nora@example.com', serverName: 'Our home', code }); await need(nora, 'PUT', '/catalogue/key', { key: 'a-made-up-key-0123456789', region: 'HU' }); await need(nora, 'POST', '/library/folders', { path: '/media/Movies', kind: 'movie', tag: null }); await need(nora, 'POST', '/setup/done');
  const invite = await need(nora, 'POST', '/invites', { role: 'member', limit: null, skipsApproval: false, times: 1, endsAt: new Date(Date.now() + 864e5).toISOString() }); await need(ben, 'POST', '/invites/join', { secret: invite.secret, jellyfin: false, name: ben.name, password: ben.password, email: null });
  await until(`${FILMS} films are in the library`, async () => (await ask(nora, '/api/library')).body?.total === FILMS, 600);
  for (const n of [5, 6, 7]) await need(ben, 'POST', '/requests', { titleId: `m-${FIRST + FILMS + n}`, seasons: null, episodes: null, qualityId: null });
  await need(ben, 'PUT', `/play/titles/m-${FIRST + 1}/place`, { at: 1234, length: 5400, when: new Date().toISOString() }); await need(ben, 'PUT', `/play/titles/m-${FIRST + 2}/watched`, { on: true }); await need(nora, 'PUT', '/play/settings', { atOnce: 2 }); await need(nora, 'PUT', '/subtitles/settings', { home: ['hu', 'en'], foreign: true, sounds: true });
  // It has to end where the film ends, otherwise movo says that it is for something else
  const clock = (t) => `${new Date(t * SECOND).toISOString().slice(11, 19)},000`, lines = Array.from({ length: 400 }, (_, i) => `${i + 1}\n${clock(60 + i * 13)} --> ${clock(63 + i * 13)}\nEz itt a ${i + 1}. mondat, és ez már magyarul van.\n`).join('\n'), own = await need(nora, 'POST', `/subtitles/titles/m-${FIRST + 3}/hu/file?name=mine.hu.srt`, undefined, lines); if (!own.ticket) throw new Error(`its own subtitle: ${JSON.stringify(own.problem)}`); await need(nora, 'PUT', `/subtitles/titles/m-${FIRST + 3}/hu/file/${own.ticket}`, {});
  await wait(3000); must('stop', '-t', '30', N);
  // What only comes with months: a large database, small pictures of films (22 sheets of 120 KB for 90 minutes), pieces of films that were watched, and glimpses. The table in the database only takes room
  must('cp', '-q', `${N}:/config/movo.db`, `${scratch}/movo.db`); const py = spawnSync('python3', ['-I', '-c', `import os,sqlite3,sys
d = sqlite3.connect(sys.argv[1]); d.execute('create table room_only (n integer primary key, b blob)')
for i in range(max(0, int(sys.argv[2]) * 1000000 - os.path.getsize(sys.argv[1])) // 62000): d.execute('insert into room_only (b) values (?)', (os.urandom(61000),))
d.commit(); d.close()`, `${scratch}/movo.db`, size('base', 200)], { encoding: 'utf8' }); if (py.status) throw new Error(py.stderr); must('cp', '-q', `${scratch}/movo.db`, `${N}:/config/movo.db`); rmSync(`${scratch}/movo.db`); must('rm', N);
  root(old, `cd /all/run; head -c 120000 /dev/urandom > /tmp/s; head -c 2000000 /dev/urandom > /tmp/p; head -c 10000000 /dev/urandom > /tmp/g
    for f in $(seq ${Math.round(size('strips', 300) / 2.64)}); do d=strips/$(printf %032x $f); mkdir -p $d; for n in $(seq 0 21); do cp /tmp/s $d/$n.jpg; done; echo '{"every":10,"wide":320,"high":180,"across":5,"down":5,"count":540,"bytes":2640000,"of":"'$(printf %032x $f)'"}' > $d/strip.json; done
    for f in $(seq ${Math.round(size('play', 300) / 20)}); do d=play/$(printf %016x $f); mkdir -p $d; for n in $(seq 10); do cp /tmp/p $d/$n.m4s; done; done; mkdir -p glimpses; for f in $(seq ${Math.round(size('glimpses', 100) / 10)}); do cp /tmp/g glimpses/m-$((${FIRST} + f)).mp4; done
    chown -R 1000:1000 .; rm -rf /all/full; mv /all/run /all/full; sync`);
  return version;
}

// ---------- The clock ----------
const SCREEN = { kind: 'browser', containers: ['mp4', 'mkv'], video: [{ codec: 'h264', width: 3840, height: 2160, depth: 8 }], hdr: [], sound: [{ codec: 'aac', channels: 6 }], most: null };
const asks = (n) => [['who I am', nora, '/api/me'], ['Discover', nora, '/api/discover'], ['a title', ben, `/api/titles/m-${FIRST + (n * 37) % FILMS}`], ['the library', nora, '/api/library'], ['the best rated', nora, '/api/play/unseen?take=60&order=best']];
const film = async (n) => { const titleId = `m-${FIRST + (n * 53) % FILMS}`, r = await ask(ben, '/api/play', { method: 'POST', body: { titleId, screen: SCREEN, season: null, episode: null, fileId: null, from: 0, sound: null, most: null } }); if (r.body?.id) await ask(ben, `/api/play/${r.body.id}`, { method: 'DELETE' }); return r; };
const watched = async (what, asking) => { let saw; const late = setTimeout(() => (saw = meanwhile()), SECOND), r = await asking(); clearTimeout(late); return { what, ...r, saw }; };
const round = async (n) => { const all = [await watched('signing in', () => signIn({ name: nora.name, password: nora.password }))]; for (const [what, who, path] of asks(n)) all.push(await watched(what, () => ask(who, path))); all.push(await watched('the start of a film', () => film(n))); return all; };
/** Asks again and again from now on, until movo itself answers: the longest time without any answer after the first one. In a thread of its own, because this one often waits for Docker. */
const silence = () => new Promise((tell) => new Worker(`(async () => {
  let last, all = 0, most = 0, at = 0; const from = Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let own = false; !own && Date.now() - from < 900000; await wait(20)) {
    const said = await fetch('${base}/api/me', { headers: { connection: 'close' }, signal: AbortSignal.timeout(60000) }).then(async (r) => (await r.text(), r.status), () => 0), now = Date.now();
    if (!said) continue; if (last && now - last > most) { most = now - last; at = now - from; } last = now; all++; own = said === 200;
  }
  require('node:worker_threads').parentPort.postMessage({ all, most: most / 1000, at: at / 1000, until: (last - from) / 1000 });
})()`, { eval: true }).on('message', tell));
// Signing in comes from another browser every time. The same one would end its session from before
/** What goes on in the container when an answer takes more than a second: the files that movo writes or flushes in that moment, where the kernel tells that, the films it looks into, and how long everybody waits for the disk and the processors. */
const meanwhile = () => docker('exec', N, 'bash', '-c', `[ $(uname -m) = aarch64 ] && calls='64 writes|68 writes|82 flushes|83 flushes' || calls='1 writes|18 writes|74 flushes|75 flushes'
  for t in /proc/[0-9]*/task/*; do read -r nr fd rest < $t/syscall || continue; what=$(echo "$calls" | tr '|' '\\n' | grep "^$nr " | cut -d' ' -f2); [ "$what" ] && f=$(readlink \${t%/task/*}/fd/$((fd))) && case "$f" in /config/*|/media/*) echo "$what $f";; esac; done 2>/dev/null
  for p in /proc/[0-9]*; do c=$(tr '\\0' ' ' < $p/cmdline 2>/dev/null); case "$c" in bash*) ;; ffmpeg*|ffprobe*|*/ffmpeg*|*/ffprobe*) echo "\${c:0:40} ... \${c: -80}";; esac; done
  for w in io cpu memory; do echo "waits for $w $(grep some /sys/fs/cgroup/$w.pressure | cut -d= -f2 | cut -d' ' -f1) %"; done`).out.replace(/\n/g, ' | ');
// One answer takes less than a second. While something else wants the whole disk, its 40 MB alone are two seconds in front of everything that movo saves, so it is three there
let most = SECOND;
const bad = (r) => r.status < 200 || r.status > 299 || r.ms >= most, say = (r) => `${r.what} ${r.status || 'nothing'} ${(r.ms / 1000).toFixed(2)} s`;

/**
 * little: its memory is full before movo starts. The huge file is empty, so it takes no room on the disk, and as much as any other in the memory.
 * busy: two programs that only count, and one that writes the same 40 MB again and again. They live in movo's own container, because only there they share its processors and its disk.
 */
const BEFORE = {
  little: 'find /config/strips /media/all.mkv /media/large -type f -exec cat {} + > /dev/null; echo "$(( $(cat /sys/fs/cgroup/memory.current) / 1000000 )) MB of its memory are taken, $(( $(grep "^file " /sys/fs/cgroup/memory.stat | cut -d" " -f2) / 1000000 )) of them by files" > /tmp/begins',
  busy: 'for i in 1 2; do while :; do :; done & done; while :; do dd if=/dev/urandom of=/media/busy bs=1M count=40 conv=notrunc,fsync 2> /dev/null; done & sleep 5; echo "two programs count, and one writes all the time. The start may take 60 seconds here, and an answer 3" > /tmp/begins',
};
async function clock(how, minutes, kind, backup) {
  most = kind === 'busy' ? 3 * SECOND : SECOND; const ready_ = kind === 'busy' ? 60 : 30;
  // What was just fetched is still in the computer's memory
  root(fresh, `find /app /usr/share/dotnet -type f -exec cat {} + > /dev/null; ${kind === 'little' ? 'truncate -s 3G /media/large' : 'touch /media/busy; chown 1000 /media/busy'}`);
  if (kind) { start(fresh, next, [...how, '--entrypoint', 'sh'], ['-c', `${BEFORE[kind]}; exec movo`]); await until('everything is as movo should find it', () => docker('exec', N, 'test', '-s', '/tmp/begins').code === 0, 300); }
  const from = Date.now(), since = () => (Date.now() - from) / 1000, silent = silence(); if (!kind) start(fresh, next, how); let line, answer, works, last, first;
  const watch = (async () => { while (line === undefined && since() < 900) { if (log()) line = since(); else await wait(100); } })();
  while (answer === undefined && since() < 900) { const r = await ask(null, '/live/ready', { most: SECOND }); if (r.status) answer = since(); else await wait(50); } await watch; const wrote = written(); if (kind) console.log(`      ${docker('exec', N, 'cat', '/tmp/begins').out}`);
  ok(line < 5, `the first line in the log after ${line?.toFixed(1)} s (at most 5)`); ok(answer < 5, `the first answer after ${answer?.toFixed(1)} s (at most 5), movo had written ${wrote} MB`);
  for (let n = 1; works === undefined && since() < 900; n++) { const signed = { what: 'signing in', ...await signIn(nora) }; if (signed.status === 200) await signIn(ben); last = [signed, ...(signed.status === 200 ? await round(n) : [])]; if (signed.status === 200) first ??= last; if (!last.some(bad)) works = since(); else await wait(500); if (works === undefined && since() > answer + 90) break; }
  ok(works < ready_, `everything works after ${works?.toFixed(1) ?? `more than ${since().toFixed(0)}`} s (at most ${ready_}): ${last.map(say).join(', ')}`);
  ok(first && !first.some(bad), `the first time anybody asked: ${first?.filter(bad).map(say).join(', ') || 'nothing took longer'}`);
  const heard = await silent; ok(heard.most < most / SECOND, `from the first answer until movo's own after ${heard.until.toFixed(1)} s nobody waited longer than ${heard.most.toFixed(2)} s for one (less than ${most / SECOND}), ${heard.all} asked${heard.most > 0.5 ? `, and the longest ended after ${heard.at.toFixed(1)} s` : ''}`);

  // Every night at 3, and whenever somebody wants one, movo copies its whole database. People watch films then too
  const all = [], ends = Date.now() + minutes * 60 * SECOND, made = backup && wait(minutes * 20 * SECOND).then(() => ask(nora, '/api/backup', { method: 'POST', most: 600 * SECOND })); let crowd = 0;
  for (let n = 2; Date.now() < ends; n++) { all.push(...(await round(n)).map((r) => ({ ...r, at: since() }))); if (n % 5 === 0) { const many = await Promise.all(Array.from({ length: 30 }, (_, i) => { const [what, who, path] = asks(n + i)[i % 4]; return ask(who, path).then((r) => ({ what: `${what}, one of thirty`, ...r, at: since() })); })); all.push(...many); crowd++; } await wait(1000); }
  const late = all.filter(bad), sorted = all.map((r) => r.ms).sort((a, b) => a - b), at = (p) => `${((sorted[Math.floor(sorted.length * p)] ?? 0) / 1000).toFixed(2)} s`;
  ok(!late.length, `${all.length} questions in the ${minutes} min after that, ${crowd} times thirty at once: half within ${at(0.5)}, 99 of 100 within ${at(0.99)}, the slowest ${at(0.99999)}, ${late.length} too slow or wrong${late.length ? `: ${late.slice(0, 6).map((r) => `${say(r)} at ${r.at.toFixed(0)} s`).join(', ')}` : ''}`);
  for (const r of late.filter((l) => l.saw).slice(0, 4)) console.log(`      ${r.what} at ${r.at.toFixed(0)} s: ${r.saw.slice(0, 700)}`);
  if (made) { const b = await made; ok(b.status === 200, `a backup in the middle of it took ${(b.ms / 1000).toFixed(0)} s, ${b.status || b.body}`); }
  const wrong = log().split('\n').filter((l) => /^(fail|crit)|Unhandled/.test(l)); ok(!wrong.length, `nothing went wrong in its log ${wrong.slice(0, 3).join(' | ').slice(0, 400)}`);
}

// ---------- The test ----------
setInterval(() => {}, 1000); // Docker takes a call before movo listens and drops it, and then nothing would keep this program alive
const out = await world(6710, FILMS), next = { ...out, fresh: true }; const begun = Date.now(), mark = (what) => console.log(`\n${what} (${Math.round((Date.now() - begun) / 1000)} s)`);
try {
  const from = `${old} ${FILMS} ${['base', 'strips', 'play', 'glimpses'].map((k) => flags[k])}`, there = flags.keep && docker('run', '--rm', '-v', `${N}-data:/all`, '--entrypoint', 'cat', old, '/all/filled-by').out === from; clean(!there); let was;
  // What movo writes anew in one piece or never changes is there only once, with two names. Everything else is copied
  const put = () => root(old, 'cd /all; rm -rf run; mkdir run; for i in full/*; do case "${i#full/}" in strips|play|glimpses) cp -al "$i" run/;; *) cp -a "$i" run/;; esac; done; chown 1000:1000 run; chmod 700 run; sync');
  mark('The version that people have, with a full data folder');
  if (there) console.log('      from the last run'); else { console.log(`      movo ${await fill(out)}`); root(old, `echo -n '${from}' > /all/filled-by`); }
  console.log(root(old, 'cd /all/full; for d in movo.db strips play glimpses; do echo "$d: $(du -sm $d | cut -f1) MB, $(find $d -type f | wc -l) files"; done').replace(/^/gm, '      ')); put(); start(old, out); await ready(); for (const who of [nora, ben]) await signIn(who); was = await facts(); console.log(`      ${was.library} films, ${was.people.length} people, ${was.requests.length} requests`); must('stop', '-t', '30', N);
  const how = slow(); put();

  mark('The new one over it, with 2 processors, 2 GB and a disk that reads and writes 20 MB a second'); await clock(how, MINUTES, null, true); await same(was, 'after the update'); must('stop', '-t', '30', N);
  mark('Back to the one from before'); start(old, out); await ready(); for (const who of [nora, ben]) await signIn(who); await same(was, 'back in the old version'); must('stop', '-t', '30', N);
  mark('The same with little memory: 1 GB, and it is full'); put(); await clock(how.map((h) => (h === '2g' ? '1g' : h)), MINUTES / 2, 'little'); await same(was, 'after the update'); must('stop', '-t', '30', N);
  mark('The same while something else wants both processors and the disk'); put(); await clock(how, MINUTES / 2, 'busy'); await same(was, 'after the update'); must('stop', '-t', '30', N);
  for (const cut of CUTS) { mark(`The power fails ${cut} s after the start of the new one`); put(); start(fresh, next, how); await wait(cut * SECOND); docker('kill', N); start(old, out); await ready().catch((e) => ok(false, e.message)); for (const who of [nora, ben]) await signIn(who); await same(was, 'the old version again'); must('stop', '-t', '30', N); }
  if (CUTS.length) { mark('And the new one once more'); start(fresh, next); await ready(); for (const who of [nora, ben]) await signIn(who); await same(was, 'the new version after all that'); }
} catch (e) { failed++; console.log(`FAIL  ${e.message}`); console.log(docker('logs', '--tail', '30', N).out.slice(-3000)); } finally { clean(); rmSync(scratch, { recursive: true, force: true }); out.close(); }
mark(failed ? `${failed} failed` : 'All fine'); process.exit(failed ? 1 : 0);
