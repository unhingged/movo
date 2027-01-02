import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/*
 * What must never be in an app that goes to a store, with the place it comes from. store/look.ts looks for these words in the finished app, and store/words.test.ts sees to it
 * that each of them still stands where it says: a word that nobody writes any more would be looked for forever and never found.
 * Something new that is only for building belongs here too.
 */
export interface Word {
  word: string;
  /** What somebody would say it is */
  is: 'a test page' | 'a way in for tests' | 'an address for building' | 'made-up data' | 'the development app' | 'the computer it was made on' | 'the key for testing';
  /** Where it comes from, seen from apps/movo. Null: from the tools, or from this computer */
  from: string | null;
}
const words = (is: Word['is'], from: string | null, ...all: string[]): Word[] => all.map((word) => ({ word, is, from }));

const WORDS: Word[] = [
  ...words('a test page', 'src/phone/routes/kit.tsx', 'The kit', 'A sentence under it says what this does.', 'm-129', 'gpneik6g345m', 'Moth Season'),
  ...words('a test page', 'src/phone/routes/kit-player.tsx', 'Near the end'),
  ...words('a test page', 'src/phone/routes/kit-net.tsx', 'nobody-is-here.local', 'nobody-is-here.invalid', '10.99.99.99'),
  ...words('a way in for tests', 'src/api/lent.ts', 'movo://test?'),
  ...words('a way in for tests', 'src/player/probe.ts', 'movo_film'),
  ...words('a way in for tests', 'src/tv/play/trace.ts', 'movo_couch'),
  ...words('an address for building', 'src/api/look-around.ts', '127.0.0.1'),
  ...words('the development app', 'app.config.ts', 'com.unhingged.movo.dev'),
  // Android's tools sign with it when nobody says which key. Everybody has it, and Google takes nothing from it
  ...words('the key for testing', null, 'Android Debug'),
  // What tests type, so nobody's made-up sign-in goes along
  ...words('made-up data', 'README.md', 'made-up-for-tests', 'also-made-up-1'),
];

/** The films, series and people of the stand-in for TMDB. Read from there, so a new one counts at once. Names of one word are left out: they can mean anything. */
export function madeUp(root = join(import.meta.dirname, '../../..')): Word[] {
  const from = '../../server/Movo.Fakes/Outside/Tmdb.cs', rows = readFileSync(join(root, 'server/Movo.Fakes/Outside/Tmdb.cs'), 'utf8').split('\n').map((l) => l.trim().split('|')).filter((p) => p.length === 13 && /^\d{3}$/.test(p[0]!));
  const names = new Set(rows.flatMap((p) => [p[1]!, p[10]!, ...p[11]!.split(',')]).filter((n) => n.includes(' ')));
  if (names.size < 50) throw new Error(`Only ${names.size} made-up names in ${from}. It looks different now, so nothing would be found`);
  return [...names].map((word) => ({ word, is: 'made-up data', from }));
}

/** Computers of Expo and GitHub. Everybody's apps are made in the same folder there, so it says nobody's name. */
const RENTED = ['/home/expo', '/Users/expo', '/home/runner', '/Users/runner', '/root'];

/** The home folder of whoever makes the app: their name is in it, and compilers like to write down where a file was. */
export const ownHome = (home = homedir()): Word[] => (RENTED.includes(home) ? [] : words('the computer it was made on', null, `${home}/`));

export const everyWord = (): Word[] => [...WORDS, ...madeUp(), ...ownHome()];
