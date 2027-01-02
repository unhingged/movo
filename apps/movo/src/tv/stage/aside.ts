/**
 * How far the small message (kit/Pill.tv.tsx) leaves the middle, so that no button lies under it. The one that is chosen would be invisible there.
 * buttons: so far from the left they end, and it goes to the right of them. Less than 0: so far from the left they begin, and it goes to the left of them. 0: there are none. It never leaves the page, whose side is as wide as `side`.
 */
export function stepOf(buttons: number, width: number, screen: number, side: number) {
  const middle = (screen - width) / 2, most = Math.max(0, middle - side);
  if (buttons > 0) return Math.min(Math.max(0, buttons - middle), most);
  if (buttons < 0) return Math.max(Math.min(0, -buttons - width - middle), -most);
  return 0;
}
