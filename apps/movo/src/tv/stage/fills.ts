/** How a moving piece fills the TV. It has its film's own shape, without black bars, so it can be wider or narrower than the TV. Wider: as much is lost at the left as at the right. Narrower: a fifth of what is lost is above and the rest below, because heads are at the top, and movo's own words stand at the bottom. In parts of the height of the TV. */
export function fills(size: { width: number; height: number } | null | undefined, tv = 16 / 9): { top: number; high: number } {
  if (!size || !(size.width > 0) || !(size.height > 0)) return { top: 0, high: 1 };
  const high = Math.max(1, tv / (size.width / size.height));
  return { top: high === 1 ? 0 : -(high - 1) * ABOVE, high };
}
const ABOVE = 0.2;
