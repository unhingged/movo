import { copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { everyWord } from './not-in-a-store';

/*
 * What goes to Expo's computers when they make an app for the stores. bun store/send.ts shows the list.
 * Left alone, Expo's program takes the whole repository with its history. So it never sees this folder: what is on the list is copied into an empty one, and only that one is handed over.
 * The list is a rule. A file that it doesn't know is not left out in silence, it stops everything until somebody says here whether it goes along.
 */

/** Single files. Of store/ only the name and the version */
const ALONE = ['LICENSE', 'app.config.ts', 'babel.config.js', 'bun.lock', 'eas.json', 'index.ts', 'metro.config.js', 'package.json', 'react-native.config.js', 'store/app.json', 'tsconfig.json'];
/** Folders, and the kinds of files that belong there */
const FOLDERS: Record<string, string[]> = { assets: ['jpg', 'png', 'ttf', 'txt'], modules: ['gradle', 'json', 'kt', 'podspec', 'swift', 'ts'], patches: ['patch'], plugins: ['swift', 'ts'], src: ['ts', 'tsx', 'webp'] };
/** Stays here, and nobody has to think about it: what a build left behind, tests, the pages for tests, and the drawings that the faces were made from */
const STAYS = [/(^|\/)(build|\.gradle|\.cxx)(\/|$)/, /(^|\/)\.DS_Store$/, /\.test\.tsx?$/, /^src\/phone\/routes\/kit[^/]*\.tsx$/, /^src\/faces\/art\/[^/]+\.svg$/];
const HIGHEST_SIZE = 1_000_000;

export interface Upload { /** Goes along */ files: string[]; /** In one of the folders, but nobody has said what it is */ strange: string[] }
export function upload(root: string): Upload {
  const files: string[] = [], strange: string[] = [];
  const walk = (at: string, kinds: string[]) => {
    for (const f of readdirSync(join(root, at), { withFileTypes: true })) {
      const path = `${at}/${f.name}`;
      if (STAYS.some((r) => r.test(path))) continue;
      if (f.isDirectory() && !f.name.startsWith('.')) walk(path, kinds);
      // A link could lead out of the folder
      else if (f.isFile() && !f.name.startsWith('.') && kinds.includes(f.name.split('.').pop()!) && lstatSync(join(root, path)).size <= HIGHEST_SIZE) files.push(path);
      else strange.push(path);
    }
  };
  for (const f of ALONE) if (lstatSync(join(root, f)).isFile()) files.push(f); else strange.push(f);
  for (const [at, kinds] of Object.entries(FOLDERS)) walk(at, kinds);
  return { files: files.sort(), strange: strange.sort() };
}

/** Addresses that everybody may see. Any other one could be somebody's own server, and nobody has to know it here for it to be found */
const KNOWN = new Set(['github.com', 'lucide.dev', 'openfontlicense.org', 'developers.google.com', 'policies.google.com', 'www.apple.com', 'www.opensubtitles.com', 'www.youtube.com', 'www.youtube-nocookie.com', 'example.com', 'movo.local', '192.168.1.20', '127.0.0.1', '0.0.0.0']);
const known = (host: string) => KNOWN.has(host) || host.endsWith('.example') || host.startsWith('com.unhingged.movo');
const PLACES = [
  /(?:https?|wss?):\/\/(?:[^\s/@'"`]*@)?([a-z0-9][a-z0-9.-]*)/gi,
  /(?<![\w.])((?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d))(?![\w.])/g,
  /[\w.+-]+@((?:[a-z][a-z0-9-]*\.)+[a-z]{2,})/gi,
  // Without https in front. Some endings are words in code as well, first.at or said.info, so those count only right behind a quotation mark
  /(?<![\w.@/$-])((?:[a-z0-9-]+\.)*[a-z0-9-]{4,}\.(?:com|net|ts\.net|org|io|dev|eu|hu|de|uk|cloud|xyz|site|online))(?![\w.(-])/g,
  /(?<=['"`])((?:[a-z0-9-]+\.)+(?:at|app|com|home|info|internal|lan|link|local|me|net|tv))(?![\w.(-])/g,
];
const KEYS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*(PRIVATE KEY|CERTIFICATE)-----/, 'a key'], [/"private_key"|"keystorePassword"|"certificatePassword"/, 'a key'],
  [/\b(ghp|gho|github_pat|sk|xox[bp])[_-][A-Za-z0-9_-]{16,}|\bAIza[\w-]{35}|\beyJ[\w-]{10,}\.eyJ/, 'a key'], [/(?<![\w/+=-])[0-9a-f]{32}(?![\w/+=-])/, 'something like a key for TMDB'],
  [/\b[0-9A-F]{8}-[0-9A-F]{16}\b/, 'the number of a device'], [/DEVELOPMENT_TEAM\W{1,4}[A-Z0-9]{10}\b/, 'the number of a team'],
];
const git = (what: string) => { try { return execFileSync('git', ['config', what], { encoding: 'utf8' }).trim(); } catch { return ''; } };
/** Whoever sits at this computer. Nothing of it stands in the project, so it is asked for each time. A computer without anybody's name says "unknown" */
const whose = () => [`${homedir()}/`, userInfo().username, git('user.name'), git('user.email')].filter((w) => w.length > 6 && w !== 'unknown');

/** What must not go along although the kind of file is right, one line for each. `words` is the made-up data of the tests */
export function wrong(root: string, files: string[], words = everyWord().filter((w) => w.is === 'made-up data').map((w) => w.word), me = whose()): string[] {
  return files.flatMap((f) => {
    const raw = readFileSync(join(root, f)), text = raw.toString('utf8'), is = (what: string) => `${f}: ${what}`;
    const all = [...me.filter((w) => raw.includes(w)).map(() => is('the name of whoever sits here')), ...words.filter((w) => raw.includes(w)).map((w) => is(`made-up data, "${w}"`))];
    if (raw.includes(0)) return all;
    const places = new Set(PLACES.flatMap((r) => [...text.matchAll(r)].map((m) => m[1]!.toLowerCase().replace(/\.+$/, ''))).filter((h) => h.includes('.') && !known(h)));
    return [...all, ...KEYS.filter(([r]) => r.test(text)).map(([, what]) => is(what)), ...[...places].map((h) => is(`an address nobody knows here, ${h}`))];
  });
}

/** Copies what goes along into an empty folder, with the number of this build. It stands in eas.json there, because nothing else of this computer reaches Expo's. */
export function stage(root: string, to: string, files: string[], build: number) {
  mkdirSync(to);
  for (const f of files) { mkdirSync(dirname(join(to, f)), { recursive: true }); copyFileSync(join(root, f), join(to, f)); }
  const eas = JSON.parse(readFileSync(join(root, 'eas.json'), 'utf8'));
  eas.build.store.env.MOVO_BUILD = String(build);
  writeFileSync(join(to, 'eas.json'), `${JSON.stringify(eas, null, 2)}\n`);
  // Expo's program reads the settings here first, and tools like to leave something behind while they do. This keeps that out
  writeFileSync(join(to, '.easignore'), ['/*', '!/.easignore', ...new Set(files.map((f) => `!/${f.split('/')[0]}`))].join('\n') + '\n');
  symlinkSync(join(root, 'node_modules'), join(to, 'node_modules'));
}

/** What Expo's program took, against what is on the list. One line for each difference */
export function differs(took: string[], files: string[]): string[] {
  const may = new Set([...files, '.easignore']), has = new Set(took);
  return [...took.filter((f) => !may.has(f)).map((f) => `goes along, and is not on the list: ${f}`), ...[...may].filter((f) => !has.has(f)).map((f) => `is on the list, and doesn't go along: ${f}`)];
}
