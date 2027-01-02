/* The lower part of a card is the same picture, soft. No phone can let one picture melt into another by itself, so this makes a tiny soft one that is clear at its top, and it lies over the sharp one. Without React, so it can be tested. */
import { waves } from './colour';

/** As the card shows it: its middle, as high as the card. */
const W = 24, WIDE = 38, H = 32;
/** From where to where of the card's height the soft one comes. It is all there before the sharp one ends, also on a card that is a little higher than the others. */
const COMES = 0.335, THERE = 0.53;

const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (of: number[]) => { let c = 0xffffffff; for (const b of of) c = TABLE[(c ^ b) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const four = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const part = (name: string, data: number[]) => { const all = [...[...name].map((c) => c.charCodeAt(0)), ...data]; return [...four(data.length), ...all, ...four(crc(all))]; };

/** Red, green, blue and how much of it is there, for each point, as a PNG. Not packed: it is only a few thousand bytes. */
export function png(w: number, h: number, points: number[]): number[] {
  const rows: number[] = [];
  for (let y = 0; y < h; y++) rows.push(0, ...points.slice(y * w * 4, (y + 1) * w * 4));
  let a = 1, b = 0;
  for (const x of rows) { a = (a + x) % 65521; b = (b + a) % 65521; }
  const n = rows.length;
  return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...part('IHDR', [...four(w), ...four(h), 8, 6, 0, 0, 0]), ...part('IDAT', [0x78, 0x01, 1, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255, ...rows, ...four(((b << 16) | a) >>> 0)]), ...part('IEND', [])];
}

/** The soft picture out of a blurhash, a little more colourful. Null: that is no blurhash. */
export function soften(hash: string): string | null {
  const px = waves(hash, WIDE, H), side = (WIDE - W) / 2, points: number[] = [];
  if (!px) return null;
  for (let y = 0; y < H; y++) {
    const much = Math.round(255 * Math.max(0, Math.min(1, ((y + 0.5) / H - COMES) / (THERE - COMES))));
    for (let x = 0; x < W; x++) { const [r, g, b] = px[y * WIDE + x + side]!, grey = 0.213 * r + 0.715 * g + 0.072 * b; for (const v of [r, g, b]) points.push(Math.max(0, Math.min(255, Math.round(grey + (v - grey) * 1.25)))); points.push(much); }
  }
  return `data:image/png;base64,${btoa(String.fromCharCode(...png(W, H, points)))}`;
}
