// The server, the web app and the prototype each tell how much what somebody typed is like a name, and have to say the same.
//
//   node tests/near.mjs            compares the web app and the prototype with tests/near.json. NearTests does it for the server
//   node tests/near.mjs --write    writes down what the web app says, after a change in all three
import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformWithOxc } from 'vite';

const root = new URL('../../', import.meta.url), read = (path) => readFileSync(new URL(path, root), 'utf8'), list = new URL('tests/near.json', root), { typed, names, says } = JSON.parse(read('tests/near.json'));
const { code } = await transformWithOxc(read('web/src/slices/catalogue/near.ts'), 'near.ts'), web = await import(`data:text/javascript,${encodeURIComponent(code)}`);
// Only the first part of the file, without the board around it
const source = read('prototype/demo/search.js'), end = /^ {2}M\.near = .*$/m.exec(source), Movo = {};
runInNewContext(`${source.slice(0, end.index + end[0].length)}\n})();`, { Movo, URL, document: { currentScript: { src: 'file:///demo/search.js' } } });

const say = (near) => Object.fromEntries(typed.map((t) => [t, names.map((n) => ({ n, ...near.fits(near.read(t, 2026), [near.name(n)], null) })).filter((x) => x.like > 0.3).map((x) => [x.n, +x.like.toFixed(3), x.slip])]));
if (process.argv.includes('--write')) writeFileSync(list, `{\n"typed": ${JSON.stringify(typed)},\n"names": ${JSON.stringify(names)},\n"says": {\n${Object.entries(say(web)).map(([t, l]) => `${JSON.stringify(t)}: ${JSON.stringify(l)}`).join(',\n')}\n}\n}\n`);
else {
  let bad = 0, pairs = 0;
  for (const [who, near] of [['web app', web], ['prototype', Movo.near]]) for (const [t, l] of Object.entries(say(near))) { pairs += names.length; if (JSON.stringify(l) !== JSON.stringify(says[t])) { bad++; console.log(`${who}: "${t}" is ${JSON.stringify(l).slice(0, 200)} instead of ${JSON.stringify(says[t]).slice(0, 200)}`); } }
  console.log(`${pairs} pairs, ${bad} searches differ`); process.exit(bad ? 1 : 0);
}
