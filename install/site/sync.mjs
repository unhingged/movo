// Takes the look from the prototype, and the compose file's lines from install/docker/compose.yaml: node install/site/sync.mjs
import { copyFileSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), from = `${here}../../prototype/demo/`, window = {}, page = readFileSync(`${here}index.html`, 'utf8');
for (const css of ['kit.css', 'setup.css']) copyFileSync(from + css, here + css);
cpSync(`${from}fonts`, `${here}fonts`, { recursive: true });
new Function('window', readFileSync(`${from}icons.js`, 'utf8'))(window);
const used = [...new Set([...page.matchAll(/<i data-i="(\w+)">/g)].map((m) => m[1]))].sort();
for (const k of used) if (!window.MovoIcons[k]) throw new Error(`the prototype has no icon called ${k}`);
writeFileSync(`${here}icons.js`, `/* Lucide (ISC licence, lucide.dev). Written by sync.mjs */\nwindow.MovoIcons = ${JSON.stringify(Object.fromEntries(used.map((k) => [k, window.MovoIcons[k]])), null, 1)};\n`);
const shown = [...page.matchAll(/<pre class="mono">([^<]*)<\/pre>/g)].map((m) => m[1]).join('\n'), file = readFileSync(`${here}../docker/compose.yaml`, 'utf8').trimEnd();
if (shown !== file) throw new Error(`The page shows another compose file than install/docker/compose.yaml:\n${shown}`);
console.log(`${used.length} icons, and the page shows the same compose file`);
