// Says in a few lines how the server's tests went, and why some were left out:   node server/tests/said.mjs <folder with .trx files>
//   dotnet test movo.slnx --logger trx --results-directory /tmp/movo-tests; node server/tests/said.mjs /tmp/movo-tests
// On GitHub the same lines are on the page of the run. It ends with 1 when a test failed, or when there is no result at all.
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';

const folder = process.argv[2]; if (!folder) { console.log('node server/tests/said.mjs <folder with .trx files>'); process.exit(1); }
const plain = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const all = readdirSync(folder, { recursive: true }).map(String).filter((f) => f.endsWith('.trx')).sort().flatMap((f) => [...readFileSync(`${folder}/${f}`, 'utf8').matchAll(/<UnitTestResult\b([^>]*?)(?:\/>|>([\s\S]*?)<\/UnitTestResult>)/g)].map(([, about, inside = '']) => ({
  name: plain(about.match(/\btestName="([^"]*)"/)?.[1] ?? '?'), how: about.match(/\boutcome="([^"]*)"/)?.[1], seconds: (about.match(/\bduration="(\d+):(\d+):([\d.]+)"/) ?? []).slice(1).reduce((sum, n) => sum * 60 + +n, 0), why: plain(inside.match(/<Message>([\s\S]*?)<\/Message>/)?.[1] ?? '').trim(),
})));
const good = all.filter((t) => t.how === 'Passed'), left = all.filter((t) => t.how === 'NotExecuted'), bad = all.filter((t) => t.how !== 'Passed' && t.how !== 'NotExecuted'), why = new Map(), code = (s) => s.replaceAll('`', "'").replace(/\s+/g, ' ');
for (const t of left) { const w = t.why || 'It gives no reason'; why.set(w, [...why.get(w) ?? [], t]); }
const lines = [`${all.length} tests: ${good.length} passed, ${bad.length} failed, ${left.length} left out`, ...[...why].map(([reason, some]) => `- left out, ${some.length}: ${reason} (${[...new Set(some.map((t) => t.name.split('(')[0].split('.').slice(-2).join('.')))].join(', ')})`), ...bad.map((t) => `- FAILED: \`${code(t.name)}\` ${code(t.why).slice(0, 400)}`)];
const slow = [...all].sort((a, b) => b.seconds - a.seconds).slice(0, 3).filter((t) => t.seconds >= 5); if (slow.length) lines.push(`- the slowest: ${slow.map((t) => `${t.name.split('.').at(-1)} ${Math.round(t.seconds)} s`).join(', ')}`);
console.log(lines.join('\n')); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n\n`);
if (!all.length) console.log(`There is no result in ${folder}.`); process.exit(bad.length || !all.length ? 1 : 0);
