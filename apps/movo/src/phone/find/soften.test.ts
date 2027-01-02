import { expect, test } from 'bun:test';
import { inflateSync } from 'node:zlib';
import { soften } from './soften';

/** Reads it as a device does, and checks every sum in it. */
function read(uri: string) {
  const b = Buffer.from(uri.replace('data:image/png;base64,', ''), 'base64'), parts: Record<string, Buffer> = {};
  expect([...b.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (let i = 8; i < b.length;) { const n = b.readUInt32BE(i), name = b.toString('latin1', i + 4, i + 8); parts[name] = b.subarray(i + 8, i + 8 + n); expect(Bun.hash.crc32(b.subarray(i + 4, i + 8 + n))).toBe(b.readUInt32BE(i + 8 + n)); i += 12 + n; }
  const w = parts.IHDR!.readUInt32BE(0), h = parts.IHDR!.readUInt32BE(4), rows = inflateSync(parts.IDAT!);
  expect(rows.length).toBe(h * (1 + w * 4));
  return { w, h, much: Array.from({ length: h }, (_, y) => rows[y * (1 + w * 4) + 4]!), rows };
}

test('the soft picture is a real PNG, clear at the top and all there before the sharp one ends', () => {
  const p = read(soften('LEHV6nWB2yk8pyo0adR*.7kCMdnj')!);
  expect(p.much[0]).toBe(0);
  expect(p.much.at(-1)).toBe(255);
  // The sharp one is 155 of 248 high
  for (let y = 0; y < p.h; y++) if ((y + 0.5) / p.h > 0.56) expect(p.much[y]).toBe(255);
  expect([...p.much].sort((a, b) => a - b)).toEqual(p.much);
});

test('what is no blurhash gives nothing', () => { expect(soften('')).toBeNull(); expect(soften('LEHV')).toBeNull(); });
