import { afterAll, describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize } from 'node:path';
import type { ExpoConfig } from 'expo/config';
import eas from '../eas.json';
import app from './app.json';
import { around, APPS, place } from './send';
import { differs, stage, upload, wrong } from './upload';

const here = join(import.meta.dirname, '..'), dir = mkdtempSync(join(tmpdir(), 'movo-upload-test-')), { files, strange } = upload(here);
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const profile = (name: string) => ({ ...eas.build.store.env, ...(eas.build[name as keyof typeof eas.build] as { env?: Record<string, string> }).env });
const config = (env: Record<string, string>) => {
  const { EXPO_TV: _, APP_VARIANT: __, MOVO_BUILD: ___, MOVO_EXPO: ____, ...rest } = process.env;
  return JSON.parse(execFileSync('bun', ['-e', "import c from './app.config.ts'; console.log(JSON.stringify(c))"], { cwd: here, encoding: 'utf8', env: { ...rest, ...env }, stdio: ['ignore', 'pipe', 'ignore'] })) as ExpoConfig;
};

describe('What goes to the computers that make the apps', () => {
  test('is only what the rule names, and nobody has to ask about a file', () => expect(strange).toEqual([]));
  test('has no key, no made-up data, no address that nobody knows and nobody\'s name in it', () => expect(wrong(here, files)).toEqual([]));
  test('stays small', () => expect(files.reduce((n, f) => n + statSync(join(here, f)).size, 0)).toBeLessThan(10_000_000));
  test('has nothing of tests, notes, scripts, native projects and builds', () => {
    expect(files.filter((f) => /\.test\.|^(tests|scripts|ios|android|node_modules|\.)|README|\.md$|(^|\/)build\/|routes\/kit/.test(f))).toEqual([]);
    expect(files.filter((f) => f.startsWith('store/'))).toEqual(['store/app.json']);
  });
  test('is enough: everything the code asks for goes along', () => {
    const has = new Set(files), ends = ['', ...['', '.tv', '.ios', '.android', '.ios.tv', '.android.tv', '.native'].flatMap((m) => ['.ts', '.tsx', '.js', '.json'].flatMap((e) => [`${m}${e}`, `/index${m}${e}`]))];
    const missing = files.filter((f) => /\.[jt]sx?$/.test(f)).flatMap((f) => new Bun.Transpiler({ loader: f.endsWith('x') ? 'tsx' : 'ts', tsconfig: { compilerOptions: { jsx: 'react' } } }).scanImports(readFileSync(join(here, f), 'utf8')).map((i) => i.path).filter((p) => /^(\.|@\/)/.test(p)).filter((p) => {
      const at = normalize(p.startsWith('@/') ? p.replace('@/', 'src/') : join(dirname(f), p));
      return !ends.some((e) => has.has(at + e));
    }).map((p) => `${f} asks for ${p}`));
    expect(missing).toEqual([]);
  });
  test('is enough for the settings of all four apps', () => {
    for (const name of Object.keys(APPS)) {
      const asks = [...JSON.stringify(config({ ...profile(name), MOVO_BUILD: '2' })).matchAll(/"\.\/([^"]+)"/g)].map((m) => m[1]!).filter((p) => p.includes('.'));
      expect(asks.length).toBeGreaterThan(5);
      expect(asks.filter((p) => !files.includes(p))).toEqual([]);
    }
  });
});

describe('The rule', () => {
  /** A small movo with what the rule wants to see, and with these files on top */
  const made = (name: string, more: Record<string, string>) => {
    const at = join(dir, name);
    for (const f of files.filter((x) => !x.includes('/') || x.startsWith('store/'))) { mkdirSync(dirname(join(at, f)), { recursive: true }); cpSync(join(here, f), join(at, f)); }
    for (const [f, text] of Object.entries({ 'assets/a.png': 'a', 'modules/a/index.ts': '', 'patches/a.patch': '', 'plugins/a/app.plugin.ts': '', 'src/a.ts': '', ...more })) { mkdirSync(dirname(join(at, f)), { recursive: true }); writeFileSync(join(at, f), text); }
    return at;
  };
  const clean = upload(made('clean', {})).files;
  test('leaves out what lies around, without a word', () => {
    const at = made('around', Object.fromEntries(['NOTES.md', '.env', 'AuthKey_ABC.p8', 'credentials.json', 'movo.p12', 'google-service-account.json', '.npmrc', 'ios/movo/Info.plist', 'android/app/build.gradle', '.native/app/movo.app/movo', '.expo/devices.json', 'scripts/home.sh', 'tests/people.yaml', 'store/new-key.sh', 'src/a.test.ts', 'src/phone/routes/kit.tsx', 'modules/a/android/build/a.json'].map((f) => [f, 'private'])));
    expect(upload(at)).toEqual({ files: clean, strange: [] });
  });
  test('stops at something in its folders that it doesn\'t know', () => {
    const all = ['src/notes.md', 'src/.env', 'assets/film.mkv', 'plugins/key.p8', 'modules/a/home.txt', 'src/.cache/a.ts'];
    expect(upload(made('strange', Object.fromEntries(all.map((f) => [f, 'x'])))).strange).toEqual(['assets/film.mkv', 'modules/a/home.txt', 'plugins/key.p8', 'src/.cache', 'src/.env', 'src/notes.md']);
  });
  test('stops at a link, because it could lead anywhere, and at something large', () => {
    const at = made('link', { 'src/large.ts': 'x'.repeat(1_000_001) });
    symlinkSync(dir, join(at, 'src/out')); symlinkSync(join(here, 'README.md'), join(at, 'src/out.ts'));
    expect(upload(at).strange).toEqual(['src/large.ts', 'src/out', 'src/out.ts']);
  });
  const says = (text: string) => wrong(made('says', { 'src/a.ts': text }), ['src/a.ts'], ['Salt Road'], ['/Users/somebody/', 'Some Body', 'somebody@example.com']);
  test('finds an address that nobody knows, however it is written', () => {
    for (const a of ['https://films.somebody.net/app', 'http://10.0.0.12:6686', "'films.somebody.me'", '// it answers at films.somebody.dev', 'wss://kim:secret@films.somebody.hu', '192.168.1.44', '"attic.local"', 'kim@somebody.org', "'movo.tail1234.ts.net'", '// kim has it at movo.tail1234.ts.net']) expect([a, says(a).length]).toEqual([a, 1]);
  });
  test('finds keys, a name, and what tests make up', () => {
    for (const a of ['-----BEGIN PRIVATE KEY-----', `const key = '${'0123456789abcdef'.repeat(2)}'`, `AIza${'x'.repeat(35)}`, 'DEVELOPMENT_TEAM: "AB12CD34EF"', '00001234-00112233AABBCCDD', '/Users/somebody/movo', '// Some Body', 'Salt Road']) expect([a, says(a).length]).toEqual([a, 1]);
  });
  test('says nothing about code', () => expect(says("const at = first.at, w = way.net, v = '1.2.3', p = 'https://patient.example/rss', home = 'http://192.168.1.20:6686'; // com.unhingged.movo.dev")).toEqual([]));
  test('notices when Expo\'s program takes more, or less', () => {
    expect(differs(['a.ts', '.easignore'], ['a.ts'])).toEqual([]);
    expect(differs(['a.ts', '.easignore', '.git/config'], ['a.ts', 'b.ts'])).toEqual(['goes along, and is not on the list: .git/config', 'is on the list, and doesn\'t go along: b.ts']);
  });
});

describe('The folder that is handed over', () => {
  test('has only one name, or Expo looks for the app in a place that is not there', () => {
    expect(dirname(place())).toBe(realpathSync(tmpdir()));
  });

  const to = join(dir, 'handed');
  stage(here, to, files, 1_054_082);
  test('has the files of the list, the number of the build, and nothing else', () => {
    const has = execFileSync('find', ['.', '-type', 'f'], { cwd: to, encoding: 'utf8' }).trim().split('\n').map((f) => f.slice(2));
    expect(differs(has, files)).toEqual([]);
    expect(JSON.parse(readFileSync(join(to, 'eas.json'), 'utf8')).build.store.env.MOVO_BUILD).toBe('1054082');
    expect('MOVO_BUILD' in eas.build.store.env).toBe(false);
  });
  test('cannot be made twice with the same number', () => expect(() => stage(here, to, files, 1_054_082)).toThrow());
});

describe('The file for Expo', () => {
  test('whoever starts Expo\'s program by hand gets no further than the settings', () => { for (const name of Object.keys(APPS)) expect(() => config(profile(name))).toThrow(); });
  test('every app becomes what its name says', () => {
    for (const [name, { tv }] of Object.entries(APPS)) {
      const c = config({ ...profile(name), MOVO_BUILD: tv ? '3' : '2' }), root = (c.plugins as [string, { root: string }][]).find((p) => p[0] === 'expo-router')![1].root;
      expect([name, root, c.ios?.bundleIdentifier, c.android?.package, c.slug]).toEqual([name, tv ? './src/tv/routes' : './src/phone/routes', 'com.unhingged.movo', 'com.unhingged.movo', name === 'appletv' ? 'movo-appletv' : 'movo']);
    }
  });
  test('nothing that is set in a window changes that', () => {
    const env = around({ EXPO_TV: '1', APP_VARIANT: 'development', MOVO_BUILD: '7', MOVO_EXPO: 'appletv', MOVO_SHELF: '0', PATH: '/bin' }, 'iphone', '/x');
    expect(env).toEqual({ PATH: '/bin', DISABLE_EAS_ANALYTICS: '1', EAS_NO_VCS: '1', EAS_PROJECT_ROOT: '/x' });
  });
  test('the shelf is announced under the name and the id that its plugin gives it', () => {
    const of = (name: string) => (config({ ...profile(name), MOVO_BUILD: '3' }).extra?.eas as { build?: { experimental: { ios: { appExtensions: { targetName: string; bundleIdentifier: string }[] } } } }).build?.experimental.ios.appExtensions;
    const plugin = readFileSync(join(here, 'plugins/top-shelf/app.plugin.ts'), 'utf8');
    expect(of('appletv')).toMatchObject([{ targetName: 'TopShelf', bundleIdentifier: 'com.unhingged.movo.TopShelf' }]);
    expect(plugin).toContain("const NAME = 'TopShelf'"); expect(plugin).toContain('`${id}.${NAME}`');
    expect(of('iphone')).toBeUndefined();
  });
  test('the iPhone and the Apple TV ask for the same rights, because Apple keeps one list for both', () => {
    const rights = (name: string) => config({ ...profile(name), MOVO_BUILD: '2' }).ios?.entitlements;
    expect(rights('iphone')).toEqual({ 'com.apple.security.application-groups': ['group.com.unhingged.movo'] }); expect(rights('appletv')).toEqual(rights('iphone'));
  });
  test('the computers there are named exactly, and bun is the one that made the patch here', () => {
    expect([eas.build.store.ios.image, eas.build.store.android.image].filter((i) => !/\d/.test(i) || /latest|auto|^sdk-/.test(i))).toEqual([]);
    expect(eas.build.store.bun).toMatch(/^\d+\.\d+\.\d+$/);
  });
  test('a phone and a TV go to lists of their own at Google, and nobody gets them before somebody says so', () => {
    expect([eas.submit.android.android, eas.submit.androidtv.android]).toEqual([{ track: 'internal', releaseStatus: 'draft' }, { track: 'tv:qa', releaseStatus: 'draft' }]);
  });
  test('the name in the store is the one in app.json', () => { expect([eas.submit.iphone.ios.appName, eas.submit.appletv.ios.appName]).toEqual([app.listing, app.listing]); });
  test('the numbers of the projects at Expo are numbers and no names', () => { for (const id of Object.values(app.expo)) expect(id).toMatch(/^$|^[0-9a-f-]{36}$/); });
});

describe('The version', () => {
  const server = /<Version[^>]*>([\d.]+)<\/Version>/.exec(readFileSync(join(here, '../../Directory.Build.props'), 'utf8'))?.[1], two = (v = '') => v.split('.').slice(0, 2).join('.');
  test('begins with the same two numbers as the one of movo itself. The third may differ: an app can be repaired alone', () => { expect(server).toMatch(/^\d+\.\d+\.\d+$/); expect(two(app.version)).toBe(two(server)); });
});
