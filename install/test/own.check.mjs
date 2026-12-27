// The guard of own.mjs, tried with folders that hold something: node install/test/own.check.mjs. Two seconds, needs nothing.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), root = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, ''), box = mkdtempSync(join(tmpdir(), 'movo-own-')), films = join(box, 'films'), film = join(films, 'Movies', 'A film.mkv');
let failed = 0; const ok = (good, what) => { if (!good) failed++; console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}`); };
/** A test of one line, with this folder as its argument, exactly as somebody starts one. */
const test = (line, folder, env = {}) => { const r = spawnSync(process.execPath, ['--input-type=module', '-e', `process.argv.splice(1, 0, 'test'); const { own, shared, clear, mine } = await import(${JSON.stringify(`${here}own.mjs`)}); const { mkdirSync, writeFileSync, rmSync, symlinkSync, readdirSync } = await import('node:fs'); ${line}`, ...(folder === undefined ? [] : [folder])], { encoding: 'utf8', env: { ...process.env, MOVO_LEAVE: '', ...env } }); return { code: r.status, out: r.stdout + r.stderr }; };
const there = () => existsSync(film) && readFileSync(film, 'utf8') === 'a film' && existsSync(join(films, 'note.txt')), left = () => readdirSync(films).sort().join();
mkdirSync(dirname(film), { recursive: true }); writeFileSync(film, 'a film'); writeFileSync(join(films, 'note.txt'), 'mine'); mkdirSync(join(films, 'docker')); mkdirSync(join(films, 'media')); writeFileSync(join(films, 'media', 'old.mkv'), 'x'); const before = left();
try {
  let r = test("const at = own('docker'); mkdirSync(`${at}/media`); writeFileSync(`${at}/media/x`, 'x'); clear(`${at}/media`); clear(at); mkdirSync(`${at}/media`);", films); ok(r.code === 0 && there() && left() === before && existsSync(join(films, 'media', 'old.mkv')), `a test in a folder with films leaves every one of them, and nothing of its own ${r.out}`);
  r = test("const at = own('docker'); writeFileSync(`${at}/log`, 'x'); process.exit(1);", films); const kept = readdirSync(films).filter((f) => f.startsWith('movo-test-docker-')); ok(kept.length === 1 && r.out.includes(kept[0]) && there(), 'after a failure its folder stays, and it says where'); for (const k of kept) rmSync(join(films, k), { recursive: true });
  for (const [what, line] of [['the given folder', 'clear(process.argv[2])'], ['a folder next to its own', 'clear(`${process.argv[2]}/media`)'], ['a way out with dots', 'clear(`${at}/../Movies`)'], ['a link that leads out', "symlinkSync(process.argv[2], `${at}/way`); clear(`${at}/way/Movies`)"], ['the folder of an earlier run', "mkdirSync(`${process.argv[2]}/movo-test-docker-old`, { recursive: true }); writeFileSync(`${process.argv[2]}/movo-test-docker-old/.movo-test`, 'x'); clear(`${process.argv[2]}/movo-test-docker-old`)"], ['its own folder without the marker', 'rmSync(`${at}/.movo-test`); clear(at)']]) {
    r = test(`const at = own('docker'); ${line};`, films); ok(r.code !== 0 && r.out.includes('Nothing was deleted.') && there() && existsSync(join(films, 'media', 'old.mkv')), `it won't delete ${what}: ${r.out.match(/Error: (.*)/)?.[1].replaceAll(box, '…')}`);
  }
  r = test("const at = own('docker'); symlinkSync(`${process.argv[2]}/Movies`, `${at}/way`); clear(at);", films); ok(r.code === 0 && there(), 'a link in its folder goes, what it leads to stays');
  for (const [what, folder] of [['the whole disk', '/'], ['the home folder', homedir()], ['the folder above it', dirname(homedir())], ['this project', root], ['the folder above it', dirname(root)], ['a folder in it', join(root, 'install')], ['no folder', undefined]]) { r = test("own('docker')", folder); ok(r.code !== 0 && r.out.includes('Nothing was deleted.') && !(folder && readdirSync(folder).some((f) => f.startsWith('movo-test-docker-'))), `it doesn't work in ${what}: ${r.out.match(/Error: (.*)/)?.[1].replaceAll(homedir(), '~').slice(0, 110)}`); }
  symlinkSync(root, join(box, 'link')); r = test("own('docker')", join(box, 'link')); ok(r.code !== 0, 'nor in this project behind a link');
  r = test("shared('built')", films); ok(r.code === 0 && existsSync(join(films, 'movo-test-built')), 'a folder that stays is made once'); r = test("shared('built')", films); ok(r.code === 0, 'and taken again'); mkdirSync(join(films, 'movo-test-film')); r = test("shared('film')", films); ok(r.code !== 0 && r.out.includes('no test of movo made it'), 'but not when somebody else made it');

  // Nothing goes past the guard: only own.mjs may delete, and only the containers and volumes of the tests
  const tests = readdirSync(here).filter((f) => /\.(mjs|py|sh)$/.test(f) && !/^own\./.test(f)), past = tests.filter((f) => /\b(rmSync|rmdirSync|unlinkSync|rmdir|unlink|rmtree)\b|rm\(|process\.argv\[2\]/.test(readFileSync(join(here, f), 'utf8'))); ok(tests.length >= 10 && !past.length, `none of the ${tests.length} files deletes by itself or takes the given folder ${past.join(', ')}`);

  const key = join(box, 'key'), pub = join(box, 'pub'), make = (...a) => spawnSync('sh', [`${root}/install/release/make.sh`, ...a], { encoding: 'utf8', env: { ...process.env, MOVO_KEY: key, MOVO_PUB: pub, MOVO_NO_WEB: '1' } }); execFileSync('sh', [`${root}/install/release/new-key.sh`, key], { env: { ...process.env, MOVO_PUB: pub }, stdio: 'ignore' }); mkdirSync(join(films, 'osx-arm64')); writeFileSync(join(films, 'osx-arm64', 'mine'), 'x');
  let m = make('0.2.0', films, join(films, 'note.txt'), 'osx-arm64'); ok(m.status !== 0 && there() && existsSync(join(films, 'osx-arm64', 'mine')), `make.sh deletes nothing in a folder with films: ${m.stdout.trim().replace(/^.*? isn't/, "it isn't")}`);
  m = make('0.2.0', films, join(films, 'note.txt'), 'Movies'); ok(m.status !== 0 && there(), `nor a folder somebody names: ${m.stdout.trim()}`);
} finally { rmSync(box, { recursive: true, force: true }); }
console.log(failed ? `\n${failed} failed` : '\nAll fine'); process.exit(failed ? 1 : 0);
