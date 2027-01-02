import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import app from './app.json';
import { APPS } from './send';

/*
 * A tag has apps made at Expo (.eas/workflows): ios/0.8.0, tvos/0.8.0, android/0.8.0, androidtv/0.8.0, or apps/0.8.0 for all four.
 * iPhone and iPad are one app, so they share a tag. The number is the version in store/app.json. Whoever needs the same version once more writes ios/0.8.0-2.
 */
type App = keyof typeof APPS;
export const TAGS: Record<string, App[]> = { ios: ['iphone'], tvos: ['appletv'], android: ['android'], androidtv: ['androidtv'], apps: Object.keys(APPS) as App[] };

/** The apps a tag stands for, or a sentence that says what is wrong with it */
export function told(tag: string, version = app.version): App[] | string {
  const [, which = '', number] = /^([a-z]+)\/(\d+\.\d+\.\d+)(?:-[1-9]\d*)?$/i.exec(tag) ?? [], apps = Object.hasOwn(TAGS, which.toLowerCase()) ? TAGS[which.toLowerCase()] : undefined;
  if (!apps) return `"${tag}" is no tag for an app. They look like this: ${Object.keys(TAGS).map((t) => `${t}/${version}`).join(', ')}.`;
  return number === version ? apps : `The tag says ${number}, and store/app.json says ${version}. Change the one that is wrong.`;
}

/** Whether a commit is on main. It asks for the history alone, without a single file, because Expo's copy of the repository has only the newest commit */
export function onMain(commit: string, from = 'https://github.com/unhingged/movo.git'): boolean {
  const dir = mkdtempSync(join(tmpdir(), 'movo-tag-')), git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args], { stdio: 'ignore' });
  try {
    git('init', '--bare'); git('fetch', '--filter=tree:0', from, 'main');
    try { git('merge-base', '--is-ancestor', commit, 'FETCH_HEAD'); return true; } catch { return false; }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** bun store/tag.ts <tag> [<commit>]: says which apps to make, and ends with an error when the tag is wrong or its commit isn't on main */
if (import.meta.main) {
  const [tag = '', commit] = process.argv.slice(2), apps = told(tag), stop = (why: string) => { console.error(why); process.exit(1); };
  if (typeof apps === 'string') stop(apps);
  if (commit && !onMain(commit)) stop('This tag is not on main. Merge first, then tag.');
  console.log(JSON.stringify(apps));
}
