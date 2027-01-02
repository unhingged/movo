import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { filesOf, forTests, look, say } from './look';
import { everyWord } from './not-in-a-store';
import { buildNumber } from './number';

/*
 * Makes the code of all four apps the way a store would get it, and looks into it: bun run test:store [phone-ios phone-android tv-ios tv-android]
 * Before that it makes the code of the development app, where everything on the list has to be found. Otherwise a list that finds nothing would look like a clean app.
 * It needs no Xcode and no Android, only some minutes.
 */

const here = join(import.meta.dirname, '..'), out = mkdtempSync(join(tmpdir(), 'movo-store-')), ALL = ['phone-ios', 'phone-android', 'tv-ios', 'tv-android'];

function make(which: string, store: boolean) {
  const [kind, os] = which.split('-') as [string, string], tv = kind === 'tv', { EXPO_TV: _, APP_VARIANT: __, MOVO_BUILD: ___, ...env } = process.env, name = join(out, `${store ? 'store' : 'dev'}-${which}`);
  const done = spawnSync(process.env.NODE_BINARY ?? 'node', [join(here, 'node_modules/expo/bin/cli'), 'export:embed', '--platform', os, '--entry-file', 'index.ts', '--dev', String(!store), '--minify', String(store), '--bundle-output', `${name}.js`, '--sourcemap-output', `${name}.map`, '--max-workers', process.env.JOBS ?? '4'], {
    cwd: here, encoding: 'utf8', maxBuffer: 1 << 28,
    env: { ...env, CI: '1', EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1', NODE_ENV: store ? 'production' : 'development', ...(tv && { EXPO_TV: '1' }), ...(store ? { MOVO_BUILD: String(buildNumber(tv)) } : { APP_VARIANT: 'development' }) },
  });
  if (done.status !== 0) throw new Error(`The code for ${which} could not be made:\n${done.stderr || done.stdout || done.error}`);
  return { path: `${name}.js`, files: filesOf(readFileSync(`${name}.map`, 'utf8')) };
}

let bad = 0;
const wrong = (text: string) => { bad++; console.error(text); };
try {
  const some = process.argv.slice(2), which = some.length ? some : ALL;
  if (which.some((w) => !ALL.includes(w))) throw new Error(`Only these: ${ALL.join(', ')}`);

  const words = everyWord().filter((w) => w.from?.startsWith('src/')), seen = new Set<string>();
  for (const w of ['phone-ios', 'tv-ios']) {
    const { path, files } = make(w, false);
    for (const f of look(path, words)) seen.add(f.word);
    if (w === 'phone-ios' && !files.some(forTests)) wrong('The map of the development app names none of its test pages, so nobody would notice them in the other');
  }
  const blind = words.filter((w) => !seen.has(w.word));
  if (blind.length) wrong(`Not even in the development app, so nobody would notice them in the other:\n${blind.map((w) => `  "${w.word}", from ${w.from}`).join('\n')}`);
  else console.log(`The development app has all ${words.length} of them, so they can be found`);

  for (const w of which) {
    const { path, files } = make(w, true), found = look(path), tests = files.filter(forTests);
    if (!files.some((f) => f.includes(`/src/${w.split('-')[0]}/routes/`))) wrong(`${w}: none of its own pages are in there, so this is not the app that was meant`);
    if (found.length) wrong(`${w} must not go to a store:\n${say(found)}`);
    if (tests.length) wrong(`${w} has files that are only for tests:\n${tests.map((f) => `  ${f}`).join('\n')}`);
    if (!found.length && !tests.length) console.log(`${w}: ${files.length} files, and nothing that doesn't belong there`);
  }
} finally { rmSync(out, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
