/* What Android makes of these sizes when somebody chose twice the size: small text grows by all of it, large text by less. Before Android 14 all grew alike (curved: false). */
const CURVE = [[8, 16], [10, 20], [12, 24], [14, 26], [18, 30], [20, 34], [24, 36], [30, 38], [100, 100]] as const;
/** How many times larger text of this size gets on Android, when the device is set to `scale`. */
export function grown(size: number, scale: number, curved: boolean): number {
  if (scale <= 1 || !curved || size <= 8) return scale;
  const i = CURVE.findIndex(([from]) => size <= from); if (i < 0) return 1;
  const [a, b] = CURVE[i - 1]!, [x, y] = CURVE[i]!, twice = b + ((size - a) / (x - a)) * (y - b);
  return 1 + (twice / size - 1) * (scale - 1);
}
