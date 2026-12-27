/* A QR code, after ISO 18004: text as bytes, error correction M (15% may be dirty), versions 1 to 15, which is up to 412 bytes. */

/** Per version: how many check bytes a block has, and how many blocks there are. */
const CHECK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10];
const PATTERNS = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70]];
const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** All bytes of a version: its modules without the fixed patterns, by eight. */
function room(version: number): number {
  let bits = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const n = Math.floor(version / 7) + 2;
    bits -= (25 * n - 10) * n - 55;
    if (version >= 7) bits -= 36;
  }
  return Math.floor(bits / 8);
}

function times(a: number, b: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) z = ((z << 1) ^ ((z >>> 7) * 0x11d)) ^ (((b >>> i) & 1) * a);
  return z;
}

function check(data: number[], count: number): number[] {
  const divisor = [...Array<number>(count - 1).fill(0), 1];
  for (let i = 0, root = 1; i < count; i++, root = times(root, 2)) for (let j = 0; j < count; j++) divisor[j] = times(divisor[j]!, root) ^ (divisor[j + 1] ?? 0);
  const rest = Array<number>(count).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    divisor.forEach((d, i) => { rest[i]! ^= times(d, factor); });
  }
  return rest;
}

function bytes(text: Uint8Array, version: number): number[] {
  const all = room(version), blocks = BLOCKS[version]!, checks = CHECK[version]!, space = all - blocks * checks, bits: number[] = [];
  const put = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(text.length, version < 10 ? 8 : 16);
  text.forEach((b) => put(b, 8));
  put(0, Math.min(4, space * 8 - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < space * 8; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = Array.from({ length: space }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((n, b) => n * 2 + b, 0));

  // Short blocks first, long ones have one byte more; then the blocks are dealt out like cards
  const short = blocks - (all % blocks), size = Math.floor(all / blocks) - checks, parts: number[][] = [];
  for (let i = 0, at = 0; i < blocks; i++) {
    const length = size + (i < short ? 0 : 1);
    parts.push(data.slice(at, at + length));
    at += length;
  }
  const guard = parts.map((p) => check(p, checks)), out: number[] = [];
  for (let i = 0; i <= size; i++) for (const p of parts) if (i < p.length) out.push(p[i]!);
  for (let i = 0; i < checks; i++) for (const g of guard) out.push(g[i]!);
  return out;
}

/** Rows of modules, true is dark. Undefined when the text is too long. */
export function qr(text: string): boolean[][] | undefined {
  const data = new TextEncoder().encode(text);
  const version = CHECK.findIndex((c, v) => v > 0 && 4 + (v < 10 ? 8 : 16) + data.length * 8 <= (room(v) - c * BLOCKS[v]!) * 8);
  if (version < 0) return undefined;
  const size = version * 4 + 17, dark = Array.from({ length: size }, () => Array<boolean>(size).fill(false)), fixed = dark.map((r) => [...r]);
  const set = (x: number, y: number, on: boolean) => { dark[y]![x] = on; fixed[y]![x] = true; };

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const)
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, far = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, far !== 2 && far !== 4);
    }
  const spots = PATTERNS[version]!, last = spots.length - 1;
  spots.forEach((cx, i) => spots.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const on = ((bits >>> i) & 1) === 1, a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, on);
      set(b, a, on);
    }
  }
  const format = (mask: number) => {
    // Error correction M is 0 in the two bits before the mask
    let rest = mask;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((mask << 10) | rest) ^ 0x5412, on = (i: number) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, on(i));
    set(8, 7, on(6));
    set(8, 8, on(7));
    set(7, 8, on(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, on(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, on(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, on(i));
    set(8, size - 8, true);
  };
  format(0);

  const all = bytes(data, version);
  for (let right = size - 1, i = 0; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
      if (fixed[y]![x]) continue;
      dark[y]![x] = i < all.length * 8 && ((all[i >>> 3]! >>> (7 - (i & 7))) & 1) === 1;
      i++;
    }
  }

  const masked = MASKS.map((mask, n) => {
    format(n);
    return dark.map((row, y) => row.map((on, x) => (fixed[y]![x] ? on : on !== mask(x, y))));
  });
  return masked.reduce((best, m) => (penalty(m) < penalty(best) ? m : best));
}

/** How hard a code is to read: long runs, blocks, shapes like the corners, too much of one colour. */
function penalty(m: boolean[][]): number {
  const size = m.length, turned = m.map((_, x) => m.map((row) => row[x]!));
  let sum = 0, on = 0;
  for (const lines of [m, turned]) for (const line of lines) {
    const text = line.map((b) => (b ? '1' : '0')).join('');
    for (const run of text.match(/0{5,}|1{5,}/g) ?? []) sum += run.length - 2;
    for (let i = 0; i + 11 <= size; i++) { const part = text.slice(i, i + 11); if (part === '10111010000' || part === '00001011101') sum += 40; }
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (m[y]![x]) on++;
    if (x + 1 < size && y + 1 < size && m[y]![x] === m[y]![x + 1] && m[y]![x] === m[y + 1]![x] && m[y]![x] === m[y + 1]![x + 1]) sum += 3;
  }
  return sum + Math.floor(Math.abs((on / size / size) * 100 - 50) / 5) * 10;
}
