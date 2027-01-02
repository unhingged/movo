/** Where a gradient begins or ends, from 0 to 1 of its width and its height. */
type At = { x: number; y: number } | readonly [number, number] | null | undefined;
const xy = (p: At, or: readonly [number, number]) => (!p ? or : 'x' in p ? [p.x, p.y] as const : p);
/** The colours of a LinearGradient, said in CSS. A slanted one is measured as on a cover, two wide and three high. */
export function blend(colors: readonly unknown[], locations?: readonly number[] | null, start?: At, end?: At) {
  const [x, y] = xy(start, [0.5, 0]), [u, v] = xy(end, [0.5, 1]), to = x === u ? (v >= y ? 'to bottom' : 'to top') : y === v ? (u > x ? 'to right' : 'to left') : `${Math.round(90 + (Math.atan2((v - y) * 3, (u - x) * 2) * 180) / Math.PI)}deg`;
  return `linear-gradient(${to}, ${colors.map((c, i) => `${String(c)} ${+((locations?.[i] ?? i / (colors.length - 1)) * 100).toFixed(2)}%`).join(', ')})`;
}
