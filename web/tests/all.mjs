// Every test in this folder, three at a time, each with a port of its own:   node web/tests/all.mjs [frame motion ...]
// "motion" comes last and alone: it notes what begins to move within a certain time, and beside others the web app is late.
// What they say is only shown for the ones that fail. MOVO_AT_ONCE=1 runs them one after the other.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), given = process.argv.slice(2), todo = given.length ? given : readdirSync(here).filter((f) => f.endsWith('.mjs') && !f.startsWith('_') && f !== 'all.mjs').map((f) => f.slice(0, -4)).sort(), failed = [], began = Date.now(), ALONE = ['motion'];
for (const [names, most] of [[todo.filter((n) => !ALONE.includes(n)), +(process.env.MOVO_AT_ONCE ?? 3)], [todo.filter((n) => ALONE.includes(n)), 1]]) await Promise.all(Array.from({ length: most }, async (_, n) => {
  for (let name; (name = names.shift());) {
    const from = Date.now(); let said = '';
    const code = await new Promise((done) => { const p = spawn(process.execPath, [`${here}${name}.mjs`], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, PORT: `${5391 + n}` } }); p.stdout.on('data', (d) => (said += d)); p.stderr.on('data', (d) => (said += d)); p.on('close', done); });
    if (code) failed.push(name); console.log(`${code ? 'FAIL' : 'ok  '} ${name}, ${Math.round((Date.now() - from) / 1000)} s${code ? `\n${said.trimEnd().replace(/^/gm, '       ')}` : ''}`);
  }
}));
console.log(failed.length ? `\n${failed.length} failed: ${failed.sort().join(', ')}` : `\nAll fine after ${Math.round((Date.now() - began) / 1000)} s`); process.exit(failed.length ? 1 : 0);
