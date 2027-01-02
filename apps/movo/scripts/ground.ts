/* Draws assets/tv/ground.png, the soft ground of the TV's pages, from src/tv/stage/lights.ts: bun scripts/ground.ts
   On a dark screen one sees where one step of grey ends and the next begins. So each step is spread over the dots around it, and the picture is as smooth as the light is meant to be. */
import { deflateSync, crc32 } from 'node:zlib';
import { groundAt } from '../src/tv/stage/lights';

const WIDE = 1920, HIGH = 1080, UNDER = '#292929', N = 16;
/** In which order the dots of a square of 16 get lighter, far from each other. It repeats, so the file stays small */
const order = (x: number, y: number) => { let v = 0; for (let b = 0; b < 4; b++) { const i = (x >> b) & 1, j = (y >> b) & 1; v = v * 4 + (i ^ j) * 2 + j; } return (v + 0.5) / (N * N) - 0.5; };
const rows = Buffer.alloc((WIDE * 3 + 1) * HIGH);
for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) { const c = groundAt((x + 0.5) / WIDE, (y + 0.5) / HIGH, UNDER); for (let k = 0; k < 3; k++) rows[y * (WIDE * 3 + 1) + 1 + x * 3 + k] = Math.round(c[k]! + order((x + k * 5) % N, (y + k * 3) % N)); }
const part = (name: string, data: Buffer) => { const all = Buffer.concat([Buffer.from(name), data]), head = Buffer.alloc(4), end = Buffer.alloc(4); head.writeUInt32BE(data.length); end.writeUInt32BE(crc32(all)); return Buffer.concat([head, all, end]); };
const size = Buffer.alloc(13); size.writeUInt32BE(WIDE, 0); size.writeUInt32BE(HIGH, 4); size[8] = 8; size[9] = 2;
const file = new URL('../assets/tv/ground.png', import.meta.url).pathname, png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', size), part('IDAT', deflateSync(rows, { level: 9 })), part('IEND', Buffer.alloc(0))]);
await Bun.write(file, png);
console.log(`${file}: ${Math.round(png.length / 1024)} KB`);
