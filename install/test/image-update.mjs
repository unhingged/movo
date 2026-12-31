// The movo that people have now, with a household in it, and then a new image over the same data: people, settings, requests, the library and what is locked have to be as they were.
// Then the old one once more, because one line in the compose file is the way back.
//   node install/test/image-update.mjs <scratch folder> <new image> [old image]      The old one is ghcr.io/unhingged/movo:latest when nothing else is said
// Which versions the two are, they say themselves. Needs dotnet and 2 GB of room for both images. Uses the port 6707. Makes and removes only its own containers and volumes (movo-install-next-...).
// The old movo is filled through its own addresses. When one of them has changed since, this test has to know both ways until the new one is out.
import { execFileSync } from 'node:child_process';
import { alone } from './alone.mjs';
import { base, count, docker, ok, root, until, wait } from './container.mjs';
import { onlyOne, shared } from './own.mjs';
await onlyOne();

const [, , , fresh, old = 'ghcr.io/unhingged/movo:latest'] = process.argv, N = 'movo-install-next', art = shared('built');
if (!fresh) { console.log('node install/test/image-update.mjs <scratch folder> <new image> [old image]'); process.exit(1); }
const must = (...a) => { const r = docker(...a); if (r.code !== 0) throw new Error(`docker ${a.join(' ')}\n${r.out}`); return r.out; };
const clean = () => { docker('rm', '-fv', N, `${N}-outside`); docker('volume', 'rm', `${N}-data`, `${N}-media`); };

// ---------- Two people who look at movo from two browsers ----------
const person = (name, password) => {
  let cookie = '';
  const ask = async (method, path, body) => {
    const r = await fetch(`${base}/api${path}`, { method, headers: { 'X-Movo': '1', cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000) }), set = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '), text = await r.text();
    if (set) cookie = set; if (!r.ok) throw new Error(`${name}: ${method} ${path} answers ${r.status} ${text.slice(0, 300)}`); return text && r.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text;
  };
  return { name, password, get: (path) => ask('GET', path), put: (path, body) => ask('PUT', path, body), post: (path, body) => ask('POST', path, body), patch: (path, body) => ask('PATCH', path, body), forget: () => (cookie = '') };
};
const nora = person('Nora', 'a long made up password 7'), ben = person('Ben', 'another made up password 8'), dani = person('Dani', 'one more made up password 9');
const ready = () => until('movo is ready', () => fetch(`${base}/live/ready`, { signal: AbortSignal.timeout(3000) }).then(async (r) => r.ok && (await r.json()).version, () => false), 120);

/** The made-up world outside is in a container of its own. movo shares its network, so it finds it at localhost and nobody else at all. It stays while one movo makes room for the next. */
const outside = () => {
  execFileSync('dotnet', ['build', `${root}server/Movo.Fakes`, '-v', 'q', '--artifacts-path', art], { stdio: ['ignore', 'ignore', 'inherit'] });
  must('run', '-d', '--name', `${N}-outside`, '--dns', '127.0.0.1', '-p', '127.0.0.1:6707:6686', '-v', `${art}/bin/Movo.Fakes/debug:/fakes:ro`, '-w', '/tmp', '--entrypoint', 'dotnet', fresh, '/fakes/Movo.Fakes.dll', '--port', '7707');
};
const movo = async (image) => {
  docker('rm', '-f', N); const services = { Tmdb: 'tmdb/', TmdbImages: 'tmdb/', Imdb: 'imdb/', Omdb: 'omdb/', OpenSubtitles: 'opensubtitles', Releases: 'releases/' }, env = { HTTP_PROXY: alone.HTTP_PROXY, HTTPS_PROXY: alone.HTTPS_PROXY, NO_PROXY: alone.NO_PROXY, ...Object.fromEntries(Object.entries(services).map(([k, v]) => [`Outside__${k}`, `http://localhost:7707/${v}`])) };
  must('run', '-d', '--name', N, '--network', `container:${N}-outside`, '-v', `${N}-data:/config`, '-v', `${N}-media:/media`, ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), image); const from = Date.now(), version = await ready(); console.log(`      movo ${version} answers after ${((Date.now() - from) / 1000).toFixed(1)} s`); return version;
};

// ---------- What has to stay ----------
const card = (t) => t.title.id, names = (all) => all.map((p) => p.name).sort();
/** Facts that somebody has made or that movo has found. Not its wording, its clocks or the free space: those may change with a version. */
const facts = async () => {
  const who = await nora.get('/people'), lists = async (p, q) => Object.fromEntries(Object.entries(await p.get(`/requests${q}`)).filter(([, g]) => g?.lines).flatMap(([group, g]) => g.lines.map((l) => [l.titleId, { id: l.id, group, by: names(l.by), at: l.askedAt, seasons: l.seasons, no: l.declinedBecause }]))), all = await lists(nora, ''), page = await nora.get(`/requests/${all['m-128'].id}`), quality = await nora.get('/quality'), words = await nora.get('/subtitles/settings'), library = await nora.get('/library');
  return {
    people: who.map((p) => ({ id: p.id, name: p.name, email: p.email, role: p.role, asks: p.skipsApproval, limit: p.limit })).sort((a, b) => a.name.localeCompare(b.name)),
    invites: (await nora.get('/invites')).map((i) => ({ id: i.id, role: i.role, times: i.times, used: i.used, ends: i.endsAt })), 'the link of the invite': (await nora.get(`/invites/${(await nora.get('/invites'))[0].id}/link`)).secret,
    server: (await nora.get('/server')).name, 'key of the movie database': await nora.get('/catalogue').then((c) => ({ state: c.state, key: c.key, region: c.region })), folders: (await nora.get('/library/folders')).map((f) => ({ id: f.id, path: f.path, kind: f.kind, titles: f.titles, state: f.state })),
    library: Object.fromEntries(library.titles.map((t) => [card(t), { name: t.title.name, size: t.size, resolution: t.resolution, at: t.addedAt, seasons: t.seasons }])), 'size of the library': library.size,
    quality: { movies: quality.movies, series: quality.series, languages: quality.languages, own: quality.all.filter((q) => q.name === 'For the small room').map((q) => ({ id: q.id, resolutions: q.resolutions, best: q.movieBest, most: q.movieMost })) },
    subtitles: { home: words.home, foreign: words.foreign, sounds: words.sounds }, films: await nora.get('/play/settings'), backup: (await nora.get('/backup')).every, places: await nora.get('/files/places').then((p) => ({ full: p.skipFull, temp: p.temp })),
    indexers: (await nora.get('/indexers')).map((i) => ({ id: i.id, name: i.name, address: i.address, on: i.on, seeds: i.leastSeeds })), requests: all, 'requests of Ben': await lists(ben, '?mine=true'), 'a note on a request': page.note,
    'news of Ben': (await ben.get('/notify/mine')).choices.filter((c) => c.topic === 'ready').map((c) => c.phone), 'where Ben stopped': (await ben.get('/play/carry-on')).map((c) => ({ id: c.titleId, at: c.at })), 'what Ben has seen': await ben.get('/play/seen'),
  };
};
/** Every single thing of before that is gone or different. More than before is fine: a new version may say more. */
const lost = (was, is, at = '') => {
  if (Array.isArray(was)) return !Array.isArray(is) || was.length !== is.length ? [`${at}: ${JSON.stringify(was)} became ${JSON.stringify(is)}`] : was.flatMap((w, i) => lost(w, is[i], `${at}[${i}]`));
  if (was && typeof was === 'object') return is && typeof is === 'object' ? Object.keys(was).flatMap((k) => lost(was[k], is[k], at ? `${at}.${k}` : k)) : [`${at} is gone`];
  return was === is ? [] : [`${at}: ${JSON.stringify(was)} became ${JSON.stringify(is)}`];
};
const same = async (was, what) => { let is, gone; await until('the same', async () => { is = await facts(); gone = lost(was, is); return !gone.length; }, 20).catch(() => {}); for (const [k, v] of Object.entries(was)) { const mine = gone.filter((g) => g === k || g.startsWith(`${k}.`) || g.startsWith(`${k}[`) || g.startsWith(`${k}:`) || g.startsWith(`${k} is`)); ok(!mine.length, `${what}: ${k}${mine.length ? `\n      ${mine.slice(0, 6).join('\n      ')}` : Array.isArray(v) ? `, ${v.length}` : ''}`); } };
const quiet = () => { const log = docker('logs', N).out.split('\n').filter((l) => /^(fail|crit)|Unhandled|Exception/.test(l)); ok(!log.length, `nothing went wrong in its log ${log.slice(0, 5).join(' | ').slice(0, 900)}`); };

setInterval(() => {}, 1000); // Docker takes a call before movo listens and drops it, and then nothing would keep this program alive
clean();
try {
  if (docker('image', 'inspect', old).code !== 0) { console.log(`      fetching ${old}`); must('pull', '-q', old); } outside();

  // ---------- A made-up library: files as large as films, that take no room ----------
  const films = [['The Quiet Harbor', 2021], ['Glass Orchard', 2023], ['Station 2049', 2017], ['House of Stone', 2020], ['Garden of Rain', 2004], ['The Long Table', 2022], ['Paper Lions', 2015], ['Northern Line', 2018], ['Bright Water', 2016], ['Mr. Pennywhistle', 2017], ['Desert Kings', 2021], ['Amandine', 2001], ['Second Sunday', 2020], ['After the Heat', 2022]], shows = [['Low Tide', 2022, 2, 6], ['Corner Kitchen', 2022, 1, 8], ['Harbor Court', 2005, 3, 20]];
  const file = (path, mb) => `mkdir -p "/media/${path.slice(0, path.lastIndexOf('/'))}" && truncate -s ${mb}M "/media/${path}"`, two = (n) => String(n).padStart(2, '0'), files = [...films.map(([n, y], i) => file(`Movies/${n} (${y})/${n} (${y}) 1080p.mkv`, 3000 + i * 100)), ...shows.flatMap(([n, y, s, e]) => Array.from({ length: s * e }, (_, i) => file(`Series/${n} (${y})/Season ${two(1 + Math.floor(i / e))}/${n} S${two(1 + Math.floor(i / e))}E${two(1 + (i % e))} 1080p.mkv`, 900 + i)))];
  must('run', '--rm', '-u', '0', '--network', 'none', '--name', `${N}-once`, '-v', `${N}-media:/media`, '--entrypoint', 'sh', fresh, '-c', `${files.join('\n')}\nchown -R 1000:1000 /media`);

  console.log('\nThe movo that people have'); const before = await movo(old);
  // An empty code is refused, and with that movo writes the right one into its log
  await nora.post('/setup/code', { code: '' }).catch((e) => { if (!e.message.includes('answers 422')) throw e; }); const code = await until('the log shows the code', () => docker('logs', N).out.match(/type this code there: (\S+)/)?.[1], 20); await nora.post('/setup/owner', { name: nora.name, password: nora.password, email: 'nora@example.com', serverName: 'Home by the river', code });
  await nora.put('/catalogue/key', { key: 'a-made-up-key-0123456789', region: 'HU' }); for (const [path, kind] of [['/media/Movies', 'movie'], ['/media/Series', 'series']]) await nora.post('/library/folders', { path, kind, tag: null }); await nora.post('/setup/done');
  await until('the library is read', async () => (await nora.get('/library')).total === films.length + shows.length && (await nora.get('/library/folders')).every((f) => f.state === 'fine'), 90);
  const ends = new Date(Date.now() + 30 * 86_400_000).toISOString(), invite = (o) => nora.post('/invites', { role: 'member', limit: null, skipsApproval: false, times: 1, endsAt: ends, ...o }), join = async (who, i) => who.post('/invites/join', { secret: i.secret, jellyfin: false, name: who.name, password: who.password, email: null });
  await join(ben, await invite({ limit: { count: 5, per: 'week' } })); await join(dani, await invite({ role: 'viewer' })); await invite({ times: 4 });
  const own = await nora.post('/quality/own', { name: 'For the small room', resolutions: [1080, 720], wantsHdr: false, movieBest: 4, movieMost: 7, episodeBest: 1, episodeMost: 2 }); await nora.put('/quality', { movies: own.id ?? 'small', series: 'small', languages: ['Hungarian', 'English'], original: true });
  await nora.put('/subtitles/settings', { home: ['hu', 'en'], foreign: true, sounds: true }); await nora.put('/play/settings', { atOnce: 2 }); await nora.put('/backup/every', { every: 'week' }); await nora.patch('/files/places', { skipFull: true });
  const added = await nora.post('/indexers', { site: 'torznab', name: 'Small torrents', address: 'http://localhost:7707/torznab/small', key: 'a-made-up-key-0123456789', anyWay: false }); if (!added.indexer) throw new Error(`The indexer: ${JSON.stringify(added)}`); await nora.patch(`/indexers/${added.indexer.id}`, { leastSeeds: 3 });
  const ask = (who, titleId, seasons = null) => who.post('/requests', { titleId, seasons, episodes: null, qualityId: null }); await ask(ben, 's-212', [1]); const no = await ask(ben, 'm-126'); await nora.post(`/requests/${no.requestId}/decline`, { reason: 'Too frightening for the little one' }); const noted = await ask(ben, 'm-128'); await ben.put(`/requests/${noted.requestId}/note`, { text: 'For the evening with Dani' });
  await ben.put('/notify/mine', { choices: [{ topic: 'ready', phone: false }] }); await ben.put('/play/titles/m-105/place', { at: 600, length: 8520, when: new Date().toISOString() }); await ben.put('/play/titles/m-101/watched', { on: true }); await ben.put('/play/titles/s-203/watched', { on: true, season: 1, episode: 1 });
  let was; await until('movo has come to rest', async () => { const now = await facts(), still = was && JSON.stringify(now) === JSON.stringify(was); was = now; if (!still) await wait(3000); return still; }); ok(was.people.length === 3 && Object.keys(was.requests).length === 3 && was['what Ben has seen'].length > 0 && was['where Ben stopped'].length > 0, `movo ${before} has ${was.people.length} people, ${Object.keys(was.library).length} titles in the library and ${Object.keys(was.requests).length} requests`);
  must('stop', N); ok(docker('inspect', '-f', '{{.State.ExitCode}}', N).out === '0', 'it stops cleanly');

  console.log('\nThe new image over the same data'); const now = await movo(fresh); console.log(`      from ${before} to ${now}`);
  const me = await nora.get('/me'); ok(me.person?.name === 'Nora' && me.version === now, `still signed in, movo says ${me.version}`); ok((await ben.get('/me')).person?.name === 'Ben', 'and so is Ben'); await same(was, 'as before');
  for (const who of [nora, ben, dani]) { who.forget(); await who.post('/session', { name: who.name, password: who.password }); } ok(true, 'all three can sign in with their passwords');
  const again = await nora.post(`/indexers/${was.indexers[0].id}/again`); ok(!again.problem, `the key of the indexer still opens it ${again.problem ? JSON.stringify(again.problem) : ''}`); const found = await nora.get('/discover/search?q=lantern'); ok(JSON.stringify(found).includes('m-125'), 'the key of the movie database still finds something new');
  const later = await ask(ben, 'm-125'); ok(!!later.requestId, 'Ben can ask for something else'); await nora.post('/library/scan'); await wait(3000); ok((await nora.get('/library')).total === films.length + shows.length, 'reading the folders again changes nothing in the library');
  for (const path of ['/health', '/titles/m-105', '/titles/s-201', '/requests/overview', '/overview', '/server/history', '/notes', '/play/unseen']) await nora.get(path).catch((e) => (/ 404 /.test(e.message) ? null : ok(false, e.message)));
  quiet(); const kept = docker('exec', N, 'ls', '/config').out.split('\n').includes('before'); if (before !== now) ok(kept, 'the data from before is kept for the way back'); else console.log('      Both are the same version, so nothing is kept for a way back'); must('stop', N);

  if (before !== now) { console.log('\nBack to the one from before'); ok(await movo(old) === before, `it is ${before} again`); for (const who of [nora, ben]) { who.forget(); await who.post('/session', { name: who.name, password: who.password }); } await same(was, 'back'); }
} catch (e) { count.failed++; console.log(`FAIL  ${e.message}`); console.log(docker('logs', '--tail', '40', N).out); } finally { if (process.env.MOVO_LEAVE) console.log(`Left as it is: ${N}, ${N}-outside`); else clean(); }
console.log(count.failed ? `\n${count.failed} failed` : '\nAll fine'); process.exit(count.failed ? 1 : 0);
