// Draws the program's icons from the prototype's sign: MOVO_PLAYWRIGHT=... node install/desktop/icons.mjs (on a Mac, for iconutil)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { browser } from './test/browser.mjs';

const to = fileURLToPath(new URL('icons/', import.meta.url)), b = await browser(), page = await b.newPage();
const draw = async (size, edge) => { // edge: the free space macOS wants around an icon
  await page.setViewportSize({ width: size, height: size }); const k = (size * (1 - 2 * edge)) / 52;
  await page.setContent(`<body style="margin:0;background:none"><div style="position:absolute;inset:${size * edge}px;border-radius:${13 * k}px;background:#111316;display:flex;gap:${3 * k}px;align-items:center;justify-content:center">${`<i style="width:${9 * k}px;height:${15 * k}px;border-radius:${2.5 * k}px;background:#fff"></i>`.repeat(3)}</div>`);
  return page.screenshot({ omitBackground: true });
};
writeFileSync(`${to}icon.png`, await draw(256, 0));
const sizes = [16, 24, 32, 48, 64, 256], all = []; for (const s of sizes) all.push(await draw(s, 0));
const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
sizes.forEach((s, i) => { const e = 6 + 16 * i; head.writeUInt8(s % 256, e); head.writeUInt8(s % 256, e + 1); head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(all[i].length, e + 8); head.writeUInt32LE(at, e + 12); at += all[i].length; });
writeFileSync(`${to}icon.ico`, Buffer.concat([head, ...all]));
const set = `${mkdtempSync(`${tmpdir()}/movo-`)}/movo.iconset`; mkdirSync(set);
for (const s of [16, 32, 128, 256, 512]) { writeFileSync(`${set}/icon_${s}x${s}.png`, await draw(s, .1)); writeFileSync(`${set}/icon_${s}x${s}@2x.png`, await draw(s * 2, .1)); }
execFileSync('iconutil', ['-c', 'icns', set, '-o', `${to}icon.icns`]);
await b.close();
