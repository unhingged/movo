// movo knows its own films again, also when the computer gave them other numbers: after a restart, and in the middle of running when memory is tight.
//   node install/test/filed.mjs <scratch folder> [mac|volume|running|memory]      Port 6707, made-up services on 7707. Needs the image movo-install-test:0.1.0 (docker.mjs with MOVO_KEEP=1, or another name in MOVO_IMAGE) and dotnet.
// "memory" only runs when you ask for it: it makes the memory really tight until Linux forgets the film, and sometimes Linux doesn't. "running" gives the film its new number for certain.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { shut } from './alone.mjs';
import { answers, api, count, crowd, docker, free, inside, made, must, number, ok, outside, owner, press, renumber, root, until } from './container.mjs';
import { clear, onlyOne, ours, own, shared } from './own.mjs';
await onlyOne();

const at = own('filed'), only = process.argv[3], volume = 'movo-install-second-disk', compose = (...a) => docker('compose', '-p', 'movo-install-filed', '-f', `${at}/compose.yaml`, ...a);
const rounds = { mac: ['a folder of this computer, new numbers and a restart', '/media', '/second'], volume: ['a named volume and a restart', '/second', '/media'], running: ['a folder of this computer, new numbers while movo runs', '/media', '/second'], memory: ['a folder of this computer, tight memory and no restart', '/media', '/second'] };
free(); const fake = await outside(shared('built'), `${at}/media/sab`);

for (const [kind, [what, home, other]] of Object.entries(rounds).filter(([k]) => (only ? k === only : k !== 'memory'))) {
  console.log(`\n${what}`); clear(at); for (const d of ['movo', 'media/Movies', 'media/sab/finished/movo']) mkdirSync(`${at}/${d}`, { recursive: true });
  const yaml = shut(readFileSync(`${root}install/docker/compose.yaml`, 'utf8'), { Outside__Tmdb: `${made}/tmdb/`, Outside__TmdbImages: `${made}/tmdb/` }).replace('ghcr.io/unhingged/movo:latest', ours).replace('"6686:6686"', '"127.0.0.1:6707:6686"').replace('/mnt/storage', `${at}/media`).replace('/media\n', `/media\n      - ${volume}:/second\n`);
  writeFileSync(`${at}/compose.yaml`, `${kind === 'memory' ? yaml.replace('    container_name: movo\n', '    container_name: movo\n    mem_limit: 180m\n    memswap_limit: 180m\n') : yaml}volumes:\n  ${volume}:\n    external: true\n`);
  try {
    docker('volume', 'create', volume); docker('run', '--rm', '-u', '0', '--network', 'none', '--name', 'movo-install-help', '--entrypoint', 'sh', '-v', `${volume}:/second`, ours, '-c', 'mkdir -p /second/Movies && chown -R 1000:1000 /second');
    const up = compose('up', '-d', '--pull', 'never'); if (up.code !== 0) throw new Error(up.out); await answers(); await owner(); await must('PUT', '/catalogue/key', { key: 'a-made-up-key-0123456789', region: 'US' });
    for (const p of [home, other]) await must('POST', '/library/folders', { path: `${p}/Movies`, kind: 'movie', tag: p === other ? 'kids' : null }); const folders = await must('GET', '/library/folders'), away = folders.find((f) => f.path === `${other}/Movies`).id;
    const room = folders.map((f) => { const [total, , free] = inside(`df -P -k "${f.path}" | tail -1`).split(/\s+/).slice(1).map((n) => n * 1024); return { path: f.path, movo: f.free, df: free, same: Math.abs(f.free - free) < 2e9 && Math.abs(f.total - total) < 2e9 }; }), gb = (n) => `${(n / 1e9).toFixed(0)} GB`;
    ok(room.length === 2 && room.every((r) => r.same), `movo and df say the same about the free space: ${room.map((r) => `${r.path} ${gb(r.movo)} and ${gb(r.df)}`).join(', ')}`);
    const signIn = { address: `${made}/sabnzbd`, user: null, password: null, key: '0123456789abcdef0123456789abcdef' }, tried = await must('POST', '/clients/sabnzbd/try', signIn); await must('PUT', '/clients/sabnzbd', { signIn, theirs: tried.theirs, ours: '/media/sab/finished/movo' });
    await must('POST', '/indexers', { site: 'newznab', name: 'Eastlight', address: `${made}/newznab/good`, key: 'invented', anyWay: false }); await must('POST', '/setup/done');

    /** The files, once movo has cleared up behind itself. When it never does, whatever is there. */
    const settled = async (n) => { let f; await until('movo has cleared up', () => (f = all()).length === n, 25).catch(() => {}); return f; };
    const all = () => inside('find /media /second -type f -not -path "/media/crowd/*"').split('\n').filter(Boolean).sort(), hash = (f) => inside(`sha256sum "${f}"`).split(' ')[0];
    const ready = async (id) => { let r; await until(`request ${id} is ready`, async () => { r = (await api('GET', `/requests/${id}`)).body?.request; return r?.state === 'ready' || r?.state === 'stuck' || r?.stuck; }, 60).catch(() => {}); return r?.state === 'ready' ? null : `it is ${r?.state}: ${JSON.stringify(r?.stuck ?? r?.says ?? '')}`; };
    const ask = async (titleId) => { const a = await must('POST', '/requests', { titleId, seasons: null, episodes: null, qualityId: 'small' }), bad = await ready(a.requestId); if (bad) throw new Error(`${titleId} never came, ${bad}`); };
    /** The film gets another number, by a clone and a restart, or by tight memory alone. In a volume it keeps its number, as it really does. */
    const again = async (film, quick) => {
      const was = number(film);
      if (kind === 'running') { renumber(`${at}/media`); await until('Linux sees the new number', () => number(film) !== was, 20); }
      else if (kind === 'memory') { if (!press(film, '/media/crowd')) throw new Error('Linux never forgot the film, so this round proves nothing.'); }
      else { docker(quick ? 'kill' : 'stop', 'movo'); if (kind === 'mac') renumber(`${at}/media`); docker('start', 'movo'); await answers(); }
      const now = number(film); if ((now === was) !== (kind === 'volume')) throw new Error(`The number was ${was} and is ${now}, so this round proves nothing.`); console.log(`      the number of the film: ${was}, then ${now}`);
    };

    await ask('m-101'); let films = await settled(1); const film = films.find((f) => f.startsWith(`${home}/Movies/`)); ok(films.length === 1 && film, `movo files a film, and it is the only file: ${films.join(', ')}`); const old = hash(film);
    if (kind === 'memory') crowd(`${at}/media/crowd`);
    await again(film);
    let b; const better = await until('there are other copies', async () => { b = (await api('GET', '/requests/title/m-101/better')).body; return b?.offers?.length ? b.offers[0] : null; }, 30).catch((e) => { throw new Error(`${e.message}. movo says ${JSON.stringify(b).slice(0, 900)}`); }); docker('cp', `movo:${film}`, `${at}/first.mkv`);
    mkdirSync(`${at}/media/sab/next`); writeFileSync(`${at}/media/sab/next/${better.name}.mkv`, Buffer.concat([readFileSync(`${at}/first.mkv`), randomBytes(5000)])); const fresh = hash(`/media/sab/next/${better.name}.mkv`);
    const swap = await must('POST', '/requests/title/m-101/better', { offerId: better.id, season: null, kind: null }), bad = await ready(swap.requestId); films = await settled(1);
    ok(!bad && films.length === 1 && hash(films[0]) === fresh && fresh !== old, `a better version takes its place, and the old one is gone${bad ? `. ${bad}` : ''}${films.length === 1 ? '' : `. There are: ${films.join(', ')}`}`);

    const now = films.find((f) => f.startsWith(`${home}/Movies/`)); if (!now) throw new Error('No film is left to remove.'); await again(now); const seen = (await must('GET', '/titles/m-101')).files ?? [], gone = await api('DELETE', `/library/titles/m-101?files=${seen.length}&size=${seen.reduce((n, f) => n + f.size, 0)}`);
    const left = await settled(0), dirs = inside(`find ${home}/Movies -mindepth 1 -type d`); ok(gone.status === 200 && !left.length && !dirs, `the owner removes it, and nothing stays behind (${gone.status})${left.length || dirs ? `: ${[...left, dirs].filter(Boolean).join(', ')}` : ''}`);
    inside('find /media/Movies /second/Movies /media/sab/finished/movo -mindepth 1 -delete');

    if (kind === 'mac' || kind === 'volume') {
      await ask('m-107'); const second = (await settled(1)).find((f) => f.startsWith(`${home}/Movies/`)), was = hash(second), moved = await must('POST', '/downloads/m-107/fix', { titleId: null, tags: null, folderId: away }), there = all().find((f) => f.startsWith(`${other}/Movies/`)); if (!there) throw new Error(`It wasn't moved: ${JSON.stringify(moved)}, ${all().join(', ')}`);
      const t = Date.now(); docker('kill', 'movo'); if (kind === 'mac') renumber(`${at}/media`); docker('start', 'movo'); await answers(); const back = await api('POST', '/downloads/undo', { ids: moved.undo }); films = await settled(1);
      ok(back.status === 200 && films.length === 1 && films[0] === second && hash(second) === was, `the owner moves a film, movo dies, and Undo ${((Date.now() - t) / 1000).toFixed(1)} s later brings it back whole (${back.status}${back.status === 200 ? '' : `, ${JSON.stringify(back.body)}`})${films.length === 1 && films[0] === second ? '' : `. There are: ${films.join(', ')}`}`);
    }
    const log = docker('logs', 'movo').out.split('\n').filter((l) => /^(fail|crit)|Unhandled/.test(l)); ok(!log.length, `nothing went wrong in movo's log${log.length ? `: ${log.slice(0, 3).join(' | ')}` : ''}`);
  } catch (e) { count.failed++; console.log(`FAIL  ${e.message}`); console.log(docker('logs', '--tail', '15', 'movo').out); } finally { compose('down', '-v'); docker('volume', 'rm', volume); }
}
fake.kill(); clear(`${at}/media`);
console.log(count.failed ? `\n${count.failed} failed` : '\nAll fine'); process.exit(count.failed ? 1 : 0);
