// The key and the files of a release, with a throw-away key in a folder of the system's. Nothing is sent anywhere, and movo's own folder stays as it is.
//   node install/test/release.check.mjs       Needs openssl. A few seconds
import { spawnSync } from 'node:child_process';
import { createPublicKey, verify } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url)), box = realpathSync(mkdtempSync(join(tmpdir(), 'movo-release-'))), before = readdirSync(`${root}install/release`).join();
let failed = 0; const ok = (good, what) => { if (!good) failed++; console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}`); };
const sh = (script, args, env = {}) => { const r = spawnSync('sh', [`${root}install/release/${script}`, ...args], { encoding: 'utf8', env: { ...process.env, MOVO_PUB: join(box, 'movo.pub'), ...env } }); return { bad: r.status !== 0, out: r.stdout + r.stderr }; };
const mode = (f) => (statSync(f).mode & 0o777).toString(8), key = join(box, 'safe', 'deep', 'movo.key'), pub = join(box, 'movo.pub');

// ---------- The key ----------
let r = sh('new-key.sh', []); ok(r.bad && r.out.includes('Say where'), 'without a place it says what it needs');
r = sh('new-key.sh', [join(root, 'install', 'movo.key')]); ok(r.bad && r.out.includes('goes to GitHub') && !existsSync(join(root, 'install', 'movo.key')), 'never inside movo\'s own folder');
symlinkSync(join(root, 'install'), join(box, 'link')); r = sh('new-key.sh', [join(box, 'link', 'movo.key')]); ok(r.bad && r.out.includes('goes to GitHub') && !existsSync(join(root, 'install', 'movo.key')), 'nor through a link that leads there');
r = sh('new-key.sh', [box]); ok(r.bad && r.out.includes('is a folder') && !existsSync(pub), 'a folder isn\'t a name');
r = sh('new-key.sh', [key]); ok(!r.bad && existsSync(key) && existsSync(pub), 'a new key, in a folder that wasn\'t there');
ok(mode(key) === '600' && mode(join(box, 'safe')) === '700' && mode(pub) === '644', `only this account may read the private half: ${mode(key)}, ${mode(pub)}`);
ok(!r.out.includes(readFileSync(key, 'utf8').split('\n')[1]) && !readFileSync(pub, 'utf8').includes('PRIVATE'), 'the private half is neither in the window nor in movo.pub');
ok(readdirSync(join(box, 'safe', 'deep')).join() === 'movo.key', 'nothing else is left next to it');
const [k, p] = [readFileSync(key, 'utf8'), readFileSync(pub, 'utf8')], same = () => readFileSync(key, 'utf8') === k && readFileSync(pub, 'utf8') === p;
r = sh('new-key.sh', [key]); ok(r.bad && r.out.includes('already there') && same(), 'the same place again changes nothing');
r = sh('new-key.sh', [join(box, 'other.key')]); ok(r.bad && r.out.includes('has a key already') && same() && !existsSync(join(box, 'other.key')), 'another place doesn\'t take the place of movo.pub');

// ---------- A release for Docker ----------
let n = 0;
const news = (text) => { const f = join(box, `news-${n++}.txt`); writeFileSync(f, text); return f; }, out = join(box, 'out'), make = (...a) => sh('make.sh', a, { MOVO_KEY: key });
const began = Date.now(); r = make('0.2.0', out, news('Starts faster with a "large" library\r\n\n\tC:\\movo works too\n'), 'docker');
ok(!r.bad && readdirSync(out).sort().join() === '.movo-release,release.json,release.json.sig', `two files and nothing else, in ${Date.now() - began} ms ${r.bad ? r.out : ''}`);
const says = readFileSync(join(out, 'release.json')), of = JSON.parse(says); ok(of.version === '0.2.0' && JSON.stringify(of.files) === '{}' && JSON.stringify(of.news) === JSON.stringify(['Starts faster with a "large" library', 'C:\\movo works too']), `it says ${JSON.stringify(of)}`);
const signed = (bytes) => verify('sha256', bytes, createPublicKey(p), readFileSync(join(out, 'release.json.sig'))); ok(signed(says) && !signed(Buffer.from(says.toString().replace('0.2.0', '9.2.0'))), 'signed with the key, and one changed number breaks it');
r = make('0.2.1', out, news('Something new\n'), 'docker'); ok(!r.bad && JSON.parse(readFileSync(join(out, 'release.json'))).version === '0.2.1', 'the same folder again takes the new one');
for (const [what, say, ...a] of [['a version with a v', "isn't a version", 'v0.2.0', out, news('x\n'), 'docker'], ['seven lines', 'one to six lines', '0.2.0', out, news('x\n'.repeat(7)), 'docker'], ['a line that is too long', 'at most 120', '0.2.0', out, news('x'.repeat(121)), 'docker'], ['no line', 'one to six lines', '0.2.0', out, news('\n\n'), 'docker'], ['no file with news', 'There is no', '0.2.0', out, join(box, 'none.txt'), 'docker'], ['Docker together with Windows', 'by itself', '0.2.0', out, news('x\n'), 'docker', 'win-x64']]) {
  r = make(...a); ok(r.bad && r.out.includes(say) && JSON.parse(readFileSync(join(out, 'release.json'))).version === '0.2.1', `no release with ${what}`);
}
mkdirSync(join(box, 'full')); writeFileSync(join(box, 'full', 'mine'), 'x'); r = make('0.2.0', join(box, 'full'), news('x\n'), 'docker'); ok(r.bad && readdirSync(join(box, 'full')).join() === 'mine', 'nothing in a folder with other files');
r = sh('new-key.sh', [join(box, 'other.key')], { MOVO_PUB: join(box, 'other.pub') }); r = sh('make.sh', ['0.2.0', out, news('x\n'), 'docker'], { MOVO_KEY: join(box, 'other.key') }); ok(r.bad && r.out.includes("doesn't belong to"), 'nor with a key that isn\'t movo\'s');

ok(readdirSync(`${root}install/release`).join() === before, 'movo\'s own folder is as it was');
console.log(failed ? `\n${failed} failed` : '\nAll fine'); process.exit(failed ? 1 : 0);
