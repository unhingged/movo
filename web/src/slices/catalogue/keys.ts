/* Moving through results with the arrow keys. The same as in prototype/demo/search.js */

const gap = (a: number, b: number, x: number, y: number) => Math.max(0, a - y, x - b);

/** The nearest one in the direction of this arrow. What isn't straight ahead counts double. */
export function step(all: Element[], from: Element, key: string) {
  const r = from.getBoundingClientRect(), down = key === 'ArrowDown', up = key === 'ArrowUp', along = down || up;
  let best: Element | null = null, least = Infinity;
  for (const e of all) {
    if (e === from) continue;
    const b = e.getBoundingClientRect(), ahead = down ? b.top - r.bottom : up ? r.top - b.bottom : key === 'ArrowRight' ? b.left - r.right : r.left - b.right;
    const side = along ? gap(b.left, b.right, r.left, r.right) : gap(b.top, b.bottom, r.top, r.bottom);
    if (ahead < -4 || (!along && side > 0)) continue;
    const much = ahead + 2 * side + 0.01 * Math.abs(along ? b.left - r.left : b.top - r.top);
    if (much < least) [best, least] = [e, much];
  }
  return best;
}
