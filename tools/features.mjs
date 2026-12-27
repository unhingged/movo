// Is every feature of the first release there, and does a test prove it?
//
//   node tools/features.mjs            what is open
//   node tools/features.mjs --all      every feature with its tests
//   node tools/features.mjs --ran some/folder/result.json   writes down which use cases passed in a run of tools/cases.mjs --out some/folder
//
// tests/features.json says for each family and row of prototype/assets/features.js that is in the first release:
//   state   works, part or missing, and phone when only the phone app shows it
//   why     one plain sentence. With "waits": "owner" it waits for an answer from the owner and doesn't fail the run
//   files   where it is done
//   tests   what the server tests prove: "FlowTests.A_name" in server/tests
//   cases   the use cases that show it, by their names in the prototype. Some may not have a test in tests/cases yet
//   browser those of them that passed in the real app. Only --ran writes here, and one that fails later is taken out again
// It ends with 1 when a feature is missing, there only in part or without a test, or when a test or a file isn't there any more.
// A feature that no use case proved in the browser is counted, and doesn't fail the run.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), read = (path) => readFileSync(root + path, 'utf8'), all = process.argv.includes('--all'), ran = process.argv.indexOf('--ran');

globalThis.window = {}; globalThis.document = { addEventListener() {} };
new Function(read('prototype/assets/features.js'))();
const promised = window.MovoFeatures.flatMap((f) => f.caps.map(([text, when], row) => ({ key: `${f.id}.${row}`, name: f.name, text, when })).filter((c) => c.when === 'a'));

const known = new Set(), written = new Set(readdirSync(`${root}tests/cases`).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)));
for (const file of readdirSync(`${root}server/tests`, { recursive: true }).filter((f) => f.endsWith('.cs') && !/(^|\/)(bin|obj)\//.test(f))) {
  let name = '';
  for (const line of read(`server/tests/${file}`).split('\n')) {
    name = line.match(/^(?:public |internal )?(?:sealed |static |abstract |partial )*class (\w+)/)?.[1] ?? name;
    const test = line.match(/^\s+public (?:async )?(?:Task|void) (\w+)\(/)?.[1]; if (test) known.add(`${name}.${test}`);
  }
}

const { features } = JSON.parse(read('tests/features.json'));
if (ran > 0) {
  for (const { id, notes } of JSON.parse(readFileSync(process.argv[ran + 1], 'utf8'))) for (const f of features) if (f.cases.includes(id)) f.browser = [...f.browser.filter((c) => c !== id), ...(notes.length ? [] : [id])].sort();
  const line = (f) => ` {\n${Object.entries(f).map(([k, v]) => `  "${k}": ${Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(', ')}]` : JSON.stringify(v)}`).join(',\n')}\n }`;
  writeFileSync(`${root}tests/features.json`, `{ "features": [\n${features.map(line).join(',\n')}\n] }\n`);
}

const said = new Map(features.map((f) => [`${f.family}.${f.row}`, f])), wrong = [], open = [], waits = [], unseen = [], tally = {};
for (const p of promised) {
  const f = said.get(p.key), bad = (what) => wrong.push(`${p.key}  ${p.text}\n    ${what}`);
  if (!f) { bad('tests/features.json has no line for it.'); continue; }
  said.delete(p.key); tally[f.state] = (tally[f.state] ?? 0) + 1;
  if (f.text !== p.text) bad(`tests/features.json calls it "${f.text}".`);
  if (!['works', 'part', 'missing', 'phone'].includes(f.state)) bad(`"${f.state}" is no state.`);
  if (!f.why) bad('It doesn\'t say why.');
  for (const file of f.files) if (!existsSync(root + file)) bad(`${file} isn't there.`);
  for (const test of f.tests) if (!known.has(test)) bad(`The test ${test} isn't there.`);
  for (const id of f.browser) if (!f.cases.includes(id) || !written.has(id)) bad(`The use case ${id} isn't there.`);
  if (f.state !== 'phone' && !f.tests.length && !f.browser.length) bad('No test proves it.');
  if (f.state !== 'phone' && !f.browser.length) unseen.push(`${p.key.padEnd(14)}${p.text}\n    ${f.cases.length ? f.cases.map((c) => written.has(c) ? `${c} didn't pass yet` : `${c} has no test yet`).join(', ') : 'no use case shows it'}`);
  if (f.state === 'part' || f.state === 'missing') (f.waits === 'owner' ? waits : open).push(`${p.key}  ${p.text}\n    ${f.state}: ${f.why}`);
  if (all) console.log(`${f.state.padEnd(8)}${p.key.padEnd(14)}${p.text}\n        ${f.why}\n        server:  ${f.tests.join(', ') || 'nothing'}\n        browser: ${f.browser.join(', ') || 'not proven'}`);
}
for (const key of said.keys()) wrong.push(`${key}\n    It isn't in the first release.`);

const list = (head, rows) => rows.length && console.log(`\n${head}\n\n${rows.map((r) => `  ${r}`).join('\n')}`);
console.log(`${promised.length} features in the first release: ${['works', 'part', 'missing', 'phone'].map((s) => `${tally[s] ?? 0} ${s}`).join(', ')}.`);
console.log(`Without the phone: ${promised.length - (tally.phone ?? 0) - unseen.length} proven in the browser, ${unseen.length} not proven in the browser.`);
list('Open', open); list('Wrong in the list', wrong); list('Waits for the owner', waits); list('Not proven in the browser', unseen);
process.exitCode = open.length || wrong.length ? 1 : 0;
