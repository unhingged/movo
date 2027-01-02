import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { art } from '@/api/client';
import { posterLight } from '@/api/play';
import { fromLab, labOf, waves } from './colour';
import { onDevice } from './small';

/** Hue and strength of the two strongest colours of a poster. The lightness is fixed where it is used, so words keep their contrast on it. */
export interface Lit { h1: number; c1: number; h2: number; c2: number }
const W = 24, H = 36, BINS = 24, turn = (h: number) => ((h % 360) + 360) % 360, soft = (c: number) => (c < 0.008 ? 0 : Math.min(0.1, 0.018 + c * 0.55));

/** The sums of web/src/kit/light.ts, from the blurhash of a poster. Only for a movo that can't say it (posterLight): two colours that are nearly equally strong mix in a blurhash. */
export function read(hash: string): Lit | null {
  const px = waves(hash, W, H);
  if (!px) return null;
  const bins = Array.from({ length: BINS }, () => [0, 0, 0] as [number, number, number]);
  for (const p of px) {
    const [light, x, y] = labOf(p), weight = Math.hypot(x, y) ** 1.3 * Math.max(0, light - 0.18), bin = bins[Math.floor(turn((Math.atan2(y, x) * 180) / Math.PI) / 15) % BINS]!;
    bin[0] += weight; bin[1] += weight * x; bin[2] += weight * y;
  }
  const near = (i: number) => [bins[(i + BINS - 1) % BINS]!, bins[i]!, bins[(i + 1) % BINS]!] as const;
  const colour = (i: number) => { const s = near(i), w = s.reduce((n, k) => n + k[0], 0) || 1, x = s.reduce((n, k) => n + k[1], 0) / w, y = s.reduce((n, k) => n + k[2], 0) / w; return { h: turn((Math.atan2(y, x) * 180) / Math.PI), c: Math.hypot(x, y) }; };
  const order = bins.map((_, i) => { const [a, b, c] = near(i); return { v: a[0] * 0.6 + b[0] + c[0] * 0.6, i }; }).sort((a, b) => b.v - a.v || b.i - a.i), top = order[0]!, one = colour(top.i);
  const far = order.find(({ i }) => Math.abs(turn(i * 15 + 7.5 - one.h + 180) - 180) > 50) ?? top, two = far.v < top.v * 0.05 ? { h: turn(one.h + 18), c: one.c * 0.7 } : colour(far.i);
  return { h1: Math.round(one.h), c1: soft(one.c), h2: Math.round(two.h), c2: soft(two.c) };
}

const at = (l: number, c: number, h: number): [number, number, number] => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
/** The two lights of a page: much of the colour, the rest is the page's own ground. */
export function glows(k: Lit, dark: boolean, much: number, ground: string): [string, string] {
  const g = labOf(ground), one = (c: number, h: number) => { const x = at(dark ? 0.35 : 0.905, c * (dark ? 1 : 0.64), h); return fromLab([0, 1, 2].map((i) => x[i]! * much + g[i]! * (1 - much)) as [number, number, number]); };
  return [one(k.c1, k.h1), one(k.c2, k.h2)];
}
/** The dark that carries the words on a picture. */
export const deepOf = (k: Lit) => fromLab(at(0.165, k.c1 * 0.55, k.h1));
/** What stands in a lit room picks up a little of the light. */
export const tinted = (glow: string, dark: boolean) => { const a = labOf(dark ? '#17181b' : '#ffffff'), b = labOf(glow), n = dark ? 0.86 : 0.97; return fromLab([0, 1, 2].map((i) => a[i]! * n + b[i]! * (1 - n)) as [number, number, number]); };

/** The poster out of focus, as a picture of 24 by 36 points: a little more colourful and darker, as kit.css has it for a title without a wide picture. */
function soften(hash: string): string | null {
  const px = waves(hash, W, H);
  if (!px) return null;
  const row = W * 3, head = [0x42, 0x4d, 54 + row * H, 0, 54, 40, W, H], at = [1, 1, 4, 4, 4, 4, 4, 4], bytes: number[] = [];
  head.forEach((n, i) => { for (let k = 0; k < at[i]!; k++) bytes.push((n >> (8 * k)) & 255); });
  bytes.push(1, 0, 24, 0, ...Array<number>(24).fill(0));
  // A bitmap begins with its lowest line, and blue comes first
  for (let y = H - 1; y >= 0; y--) for (let x = 0; x < W; x++) { const [r, g, b] = px[y * W + x]!, grey = 0.213 * r + 0.715 * g + 0.072 * b; for (const v of [b, g, r]) bytes.push(Math.max(0, Math.min(255, Math.round((grey + (v - grey) * 1.3) * 0.86)))); }
  return `data:image/bmp;base64,${btoa(String.fromCharCode(...bytes))}`;
}
const softs = new Map<string, string>();
/** Only after useLit has the colours of the same title and was told that this is needed too. */
export const softOf = (id: string) => softs.get(id);

const known = new Map<string, Lit | null>(), asked = new Map<string, Promise<unknown>>(), measured = new Map<string, Lit | null>(), measuring = new Map<string, Promise<Lit | null>>();
/** One poster after the other: asked for several at once, expo-image answers one of them with another one's colours and the rest not at all. */
let queue: Promise<unknown> = Promise.resolve();
/** Looks at the poster itself. It takes its time, so only for the poster out of focus, and for a movo that can't say the colours. */
function measure(id: string): Promise<Lit | null> {
  if (measured.has(id)) return Promise.resolve(measured.get(id)!);
  const old = measuring.get(id);
  if (old) return old;
  const now = queue.then(async () => {
    const ref = await Image.loadAsync(await onDevice(art(`/art/${encodeURIComponent(id)}/poster`)), { maxWidth: 96, maxHeight: 144 }), hash = await Image.generateBlurhashAsync(ref, [9, 9]), soft = hash && soften(hash), own = hash ? read(hash) : null;
    if (soft) softs.set(id, soft);
    measured.set(id, own);
    return own;
  }).finally(() => measuring.delete(id));
  measuring.set(id, now); queue = now.catch(() => null);
  return now;
}
const ready = (id: string, soft: boolean) => known.has(id) && (!soft || measured.has(id));
/** movo knows the colours already, so its answer comes first, for all titles at the same time. */
function look(id: string, soft: boolean) {
  const key = soft ? `${id} soft` : id, old = asked.get(key);
  if (old) return old;
  const now = (async () => {
    const told = known.get(id) ?? (await posterLight(id));
    if (told) known.set(id, told);
    if (soft || !told) { const own = await measure(id); known.set(id, told ?? own); }
  })().catch(() => { /* Then the page stays without a light, and the next visit tries again */ }).finally(() => asked.delete(key));
  asked.set(key, now);
  return now;
}
/** Has the colours of a title before it is seen, so nothing changes colour in front of somebody. soft: also its poster out of focus, for a title without a wide picture. */
export const litReady = (id: string, has = true, soft = false): Promise<unknown> => (!has || ready(id, soft) ? Promise.resolve() : look(id, soft));
/** The colours of a poster. undefined: not known yet. null: it has none. soft: they come together with the poster out of focus. */
export function useLit(id: string | null | undefined, has = true, soft = false): Lit | null | undefined {
  const [, draw] = useState(0);
  useEffect(() => {
    if (!id || !has || ready(id, soft)) return;
    let here = true;
    void look(id, soft).then(() => { if (here) draw((n) => n + 1); });
    return () => { here = false; };
  }, [id, has, soft]);
  return !id || !has ? null : ready(id, soft) ? known.get(id) : undefined;
}
