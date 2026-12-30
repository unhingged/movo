// The only place in these tests that deletes anything. Somebody will run a test with the folder that has their films in it, and then the films have to be there afterwards.
//   own('docker')      makes a new folder inside the given one, with a name that nobody has, and a marker file in it. At the end it goes away. When something failed, it stays and the test says where.
//   shared('built')    a folder that stays, so the next run is faster: movo-test-built. Nothing in it is ever deleted.
//   clear(path)        deletes something, but only in a folder that this very run has made, and only while its marker is there.
// And what all of them share:
//   image, ours        the name of movo's image, and the same with its version. Another name in MOVO_IMAGE, and nobody's image is built over.
//   await onlyOne()    they all use the port 6707 and a container called movo. When another test runs already, this one stops before it touches anything.
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';

const MARK = '.movo-test', run = randomUUID(), made = new Set(), project = realpathSync.native(fileURLToPath(new URL('../..', import.meta.url)));
const stop = (why) => { throw new Error(`${why} Nothing was deleted.`); }, here = (p) => lstatSync(p, { throwIfNoEntry: false }), holds = (folder, p) => p === folder || p.startsWith(folder.endsWith(sep) ? folder : folder + sep);
const marked = (folder) => { try { return readFileSync(join(folder, MARK), 'utf8').trim(); } catch { return null; } };

/** The folder that was given, or a clear no: never the whole disk, the home folder or this project, nor anything above them. */
const given = (folder) => {
  if (!folder) stop(`Say which folder this test may work in: node ${process.argv[1]} <folder>. It makes a folder of its own there.`);
  mkdirSync(resolve(folder), { recursive: true }); const real = realpathSync.native(resolve(folder));
  for (const [p, what] of [[realpathSync.native(homedir()), 'your home folder'], [project, 'the folder of this project']]) if (holds(real, p)) stop(`${real} is ${real === p ? what : `above ${what}`}. Give this test another folder.`);
  if (holds(project, real)) stop(`${real} is in the folder of this project. Give this test another folder.`); return real;
};

export const own = (name, folder = process.argv[2]) => { const p = mkdtempSync(join(given(folder), `movo-test-${name}-`)); writeFileSync(join(p, MARK), `${run}\n`); made.add(p); return p; };
export const shared = (name, folder = process.argv[2]) => {
  const p = join(given(folder), `movo-test-${name}`); if (!here(p)) { mkdirSync(p); writeFileSync(join(p, MARK), 'stays\n'); } else if (here(p).isSymbolicLink() || marked(p) !== 'stays') stop(`${p} is there already, and no test of movo made it.`); return p;
};

/** Is this in a folder that this run has made? The way there is followed first, so a link can't lead out. */
export const mine = (path) => {
  const full = resolve(path); if (!here(dirname(full))) return null; const real = join(realpathSync.native(dirname(full)), basename(full)), home = [...made].find((m) => holds(m, real));
  if (!home) stop(`${full} isn't in a folder that this test has made.`); if (marked(home) !== run) stop(`${home} has lost its marker ${MARK}, so it may belong to somebody else now.`); return { real, home };
};
export const clear = (path) => {
  const it = mine(path); if (!it || !here(it.real)) return; if (it.real !== it.home) return rmSync(it.real, { recursive: true, force: true });
  for (const e of readdirSync(it.home)) if (e !== MARK) rmSync(join(it.home, e), { recursive: true, force: true }); // the folder and its marker stay
};

export const image = process.env.MOVO_IMAGE || 'movo-install-test', ours = `${image}:0.1.0`;
/** Holds the port 6708 as long as this program runs, also when it dies. Nothing is ever sent there. */
export const onlyOne = () => new Promise((go) => {
  const held = createServer((c) => c.destroy()).once('error', () => { console.log('Another of these tests is running, and they share the port 6707 and the container called movo. Start this one when that one has finished.'); process.exit(2); });
  held.listen(6708, '127.0.0.1', () => { held.unref(); go(); });
});

process.on('exit', (code) => {
  for (const p of made) if ((code || process.env.MOVO_LEAVE) && readdirSync(p).length > 1) console.log(`What this test made is still there: ${p}`);
    else try { clear(p); rmSync(join(p, MARK)); rmSync(p, { recursive: true }); } catch (e) { console.log(`${p} is still there: ${e.message}`); }
});
