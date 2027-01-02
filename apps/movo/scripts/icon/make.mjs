/**
 * Makes every picture of movo's icon from drawing.mjs: node apps/movo/scripts/icon/make.mjs
 * For iPhone, Android, Apple TV, Android TV, the browser, the program for a desktop, and the lines that the apps, the web app and the prototype draw themselves.
 * It needs nothing but Node. It stops when something would be refused by a store or cut off by a round icon.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DARK, DEEPER, DOWN, FUR, GROUND, LIGHT, left, MILK, name, NIGHT, NOSE, nose, right, SIZE, TAN, TILTED, UP, withEar } from './drawing.mjs';
import { lines, paint, png } from './paint.mjs';

const root = fileURLToPath(new URL('../../../../', import.meta.url)), app = 'apps/movo/assets/', made = [];
const save = (file, data) => { mkdirSync(dirname(root + file), { recursive: true }); writeFileSync(root + file, data); made.push(`${String(Math.ceil(data.length / 1024)).padStart(5)} KB  ${file}`); };

/** The head in the middle of w by h, as large as in an icon with the side s. The parts can be asked for one by one, for the layers of the TV. */
const head = (w, h, s, [fur, tip], parts = ['halves', 'nose'], size = SIZE, down = DOWN) => {
  const k = (s / 120) * size, at = { x: w / 2 - 60 * k, y: h / 2 + (down * s) / 120 - 60 * k, size: k };
  return [...(parts.includes('halves') ? [{ d: left, fill: fur, at }, { d: right, fill: fur, at }] : []), ...(parts.includes('nose') ? [{ d: nose, fill: tip, at }] : [])];
};
/** The head and the written name, wide by so many pixels, in the middle of w by h. up: a little higher */
const written = (w, h, wide, [fur, tip], ink, up = 0) => {
  const k = wide / name.width, x = (w - wide) / 2, y = (h - name.height * k) / 2 - up, at = { x: x + name.head.x * k, y: y + name.head.y * k, size: name.head.size * k };
  return [{ d: left, fill: fur, at }, { d: right, fill: fur, at }, { d: nose, fill: tip, at }, { d: name.letters, fill: ink, at: { x, y, size: k }, holes: true }];
};
/** How far the drawing goes from the middle, as a part of the whole width */
const reach = (w, h, shapes) => Math.max(...shapes.flatMap(({ d, at }) => lines(d, at).flat().map(([x, y]) => Math.hypot(x - w / 2, y - h / 2)))) / w;
const must = (is, words) => { if (!is) throw new Error(words); };
const day = [FUR, NOSE], night = [TAN, MILK], white = ['#ffffff', '#ffffff'];

/* ---- iPhone and iPad. The system cuts the corners. None of the three may be see-through ---- */
save(`${app}images/icon.png`, png(paint(1024, 1024, GROUND, head(1024, 1024, 1024, day))));
save(`${app}images/icon-dark.png`, png(paint(1024, 1024, NIGHT, head(1024, 1024, 1024, night))));
// Only grey: the system gives it the colour that somebody chose. The nose is the lightest, so it is still seen
save(`${app}images/icon-tinted.png`, png(paint(1024, 1024, '#000000', head(1024, 1024, 1024, ['#a6a6a6', '#ffffff']))));

/* ---- Android. Its icon is 108 wide, 72 of it are seen, and every phone cuts another form. Only a circle of 66 is always there ---- */
const seen = head(1024, 1024, (1024 * 72) / 108, day);
must(reach(1024, 1024, seen) <= 33 / 108, 'A round Android icon would cut the head');
save(`${app}images/icon-front.png`, png(paint(1024, 1024, null, seen)));
save(`${app}images/icon-mono.png`, png(paint(1024, 1024, null, head(1024, 1024, (1024 * 72) / 108, white))));
// The small picture in the bar at the top. 24 wide, with 1 left free on each side. Android only looks at how see-through it is
save(`${app}images/notification.png`, png(paint(96, 96, null, head(96, 96, 96, white, undefined, (22 / 24) * (120 / 93.2), 2))));

/* ---- The splash screen, light and dark. The first picture of the opening has the same size and stands in the same place (src/opening) ---- */
for (const [file, colours] of [['splash', day], ['splash-dark', night]]) {
  const shapes = head(1024, 1024, 1024, colours);
  // Android lays 288 around it, of which it shows a circle of 192. The picture is 160 wide there (app.config.ts)
  must(reach(1024, 1024, shapes) * 160 <= 96, 'Android would cut the head on the splash screen');
  save(`${app}images/${file}.png`, png(paint(1024, 1024, null, shapes)));
}

/* ---- Apple TV. Three layers that move against each other: the nose in front, then the halves, then the ground ---- */
for (const [w, h] of [[400, 240], [800, 480], [1280, 768]]) {
  const layer = (parts) => head(w, h, h, day, parts, 0.9);
  save(`${app}tv/front-${w}x${h}.png`, png(paint(w, h, null, layer(['nose']))));
  save(`${app}tv/middle-${w}x${h}.png`, png(paint(w, h, null, layer(['halves']))));
  save(`${app}tv/back-${w}x${h}.png`, png(paint(w, h, GROUND, [])));
}
// movo's own wide picture above the apps, for as long as there are no films to show. Dark, like the app: it fills a third of the TV
for (const [w, h] of [[1920, 720], [3840, 1440], [2320, 720], [4640, 1440]]) save(`${app}tv/shelf-${w}x${h}.png`, png(paint(w, h, NIGHT, written(w, h, h * 1.24, night, MILK, h * 0.03))));
/* ---- Android TV shows a banner with the name on it ---- */
save(`${app}tv/banner.png`, png(paint(640, 360, GROUND, written(640, 360, 500, day, NOSE))));

/* ---- The browser. A tab gets the head without a ground, so it is as large as 16 pixels allow and doesn't vanish on a white tab ---- */
const tab = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="12 9.8 96 96"><style>.f{fill:${FUR}}.n{fill:${NOSE}}@media (prefers-color-scheme:dark){.f{fill:${TAN}}.n{fill:${MILK}}}</style><path class="f" d="${left}"/><path class="f" d="${right}"/><path class="n" d="${nose}"/></svg>\n`;
for (const place of ['web/public', 'prototype/site/a', 'install/site']) save(`${place}/icon.svg`, tab);
save('web/public/apple-touch-icon.png', png(paint(180, 180, GROUND, head(180, 180, 180, day))));

/* ---- The program for a desktop (install/desktop): with round corners of its own, and on a Mac with the free space that macOS wants ---- */
const tile = (s, edge = 0) => {
  const a = s * edge, b = s - a, r = (b - a) * 0.225, box = `M${a + r} ${a}H${b - r}A${r} ${r} 0 0 1 ${b} ${a + r}V${b - r}A${r} ${r} 0 0 1 ${b - r} ${b}H${a + r}A${r} ${r} 0 0 1 ${a} ${b - r}V${a + r}A${r} ${r} 0 0 1 ${a + r} ${a}Z`;
  return png(paint(s, s, null, [{ d: box, fill: GROUND }, ...head(s, s, b - a, day)]));
};
save('install/desktop/icons/icon.png', tile(256));
// By the clock there is no tile. A Mac colours the picture itself. On Windows it is brown: black halves would be another app's bulldog
for (const [file, colours] of [['tray-mac', ['#000000', '#000000']], ['tray-light', day], ['tray-dark', night]]) save(`install/desktop/icons/${file}.png`, png(paint(44, 44, null, head(44, 44, 44, colours, undefined, (42 / 44) * (120 / 93.2), 2.8))));
{
  const sizes = [16, 24, 32, 48, 64, 256], all = sizes.map((s) => tile(s)), top = Buffer.alloc(6 + 16 * sizes.length); let at = top.length;
  top.writeUInt16LE(1, 2); top.writeUInt16LE(sizes.length, 4);
  sizes.forEach((s, i) => { const e = 6 + 16 * i; top.writeUInt8(s % 256, e); top.writeUInt8(s % 256, e + 1); top.writeUInt16LE(1, e + 4); top.writeUInt16LE(32, e + 6); top.writeUInt32LE(all[i].length, e + 8); top.writeUInt32LE(at, e + 12); at += all[i].length; });
  save('install/desktop/icons/icon.ico', Buffer.concat([top, ...all]));
  const part = (kind, data) => { const b = Buffer.alloc(8); b.write(kind, 'latin1'); b.writeUInt32BE(data.length + 8, 4); return Buffer.concat([b, data]); };
  const parts = [['icp4', 16], ['icp5', 32], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024], ['ic11', 32], ['ic12', 64], ['ic13', 256], ['ic14', 512]].map(([kind, s]) => part(kind, tile(s, 0.1)));
  save('install/desktop/icons/icon.icns', part('icns', Buffer.concat(parts)));
}

/* ---- The lines themselves, for whoever draws them on the screen ---- */
const note = 'Written by apps/movo/scripts/icon/make.mjs from drawing.mjs. Change it there', q = (s) => `'${s}'`;
const shapes = (own) => `/* ${note} */
/** The head in a square of 120: the two halves and the nose. In the icon and on the splash screen it is \`size\` as large, and \`down\` lower. */
export const HEAD = { left: ${q(left)}, right: ${q(right)}, nose: ${q(nose)}, size: ${SIZE}, down: ${DOWN} };
/** The written name with the head beside it. \`letters\` has holes: fill it with "evenodd". */
export const NAME = { width: ${name.width}, height: ${name.height}, head: { x: ${name.head.x}, y: ${name.head.y}, size: ${name.head.size} }, letters: ${q(name.letters)} };
${own}`;
save('apps/movo/src/opening/drawing.ts', shapes(`/** Its colours on light and on dark. ground is what the splash screen has behind it, the same as in app.config.ts. */
export const INK = { light: { ground: ${q(LIGHT)}, fur: ${q(FUR)}, nose: ${q(NOSE)} }, dark: { ground: ${q(DARK)}, fur: ${q(TAN)}, nose: ${q(MILK)} } };
`));
save('web/src/kit/drawing.ts', shapes(''));
const word = (fur) => `<g transform="translate(${name.head.x} ${name.head.y}) scale(${name.head.size})"><path ${fur} d="${left}${right}"/><path d="${nose}"/></g><path fill-rule="evenodd" d="${name.letters}"/>`, wordBox = `viewBox="0 0 ${name.width} ${name.height}"`;
const brand = `<div class="brand" role="img" aria-label="movo"><svg ${wordBox} aria-hidden="true">${word('class="fur"')}</svg></div>`;
save('prototype/demo/brand.js', `/* ${note} */
/* The written name with the head beside it: MovoBrand. The head alone: MovoHead. The whole icon, such as on a lock screen: MovoIcon. The brown is --fur in kit.css, and the rest has the colour of the words around it */
window.MovoBrand = '${brand}';
window.MovoHead = '<svg viewBox="12 9.8 96 96" aria-hidden="true"><path class="fur" d="${left}${right}"/><path d="${nose}"/></svg>';
window.MovoIcon = '<svg viewBox="0 0 120 120" aria-hidden="true"><rect width="120" height="120" fill="${GROUND}"/><g transform="translate(${60 - 60 * SIZE} ${+(60 + DOWN - 60 * SIZE).toFixed(2)}) scale(${SIZE})"><path fill="${FUR}" d="${left}${right}"/><path fill="${NOSE}" d="${nose}"/></g></svg>';
`);

/* ---- Pages that have the name in their own text ---- */
const inside = (file, before, after, words) => {
  const was = readFileSync(root + file, 'utf8'), from = was.indexOf(before) + before.length, to = was.indexOf(after, from);
  must(from >= before.length && to > from && was.indexOf(before, from) < 0, `${file} doesn't have ${before} once`);
  if (was.slice(from, to) !== words) save(file, was.slice(0, from) + words + was.slice(to));
};
inside('prototype/site/a/index.html', '<symbol id="movo" ', '</symbol>', `${wordBox}>${word('class="fur"')}`);
inside('apps/movo/app.config.ts', "monochromeImage: './assets/images/icon-mono.png', backgroundColor: '", "'", GROUND);
inside('install/site/index.html', '<body data-out="no"><main class="mv web"><div class="su-get">\n', '\n<h1>', brand);
// The boards are for planning and aren't in the repository
if (existsSync(`${root}prototype/logo.html`)) {
  save('prototype/mark/chosen.js', `/* ${note} */\nwindow.MovoChosen = ${JSON.stringify({ left, right: withEar(UP), tilted: withEar(TILTED), nose, size: SIZE, down: DOWN, fur: FUR, tip: NOSE, tan: TAN, milk: MILK, deeper: DEEPER, night: NIGHT, word: word('class="fur"'), wordBox })};\n`);
  inside('prototype/assets/board.js', '<a class="mark" href="index.html">', '</a>', `<svg ${wordBox} role="img" aria-label="movo" fill="currentColor">${word(`fill="${FUR}"`)}</svg>`);
}

/* ---- Lines in other files that have to say the same ---- */
const config = readFileSync(`${root}apps/movo/app.config.ts`, 'utf8');
for (const c of [LIGHT, DARK]) must(config.includes(q(c)), `app.config.ts doesn't name ${c}. The grounds of the splash screen are ${LIGHT} and ${DARK}`);
console.log(made.join('\n'));
