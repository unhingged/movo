import { afterAll, describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { ExpoConfig } from 'expo/config';
import pkg from '../package.json';
import app from './app.json';
import { filesOf, forTests, look, silent } from './look';
import { everyWord, madeUp, ownHome } from './not-in-a-store';
import { buildNumber, HIGHEST } from './number';

const here = join(import.meta.dirname, '..'), dir = mkdtempSync(join(tmpdir(), 'movo-store-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
/** A made-up app: a folder with these files in it */
const made = (name: string, files: Record<string, string | Buffer>) => { const at = join(dir, name); for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(at, f)), { recursive: true }); writeFileSync(join(at, f), text); } return at; };

describe('The list of what no store may get', () => {
  test('every word still stands where the list says', () => {
    const gone = everyWord().filter((w) => w.from && !readFileSync(join(here, w.from), 'utf8').includes(w.word));
    expect(gone).toEqual([]);
  });
  test('the made-up films and people are read from the stand-in', () => {
    const names = madeUp().map((w) => w.word);
    expect(names.length).toBeGreaterThan(50);
    expect(names).toContain('Salt Road');
    expect(names).toContain('Lena Voss');
  });
  test('every one of them is found in an app, however Hermes wrote it', () => {
    for (const how of ['utf8', 'utf16le'] as const) for (const w of everyWord()) {
      const at = made('one', { 'movo.app/main.jsbundle': Buffer.concat([Buffer.from([0xc6, 0x1f, 0xbc, 0x03, 0]), Buffer.from(w.word, how), Buffer.from([0])]) });
      expect(look(at).map((f) => f.word)).toContain(w.word);
    }
  });
  test('a clean app passes, and one without any code does not', () => {
    expect(look(made('clean', { 'movo.app/main.jsbundle': 'Watch, Ask for it, 192.168.1.20:6686', 'movo.app/movo': 'asks 127.0.0.1 somewhere in the system' }))).toEqual([]);
    expect(() => look(made('empty', { 'movo.app/movo': 'nothing' }))).toThrow('There is no code');
  });
  test('it looks into packed apps, and into what is packed in those', () => {
    const at = made('packed', { 'base/assets/index.android.bundle': 'Salt Road', 'base/manifest/AndroidManifest.xml': 'com.unhingged.movo.dev' });
    execFileSync('zip', ['-qr', join(dir, 'movo.aab'), '.'], { cwd: at });
    const found = look(join(dir, 'movo.aab')).map((f) => `${f.word} in ${f.where}`);
    expect(found).toContain('Salt Road in movo.aab > base/assets/index.android.bundle');
    expect(found).toContain('com.unhingged.movo.dev in movo.aab > base/manifest/AndroidManifest.xml');
  });
  test('every part of an app for Apple says that it needs arm64', () => {
    const says = '<key>UIRequiredDeviceCapabilities</key><array><string>arm64</string></array>', parts = (name: string, shelf: string) => made(name, { 'Payload/movo.app/Info.plist': says, 'Payload/movo.app/PlugIns/TopShelf.appex/Info.plist': shelf, 'Payload/movo.app/Some.bundle/Info.plist': 'nothing' });
    expect(silent(parts('whole', says))).toEqual([]);
    expect(silent(parts('mute', '<key>CFBundleVersion</key><string>1</string>'))).toEqual(['TopShelf.appex']);
    execFileSync('zip', ['-qr', join(dir, 'mute.ipa'), '.'], { cwd: join(dir, 'mute') });
    expect(silent(join(dir, 'mute.ipa'))).toEqual(['TopShelf.appex']);
    expect(readFileSync(join(here, 'plugins/top-shelf/app.plugin.ts'), 'utf8')).toContain('<key>UIRequiredDeviceCapabilities</key>\n    <array><string>arm64</string></array>');
  });
  test('the files of an app are read from its map, in one piece or in several, and a map without any is a fault', () => {
    expect(filesOf('{"version":3,"sources":["/a.ts"]}')).toEqual(['/a.ts']);
    expect(filesOf('{"version":3,"sections":[{"map":{"sources":["/a.ts"]}},{"map":{"sources":["/b.ts"]}}]}')).toEqual(['/a.ts', '/b.ts']);
    expect(() => filesOf('{"version":3}')).toThrow('names no files');
  });
  test('a file for tests is known by its name', () => {
    expect(['/src/phone/routes/kit.tsx', '/src/phone/routes/kit-net.tsx', '/src/api/door.test.ts', '/store/look.ts', '/tests/a.ts'].filter((f) => !forTests(f))).toEqual([]);
    expect(['/src/kit/Load.tsx', '/src/phone/routes/door/index.tsx', '/node_modules/react/index.js', '/node_modules/a/store/b.js'].filter(forTests)).toEqual([]);
  });
  test('the name of whoever makes the app counts on every computer', () => {
    expect(ownHome('/Users/somebody').map((w) => w.word)).toEqual(['/Users/somebody/']);
    expect(ownHome('/home/expose').map((w) => w.word)).toEqual(['/home/expose/']);
    for (const rented of ['/home/expo', '/Users/expo', '/home/runner', '/root']) expect(ownHome(rented)).toEqual([]);
  });
});

describe('The number of a build', () => {
  const at = Date.UTC(2027, 0, 1, 12);
  test('rises with every minute, and is never the same for a phone and a TV', () => {
    const all = Array.from({ length: 500 }, (_, i) => [buildNumber(false, at + i * 60_000), buildNumber(true, at + i * 60_000)]).flat();
    expect(all).toEqual([...all].sort((a, b) => a - b));
    expect(new Set(all).size).toBe(all.length);
  });
  test('is even for phones and odd for TVs', () => { expect(buildNumber(false, at) % 2).toBe(0); expect(buildNumber(true, at) % 2).toBe(1); });
  test('stays below what Google takes for a thousand years', () => expect(buildNumber(true, Date.UTC(3027, 0, 1))).toBeLessThan(HIGHEST));
});

describe('The settings of the four apps', () => {
  const read = (env: Record<string, string>) => {
    const { EXPO_TV: _, APP_VARIANT: __, MOVO_BUILD: ___, ...rest } = process.env;
    return JSON.parse(execFileSync('bun', ['-e', "import c from './app.config.ts'; console.log(JSON.stringify(c))"], { cwd: here, encoding: 'utf8', env: { ...rest, ...env } })) as ExpoConfig;
  };
  const plugin = (c: ExpoConfig, name: string) => (c.plugins ?? []).find((p) => Array.isArray(p) && p[0] === name)?.[1] as Record<string, unknown> | undefined;

  test('a store gets the name, the version and the number from one place', () => {
    for (const tv of [false, true]) {
      const n = buildNumber(tv), c = read({ MOVO_BUILD: String(n), ...(tv && { EXPO_TV: '1' }) });
      expect([c.name, c.version, c.ios?.buildNumber, c.android?.versionCode]).toEqual([app.name, app.version, String(n), n]);
      expect([c.ios?.bundleIdentifier, c.android?.package]).toEqual(['com.unhingged.movo', 'com.unhingged.movo']);
      expect(JSON.stringify(c)).not.toContain('.dev"');
    }
  });
  test('the development app keeps its own name and id', () => {
    const c = read({ APP_VARIANT: 'development' });
    expect([c.name, c.ios?.bundleIdentifier, c.android?.package]).toEqual([`${app.name} Dev`, 'com.unhingged.movo.dev', 'com.unhingged.movo.dev']);
  });
  test('Android gets 32 and 64 bit, because many TVs only have 32', () => {
    for (const tv of [{}, { EXPO_TV: '1' }]) expect((plugin(read(tv), 'expo-build-properties')?.android as { buildArchs: string[] }).buildArchs).toEqual(['armeabi-v7a', 'arm64-v8a']);
  });
  test('a TV asks for no camera, no microphone and no face, and has nothing of Google that reads codes', () => {
    const tv = read({ EXPO_TV: '1' });
    expect([plugin(tv, 'expo-camera')?.cameraPermission, plugin(tv, 'expo-camera')?.microphonePermission, plugin(tv, 'expo-secure-store')?.faceIDPermission]).toEqual([false, false, false]);
    expect(plugin(tv, 'expo-camera')?.barcodeScannerEnabled).toBe(false);
  });
  test('the package for messages stays out as long as nothing uses it', () => {
    const uses = readdirSync(join(here, 'src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && readFileSync(join(here, 'src', f), 'utf8').includes("'expo-notifications'")), out = pkg.expo.autolinking.exclude.includes('expo-notifications');
    expect(out).toBe(uses.length === 0);
  });
  test('a number that is none stops the build', () => expect(() => read({ MOVO_BUILD: 'soon' })).toThrow());
  test('the name fits into both stores', () => { expect(app.listing.length).toBeLessThanOrEqual(30); expect(app.version).toMatch(/^\d+\.\d+\.\d+$/); });
});

describe('The test pages', () => {
  const blocked = (env: string) => (JSON.parse(execFileSync(process.env.NODE_BINARY ?? 'node', ['-e', "console.log(JSON.stringify([].concat(require('./metro.config.js').resolver.blockList).map((r) => r.source)))"], { cwd: here, encoding: 'utf8', env: { ...process.env, APP_VARIANT: env } })) as string[]).map((r) => new RegExp(r));
  const pages = ['src/phone/routes', 'src/tv/routes'].flatMap((d) => readdirSync(join(here, d), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx')).map((f) => join(here, d, f)));
  const only = pages.filter((f) => /^\/\*+ Only while building/m.test(readFileSync(f, 'utf8')));
  test('every page that begins with "Only while building" stays out of an app for the store, and no other', () => {
    expect(only.length).toBeGreaterThan(0);
    const out = blocked(''), stays = (f: string) => !out.some((r) => r.test(f));
    expect(only.filter(stays)).toEqual([]);
    expect(pages.filter((f) => !only.includes(f) && !stays(f))).toEqual([]);
  });
  test('the development app has them', () => { const out = blocked('development'); expect(only.filter((f) => out.some((r) => r.test(f)))).toEqual([]); });
});
