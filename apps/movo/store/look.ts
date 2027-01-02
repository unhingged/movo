import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { everyWord, type Word } from './not-in-a-store';

/*
 * Looks into a finished app for everything that must not be in a store: bun store/look.ts <.app | .xcarchive | .ipa | .aab | .apk | a bundle>
 * It reads what is really in there, the code as Hermes packs it too, so it doesn't matter how something got in.
 */

export interface Found extends Word { /** The file inside the app */ where: string }

const PACKED = /\.(ipa|aab|apk|aar|jar|zip)$/i, CODE = /\.(js|jsbundle|bundle|hbc)$/i;
function* files(at: string): Generator<string> {
  if (!statSync(at).isDirectory()) { yield at; return; }
  for (const f of readdirSync(at, { withFileTypes: true })) if (f.isDirectory()) yield* files(join(at, f.name)); else if (f.isFile()) yield join(at, f.name);
}
/** Hermes keeps most words with one byte for each letter, and those with an accent, like Android its settings, with two. */
const ways = (word: string) => [Buffer.from(word, 'utf8'), Buffer.from(word, 'utf16le')];

export function look(path: string, all: Word[] = everyWord()): Found[] {
  const wanted = all.map((w) => ({ w, ways: ways(w.word) })), found: Found[] = [];
  let code = 0;
  const walk = (at: string, name: (file: string) => string) => {
    for (const file of files(at)) {
      const inside = readFileSync(file), isCode = CODE.test(file);
      if (isCode) code++;
      // This address is in the networking of every system, so only movo's own code is asked about it
      for (const { w, ways } of wanted) if ((isCode || w.is !== 'an address for building') && ways.some((x) => inside.includes(x))) found.push({ ...w, where: name(file) });
      if (!PACKED.test(file)) continue;
      const out = mkdtempSync(join(tmpdir(), 'movo-look-'));
      try { execFileSync('unzip', ['-qq', '-o', file, '-d', out]); walk(out, (f) => `${name(file)} > ${relative(out, f)}`); } finally { rmSync(out, { recursive: true, force: true }); }
    }
  };
  walk(path, (f) => relative(path, f) || basename(f));
  if (!code) throw new Error(`There is no code in ${path}, so nothing was looked at`);
  return found;
}

/**
 * Apple takes an app and throws it away later when one of its parts doesn't say that it needs arm64 (90502). Every part has its own Info.plist, and its words can be read in both ways Apple writes them.
 * The parts of an .ipa or .app that don't say it.
 */
export function silent(path: string): string[] {
  const out = mkdtempSync(join(tmpdir(), 'movo-parts-'));
  try {
    if (/\.ipa$/i.test(path)) execFileSync('unzip', ['-qq', '-o', path, '*/Info.plist', '-d', out]);
    const at = /\.ipa$/i.test(path) ? out : path, parts = [...files(at)].filter((f) => /\.(app|appex)\/Info\.plist$/.test(f));
    return parts.filter((f) => { const said = readFileSync(f); return !said.includes('UIRequiredDeviceCapabilities') || !said.includes('arm64'); }).map((f) => basename(dirname(f)));
  } finally { rmSync(out, { recursive: true, force: true }); }
}

interface FileMap { sources?: string[]; sections?: { map: FileMap }[] }
/** Which files an app was made of, from the map beside its code. A map comes in one piece or in several. One that names no files is a fault and not a clean app. */
export function filesOf(map: string): string[] {
  const read = (m: FileMap): string[] => [...(m.sources ?? []), ...(m.sections ?? []).flatMap((s) => read(s.map))], all = read(JSON.parse(map) as FileMap);
  if (!all.length) throw new Error(`The map names no files, so nobody knows what the app is made of. It begins with: ${map.slice(0, 200)}`);
  return all;
}

/** A page or a helper that is only for tests. The map counts its paths from apps/movo. */
export const forTests = (file: string) => /^\/src\/phone\/routes\/kit[^/]*\.tsx$|\.test\.tsx?$|^\/(tests|scripts|store)\//.test(file);

/** What to tell somebody, one line for each. */
export const say = (found: Found[]) => found.map((f) => `  ${f.is}: "${f.word}" in ${f.where}${f.from ? `, from ${f.from}` : ''}`).join('\n');

if (import.meta.main) {
  const all = process.argv.slice(2);
  if (!all.length) { console.error('Say what to look into: bun store/look.ts movo.ipa'); process.exit(2); }
  let bad = false;
  for (const path of all) {
    const found = look(path), mute = /\.(ipa|app|xcarchive)$/i.test(path) ? silent(path) : [];
    if (mute.length) { bad = true; console.error(`${path}: Apple would throw it away. ${mute.join(' and ')} must say UIRequiredDeviceCapabilities arm64`); }
    if (found.length) { bad = true; console.error(`${path} must not go to a store:\n${say(found)}`); } else console.log(`${path}: nothing in it that doesn't belong there`);
  }
  process.exit(bad ? 1 : 0);
}
