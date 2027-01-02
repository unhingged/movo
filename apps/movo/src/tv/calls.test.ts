import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/* What movo says in its one small message on a TV, all of it. Nobody can press that one there, so nothing in this list has a button: Undo is on what was pressed (stage/undo.ts). An error stands on its page, and is only here when that is gone. */
const all = (readdirSync(import.meta.dir, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => [f, readFileSync(join(import.meta.dir, f), 'utf8')] as const);
/** What stands between the brackets that open at i */
function inside(s: string, i: number) {
  let deep = 1, text = '', at = i; const back: number[] = [];
  for (; deep; at++) {
    const c = s[at]!;
    if (text) { if (c === '\\') at++; else if (c === text) text = ''; else if (text === '`' && c === '$' && s[at + 1] === '{') { back.push(deep); text = ''; deep++; at++; } continue; }
    if (`'"\``.includes(c)) text = c; else if ('([{'.includes(c)) deep++;
    else if (')]}'.includes(c)) { deep--; if (c === '}' && back.at(-1) === deep) { back.pop(); text = '`'; } }
  }
  return s.slice(i, at - 1);
}
/** Only what comes from the kit: `failed` is also what reads an error (api/requests.ts) */
const calls = (name: string) => all.filter(([, s]) => new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '@/kit'`).test(s)).flatMap(([f, s]) => [...s.matchAll(new RegExp(`(?<![\\w.])${name}\\((?!\\))`, 'g'))].map((m) => `${f}: ${inside(s, m.index! + m[0].length)}`)).sort();

test('what was done without anybody seeing it', () => {
  expect([...calls('toast'), ...calls('say')]).toEqual([
    'loads.tsx: said',
    "ways.tsx: 'Sent. You hear when there is another copy'",
    "Notes.tsx: { text: `${list(next.map((x) => short(x)))} ${next.length === 1 ? 'is' : 'are'} here`, sign: 'checkcircle', tone: 'ready', later: true }",
    "play/Screen.tsx: { text, sign }",
    "play/Screen.tsx: { text: 'From where you stopped', sign: 'clock' }",
    "ways.tsx: { text: `Getting the ${res(o.facts.resolution) || 'other'} one, ${gb(o.size)}`, sign: 'download' }",
  ]);
});
test('what went wrong where nobody is any more, and in a film', () => {
  expect(calls('failed')).toEqual([
    "below.tsx: \"movo couldn't take that back\"",
    "cards.tsx: `movo couldn't take ${short(x.name)} off`",
    "play/Screen.tsx: e instanceof ApiProblem ? e.message : \"That didn't work\"",
    'play/Screen.tsx: p.note',
    'todo.ts: BAD',
    'todo.ts: problem(e) ?? BAD',
  ]);
});
test('nothing here offers a button that nobody can press', () => { for (const x of [...calls('toast'), ...calls('say'), ...calls('failed')]) expect(x).not.toMatch(/=>(?! short)|\b(act|opens):/); });
