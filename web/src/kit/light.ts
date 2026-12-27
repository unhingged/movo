import { createContext, useContext, useLayoutEffect, type CSSProperties } from 'react';

/* The poster lights the room. Hue and chroma of its two strongest colours; the lightness is fixed in kit.css, so text keeps its contrast. */
interface Light { h1: number; c1: number; h2: number; c2: number }
export interface Lit { id: string; style: CSSProperties }

const known = new Map<string, Light | Promise<Light | null>>(), NONE: Light = { h1: 90, c1: 0, h2: 90, c2: 0 };
const W = 24, H = 36, BINS = 24;
const soft = (c: number) => (c < 0.008 ? 0 : Math.min(0.1, 0.018 + c * 0.55));
const turn = (h: number) => ((h % 360) + 360) % 360;

/* To 24 by 36 with a cubic curve. The browser's own way of making a picture smaller gives other colours. */
function shrink(from: Uint8ClampedArray, w: number, h: number): number[] {
  const curve = (x: number) => (x < 1 ? 1.5 * x ** 3 - 2.5 * x * x + 1 : x < 2 ? -0.5 * x ** 3 + 2.5 * x * x - 4 * x + 2 : 0);
  const line = (n: number, m: number) => Array.from({ length: m }, (_, i) => {
    const by = n / m, mid = (i + 0.5) * by, all: [at: number, much: number][] = [];
    for (let j = Math.floor(mid - 2 * by); j <= mid + 2 * by; j++) all.push([Math.min(n - 1, Math.max(0, j)), curve(Math.abs((j + 0.5 - mid) / by))]);
    const sum = all.reduce((n, x) => n + x[1], 0);
    return all.map(([j, much]) => [j, much / sum] as const);
  });
  const xs = line(w, W), ys = line(h, H), rows = new Float32Array(W * h * 3), to = new Float32Array(W * H * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) for (const [j, much] of xs[x]!) for (let k = 0; k < 3; k++) rows[(y * W + x) * 3 + k]! += from[(y * w + j) * 4 + k]! * much;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (const [j, much] of ys[y]!) for (let k = 0; k < 3; k++) to[(y * W + x) * 3 + k]! += rows[(j * W + x) * 3 + k]! * much;
  return Array.from(to, (v) => Math.min(255, Math.max(0, Math.round(v))));
}

/* The same sums that made the prototype's table of colours, so a poster gives the same light in both. */
export async function readLight(id: string): Promise<Light | null> {
  const img = new Image();
  img.src = `/api/art/${encodeURIComponent(id)}/poster`;
  await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight, at = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!;
  at.drawImage(img, 0, 0);
  const px = shrink(at.getImageData(0, 0, w, h).data, w, h), bins = Array.from({ length: BINS }, () => [0, 0, 0] as [number, number, number]);
  for (let i = 0; i < px.length; i += 3) {
    // sRGB to OKLab
    const [r, g, b] = [px[i]!, px[i + 1]!, px[i + 2]!].map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) as [number, number, number];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const light = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    // Light comes from what is bright and has a colour. Near black throws nothing
    const weight = Math.hypot(x, y) ** 1.3 * Math.max(0, light - 0.18), bin = bins[Math.floor(turn((Math.atan2(y, x) * 180) / Math.PI) / 15) % BINS]!;
    bin[0] += weight;
    bin[1] += weight * x;
    bin[2] += weight * y;
  }
  const near = (i: number) => [bins[(i + BINS - 1) % BINS]!, bins[i]!, bins[(i + 1) % BINS]!] as const;
  const colour = (i: number) => { const s = near(i), w = s.reduce((n, k) => n + k[0], 0) || 1, x = s.reduce((n, k) => n + k[1], 0) / w, y = s.reduce((n, k) => n + k[2], 0) / w; return { h: turn((Math.atan2(y, x) * 180) / Math.PI), c: Math.hypot(x, y) }; };
  const order = bins.map((_, i) => { const [a, b, c] = near(i); return { v: a[0] * 0.6 + b[0] + c[0] * 0.6, i }; }).sort((a, b) => b.v - a.v || b.i - a.i), top = order[0]!, one = colour(top.i);
  const far = order.find(({ i }) => Math.abs(turn(i * 15 + 7.5 - one.h + 180) - 180) > 50) ?? top, two = far.v < top.v * 0.05 ? { h: turn(one.h + 18), c: one.c * 0.7 } : colour(far.i);
  return { h1: Math.round(one.h), c1: +soft(one.c).toFixed(3), h2: Math.round(two.h), c2: +soft(two.c).toFixed(3) };
}

export const LightContext = createContext<(lit: Lit | null) => void>(() => {});

/** The title whose poster lights this page, and how much of it: 1 on its own page, .8 on a page about it, about .4 for a list. */
export function useLight(id: string | null | undefined, much = 0.8) {
  const set = useContext(LightContext);
  useLayoutEffect(() => {
    let here = true;
    const show = (k: Light | null) => { if (here) set(k && { id: id!, style: { '--h1': k.h1, '--c1': k.c1, '--h2': k.h2, '--c2': k.c2, '--pow': much } as CSSProperties }); };
    if (!id) return set(null);
    const k = known.get(id);
    if (k && !(k instanceof Promise)) { show(k); return; }
    const asked = k ?? readLight(id).catch(() => null);
    known.set(id, asked);
    void asked.then((k) => { known.set(id, k ?? NONE); show(k); });
    return () => { here = false; };
  }, [id, much, set]);
}
