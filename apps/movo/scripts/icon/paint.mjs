/** Paints lines and parts of circles into a PNG, with soft edges. Only what the drawing needs, so that no package and no browser is needed. */
import { deflateSync } from 'node:zlib';

/** "M1 2L3 4A5 5 0 0 1 6 7HVZ" as closed lines of points. Parts of circles become short straight pieces. */
export function lines(d, { x = 0, y = 0, size = 1 } = {}) {
  const all = [], fine = Math.max(size, 0.01); let now, cx = 0, cy = 0;
  const to = (a, b) => { cx = a; cy = b; now.push([x + a * size, y + b * size]); };
  for (const [, c, rest] of d.matchAll(/([MLHVAZ])([^MLHVAZ]*)/g)) {
    const v = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    if (c === 'M') { now = []; all.push(now); to(v[0], v[1]); }
    else if (c === 'L') to(v[0], v[1]);
    else if (c === 'H') to(v[0], cy);
    else if (c === 'V') to(cx, v[0]);
    else if (c === 'A') {
      const [r0, , , large, sweep, ex, ey] = v, sx = cx, sy = cy, far = Math.hypot(ex - sx, ey - sy); if (!far) continue;
      const r = Math.max(r0, far / 2), up = Math.sqrt(Math.max(0, r * r - far * far / 4)) * (large === sweep ? -1 : 1), mx = (sx + ex) / 2 - up * (ey - sy) / far, my = (sy + ey) / 2 + up * (ex - sx) / far;
      const from = Math.atan2(sy - my, sx - mx); let turn = Math.atan2(ey - my, ex - mx) - from;
      if (sweep && turn < 0) turn += 2 * Math.PI; if (!sweep && turn > 0) turn -= 2 * Math.PI;
      // No piece is further than a fiftieth of a pixel from the circle
      const pieces = Math.max(2, Math.ceil(Math.abs(turn) / (2 * Math.acos(1 - Math.min(0.5, 0.02 / (r * fine))))));
      for (let i = 1; i < pieces; i++) to(mx + r * Math.cos(from + turn * i / pieces), my + r * Math.sin(from + turn * i / pieces));
      to(ex, ey);
    }
  }
  return all;
}

/** How much of each pixel lies inside, from 0 to 1. The area is exact, so an edge is as soft as in a browser. holes: what is covered twice is empty. */
function inside(closed, w, h, holes) {
  const wide = w + 1, sum = new Float32Array(wide * h), keep = (v) => Math.max(0, Math.min(w, v)); let first = h, end = 0;
  for (const pts of closed) for (let i = 0; i < pts.length; i++) {
    let [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]; if (y0 === y1) continue;
    const down = y0 < y1 ? 1 : -1; if (down < 0) [x0, y0, x1, y1] = [x1, y1, x0, y0];
    const slope = (x1 - x0) / (y1 - y0), top = Math.max(0, Math.floor(y0)), foot = Math.min(h, Math.ceil(y1)); first = Math.min(first, top); end = Math.max(end, foot);
    for (let row = top; row < foot; row++) {
      const a = Math.max(y0, row), b = Math.min(y1, row + 1); if (b <= a) continue;
      const p = keep(x0 + (a - y0) * slope), q = keep(x0 + (b - y0) * slope), l = Math.min(p, q), r = Math.max(p, q), high = (b - a) * down, line = row * wide, from = Math.min(w - 1, Math.floor(l)), to = Math.max(from, Math.min(w - 1, Math.ceil(r) - 1));
      // Each pixel gets the part of it that lies to the right of the edge. Only the difference to the pixel before is kept
      let passed = 0, before = 0;
      for (let c = from; c <= to; c++) { const u = Math.max(l, c), v = Math.min(r, c + 1), part = r > l ? high * (v - u) / (r - l) : high, now = passed + part * (c + 1 - (u + v) / 2); sum[line + c] += now - before; before = now; passed += part; }
      sum[line + to + 1] += high - before;
    }
  }
  for (let row = first; row < end; row++) for (let c = 0, all = 0, k = row * wide; c < w; c++, k++) { all += sum[k]; const v = Math.abs(all), t = v % 2; sum[k] = holes ? (t > 1 ? 2 - t : t) : Math.min(1, v); }
  return { much: sum, wide, first, end };
}

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

/** One picture. ground: its colour, or none for a transparent one. shapes: { d, fill, at: { x, y, size }, holes, much }, the first one lies at the bottom. */
export function paint(w, h, ground, shapes) {
  const px = new Float32Array(w * h * 4), under = ground && rgb(ground);
  if (under) for (let i = 0; i < px.length; i += 4) { px[i] = under[0]; px[i + 1] = under[1]; px[i + 2] = under[2]; px[i + 3] = 1; }
  for (const { d, fill, at, holes, much: strong = 1 } of shapes) {
    const c = rgb(fill), { much, wide, first, end } = inside(lines(d, at), w, h, holes);
    for (let y = first; y < end; y++) for (let x = 0; x < w; x++) {
      const a = much[y * wide + x] * strong; if (a < 1 / 512) continue;
      const i = (y * w + x) * 4, below = px[i + 3] * (1 - a), all = a + below;
      for (let k = 0; k < 3; k++) px[i + k] = (c[k] * a + px[i + k] * below) / all;
      px[i + 3] = all;
    }
  }
  const out = Buffer.alloc(w * h * 4); for (let i = 0; i < out.length; i++) out[i] = Math.round(i % 4 === 3 ? px[i] * 255 : px[i]);
  return { w, h, solid: !!ground, px: out };
}

const TABLE = Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1; return i >>> 0; });
const block = (kind, data) => { const b = Buffer.concat([Buffer.from(kind), data]), size = Buffer.alloc(4), sum = Buffer.alloc(4); size.writeUInt32BE(data.length); let c = 0xffffffff; for (const v of b) c = TABLE[(c ^ v) & 255] ^ (c >>> 8); sum.writeUInt32BE((c ^ 0xffffffff) >>> 0); return Buffer.concat([size, b, sum]); };

/** The picture as a PNG. With a ground there is no channel for transparency in the file at all: Apple refuses an icon that has one. */
export function png({ w, h, solid, px }) {
  const step = solid ? 3 : 4, line = w * step, raw = Buffer.alloc((line + 1) * h), head = Buffer.alloc(13);
  for (let y = 0; y < h; y++) {
    const to = y * (line + 1); raw[to] = y ? 2 : 0; // each row as the difference to the one above
    for (let x = 0; x < w; x++) for (let k = 0; k < step; k++) { const i = (y * w + x) * 4 + k; raw[to + 1 + x * step + k] = y ? px[i] - px[i - w * 4] : px[i]; }
  }
  head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, solid ? 2 : 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), block('IHDR', head), block('sRGB', Buffer.from([0])), block('IDAT', deflateSync(raw, { level: 9 })), block('IEND', Buffer.alloc(0))]);
}
