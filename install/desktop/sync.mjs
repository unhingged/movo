// Takes the look from the prototype, so the setup window and the menu stay 1:1 like it: node install/desktop/sync.mjs
import { copyFileSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), from = `${here}../../prototype/demo/`, window = {};
for (const css of ['kit.css', 'setup.css']) copyFileSync(from + css, `${here}ui/${css}`);
cpSync(`${from}fonts`, `${here}ui/fonts`, { recursive: true });
new Function('window', readFileSync(`${from}icons.js`, 'utf8'))(window);
const used = [...new Set([...readFileSync(`${here}ui/app.js`, 'utf8').matchAll(/ic\('(\w+)'/g)].map((m) => m[1]))].sort();
for (const k of used) if (!window.MovoIcons[k]) throw new Error(`the prototype has no icon called ${k}`);
writeFileSync(`${here}ui/icons.js`, `/* Lucide (ISC licence, lucide.dev). Written by sync.mjs */\nwindow.MovoIcons = ${JSON.stringify(Object.fromEntries(used.map((k) => [k, window.MovoIcons[k]])), null, 1)};\n`);
console.log(`${used.length} icons`);
