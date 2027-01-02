import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import eas from '../eas.json';
import app from './app.json';
import { buildNumber } from './number';
import { differs, stage, upload, wrong } from './upload';

/*
 * Has one of the four apps for the stores made on Expo's computers.
 *   bun store/send.ts iphone                     shows what would go along. Nothing leaves this computer
 *   bun store/send.ts iphone --papers            has Apple's papers made for it: the app id, the certificate and the profile. Somebody signs in at Apple for that
 *   bun store/send.ts iphone --send              hands it over and has the app made. Nothing goes to a store
 *   bun store/send.ts iphone --send --alone      the same where nobody can answer questions. It doesn't wait for the app, and it uses only papers that are there already
 *   bun store/send.ts iphone --submit <build>    gives a finished app to Apple or Google, after store/look.ts has looked into it
 * It needs Node 22.13 or later, and somebody who is signed in at Expo.
 */
export const APPS = { iphone: { tv: false, on: 'ios' }, appletv: { tv: true, on: 'ios' }, android: { tv: false, on: 'android' }, androidtv: { tv: true, on: 'android' } } as const;
const here = join(import.meta.dirname, '..');

/** Where an app is put together. A Mac has two names for this folder, and Expo finds the app only when it hears the same one that the program stands in */
export const place = () => join(realpathSync(tmpdir()), 'movo-store');

/** Nothing that is set in this window may change which app it becomes. Expo's program would listen to EXPO_TV even for a phone */
export function around(env: Partial<NodeJS.ProcessEnv>, which: keyof typeof APPS, root?: string) {
  const { EXPO_TV: _, APP_VARIANT: __, MOVO_BUILD: ___, MOVO_EXPO: ____, MOVO_SHELF: _____, ...rest } = env;
  return { ...rest, DISABLE_EAS_ANALYTICS: '1', EAS_NO_VCS: '1', ...(root && { EAS_PROJECT_ROOT: root }), ...(!root && which === 'appletv' && { MOVO_EXPO: 'appletv' }) };
}

if (import.meta.main) {
  const [which, what, build] = process.argv.slice(2), one = APPS[which as keyof typeof APPS];
  const stop = (why: string): never => { console.error(why); process.exit(1); };
  if (!one || (what && what !== '--papers' && what !== '--send' && what !== '--submit')) stop(`Say which one: bun store/send.ts ${Object.keys(APPS).join(' | ')} [--papers | --send [--alone] | --submit <build>]`);
  const name = which as keyof typeof APPS;
  const expo = (at: string, root: string | undefined, ...args: string[]) => { if (spawnSync('bunx', [`eas-cli@${eas.cli.version}`, ...args], { cwd: at, stdio: 'inherit', env: around(process.env, name, root) as unknown as NodeJS.ProcessEnv }).status) stop('It ended here, and nothing after this was done.'); };
  const ready = () => {
    const [big = 0, small = 0] = execFileSync('node', ['--version'], { encoding: 'utf8' }).slice(1).split('.').map(Number);
    if (big < 22 || (big === 22 && small < 13)) stop('Expo needs Node 22.13 or later, and this window has an older one.');
    if (!app.expo[name === 'appletv' ? 'appletv' : 'movo']) stop('There is no project at Expo for this app yet. Its number belongs into store/app.json.');
  };

  if (what === '--submit') {
    if (!build) stop('Say which build, with the id that Expo gave it.');
    ready();
    // Without the last one, Expo's program makes a group of testers at Apple by itself
    expo(here, undefined, 'submit', '--platform', one.on, '--profile', name, '--id', build!, ...(one.on === 'ios' ? ['--no-auto-testflight-setup'] : []));
    process.exit(0);
  }

  const { files, strange } = upload(here), no = [...strange.map((f) => `${f}: nobody has said whether this goes along`), ...wrong(here, files)];
  if (what !== '--papers') for (const f of files) console.log(`${String(statSync(join(here, f)).size).padStart(9)}  ${f}`);
  console.log(`${files.length} files, ${(files.reduce((n, f) => n + statSync(join(here, f)).size, 0) / 1e6).toFixed(1)} MB`);
  if (no.length) stop(`\nNothing was handed over:\n  ${no.join('\n  ')}`);
  if (!what) process.exit(0);

  ready();
  const number = buildNumber(one.tv), dir = place(), to = join(dir, `${name}-${number}`), took = `${to}-took`;
  mkdirSync(dir, { recursive: true });
  try {
    stage(here, to, files, number);
    if (what === '--papers') expo(to, to, 'credentials:configure-build', '--platform', one.on, '--profile', name);
    else {
      // The same step as in the real thing, but only into a folder: what comes out is exactly what would go along
      expo(to, to, 'build:inspect', '--platform', one.on, '--profile', name, '--stage', 'archive', '--output', took);
      const not = differs(readdirSync(took, { recursive: true, encoding: 'utf8' }).filter((f) => !statSync(join(took, f)).isDirectory()), files);
      if (not.length) stop(`\nNothing was handed over, because Expo's program would take something else:\n  ${not.join('\n  ')}`);
      console.log(`\nBuild ${number} of ${name} is handed over now.`);
      expo(to, to, 'build', '--platform', one.on, '--profile', name, ...(build === '--alone' ? ['--non-interactive', '--no-wait', '--freeze-credentials'] : []));
      console.log(`\nBefore it goes to a store: download it, and bun store/look.ts <the file>. Then bun store/send.ts ${name} --submit <build>`);
    }
  } finally { rmSync(to, { recursive: true, force: true }); rmSync(took, { recursive: true, force: true }); }
}
