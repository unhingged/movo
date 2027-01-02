/* Colours as the eye sees them, for the light of a poster (lit.ts). */
export type Three = [number, number, number];
export const DEEP = '#0e0f12';
const open = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), shut = (x: number) => Math.round(255 * Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)));

/** A colour in OKLab: lightness, and how far it goes to red and to yellow. */
export function labOf(of: Three | string): Three {
  const [r, g, b] = typeof of === 'string' ? ([1, 3, 5].map((i) => parseInt(of.slice(i, i + 2), 16)) as Three) : of, [x, y, z] = [r, g, b].map((n) => open(n / 255)) as Three;
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z), m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z), s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function fromLab([light, a, b]: Three): string {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return `#${[4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((n) => shut(n).toString(16).padStart(2, '0')).join('')}`;
}

/** The same hue at another lightness, with as much colour as that lightness bears. */
export function shade(of: Three, light = 0.165, much = 1, most = 0.035): string { const [, x, y] = labOf(of), c = Math.hypot(x, y) * much, k = c > most ? most / c : 1; return fromLab([light, x * much * k, y * much * k]); }

const SIGNS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
const read = (s: string) => [...s].reduce((x, c) => x * 83 + SIGNS.indexOf(c), 0), pow = (v: number) => Math.sign(v) * v * v;
/** The picture that a blurhash describes, w by h points. */
export function waves(hash: string, w: number, h: number): Three[] | null {
  if (hash.length < 6) return null;
  const size = read(hash[0]!), nx = (size % 9) + 1, ny = Math.floor(size / 9) + 1, most = (read(hash[1]!) + 1) / 166;
  if (hash.length !== 4 + 2 * nx * ny) return null;
  const first = read(hash.slice(2, 6)), parts: Three[] = [[first >> 16, (first >> 8) & 255, first & 255].map((n) => open(n / 255)) as Three];
  for (let i = 1; i < nx * ny; i++) { const v = read(hash.slice(4 + i * 2, 6 + i * 2)); parts.push([Math.floor(v / 361), Math.floor(v / 19) % 19, v % 19].map((n) => pow((n - 9) / 9) * most) as Three); }
  const xs = Array.from({ length: w }, (_, x) => Array.from({ length: nx }, (_, i) => Math.cos((Math.PI * x * i) / w))), ys = Array.from({ length: h }, (_, y) => Array.from({ length: ny }, (_, j) => Math.cos((Math.PI * y * j) / h))), out: Three[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p: Three = [0, 0, 0];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = xs[x]![i]! * ys[y]![j]!, c = parts[j * nx + i]!; p[0] += c[0] * k; p[1] += c[1] * k; p[2] += c[2] * k; }
    out.push(p.map(shut) as Three);
  }
  return out;
}

/** The first colour in a blurhash is the average of the whole picture. */
export function average(hash: string): Three | null { const n = read(hash.slice(2, 6)); return hash.length >= 6 && n >= 0 && n <= 0xffffff ? [n >> 16, (n >> 8) & 255, n & 255] : null; }

/**
 * Whether a lettering is black, from the first three bytes of its thumbhash. '': nothing of it lets through what is behind it, so it is a picture and no lettering.
 * Only a black one is shown in white. Everything else keeps its colours: yellow letters with a black edge are dark on average too, and all in white they were one blot.
 * Black ones measure up to 0.11, red, blue and golden ones and those with a thick edge 0.27 to 0.49.
 */
export function ink(hash: string): 'dark' | 'light' | '' {
  const n = [...hash.slice(0, 4)].reduce((x, c) => x * 64 + SIX.indexOf(c), 0), third = n & 255;
  return !(third & 128) ? '' : ((n >> 16) & 63) / 63 < BLACK ? 'dark' : 'light';
}
const BLACK = 0.2, SIX = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
