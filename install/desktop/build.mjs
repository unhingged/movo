// Puts together what people download. Run it on the system it is for:
//   node install/desktop/build.mjs windows <published server> <folder for the result>    movo-setup.exe
//   node install/desktop/build.mjs mac <published server> <folder for the result>        movo.app and movo.dmg
// MOVO_PROGRAM="movo.exe"   takes a program that was built elsewhere (the trial build in README.md)
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), [os, from, to] = process.argv.slice(2), w = os === 'windows';
if (!to || !['windows', 'mac'].includes(os)) { console.error('node build.mjs windows|mac <published server> <folder for the result>'); process.exit(2); }
const server = resolve(from), out = resolve(to), run = (...c) => execFileSync(c[0], c.slice(1), { cwd: here, stdio: ['ignore', 'inherit', 'inherit'] });
if (!existsSync(join(server, w ? 'Movo.Server.exe' : 'Movo.Server'))) { console.error(`There is no published server for ${os} in ${server}`); process.exit(2); }
if (!existsSync(join(server, 'wwwroot', 'index.html'))) console.warn('Only for a trial: the web app is missing in this server');

run('cargo', 'build', '--release', '--locked');
const built = join(process.env.CARGO_TARGET_DIR ?? join(here, 'target'), 'release', process.platform === 'win32' ? 'movo.exe' : 'movo'), program = process.env.MOVO_PROGRAM ? resolve(process.env.MOVO_PROGRAM) : built;
mkdirSync(out, { recursive: true });
// Nothing that was there before is ever deleted: it may be somebody's own
const free = (...paths) => { for (const p of paths) if (existsSync(p)) { console.error(`${p} is there already. Nothing was deleted. Give an empty folder for the result, or move it away.`); process.exit(2); } };

if (w) {
  const box = join(out, 'box'), zip = join(out, 'box.zip'); free(box, zip);
  cpSync(server, join(box, 'server'), { recursive: true }); copyFileSync(program, join(box, 'movo.exe'));
  // tar is part of Windows and macOS, and both make a zip when the name asks for one
  run('tar', '-a', '-c', '-f', zip, '-C', box, 'server', 'movo.exe');
  run(built, '--add-payload', program, zip, join(out, 'movo-setup.exe')); rmSync(box, { recursive: true }); rmSync(zip);
} else {
  const app = join(out, 'movo.app'), version = /^version = "(.+)"/m.exec(readFileSync(join(here, 'Cargo.toml'), 'utf8'))[1]; free(app);
  mkdirSync(join(app, 'Contents/MacOS'), { recursive: true }); mkdirSync(join(app, 'Contents/Resources'));
  copyFileSync(program, join(app, 'Contents/MacOS/movo')); copyFileSync(join(here, 'icons/icon.icns'), join(app, 'Contents/Resources/icon.icns')); cpSync(server, join(app, 'Contents/Resources/server'), { recursive: true });
  const words = { CFBundleIdentifier: 'com.unhingged.movo', CFBundleName: 'movo', CFBundleDisplayName: 'movo', CFBundleExecutable: 'movo', CFBundleIconFile: 'icon', CFBundlePackageType: 'APPL', CFBundleShortVersionString: version, CFBundleVersion: version, LSMinimumSystemVersion: '14.0' };
  writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${Object.entries(words).map(([k, v]) => `  <key>${k}</key><string>${v}</string>\n`).join('')}  <key>NSHighResolutionCapable</key><true/>\n</dict>\n</plist>\n`);
  // Without a name behind it. README.md says what a release needs
  run('codesign', '--force', '--deep', '--sign', '-', app);
  run('hdiutil', 'create', '-quiet', '-ov', '-fs', 'HFS+', '-format', 'UDZO', '-volname', 'movo', '-srcfolder', app, join(out, 'movo.dmg'));
}
console.log(`Done: ${out}`);
