let last = 0;
/** Two quick presses open one page and not two. */
export const once = (go: () => void, now: () => number = Date.now) => () => { const t = now(); if (t - last < 500 && t >= last) return; last = t; go(); };

/** Where a picture of this shape (width by height) lies when it covers a page: as high as the page and wider, or as wide and higher. It is in the middle, and nothing is cut off at its top. */
export const cover = (shape: number, width: number, height: number) => (shape * height > width ? { x: (width - shape * height) / 2, y: 0, width: shape * height, height } : { x: 0, y: 0, width, height: width / shape });

/** Android's way: where the view lies that grows from the box of a cover to the whole page, W by H. It is always as large as the page, `tall` high at least, and gets smaller by its scale. What is too much at its foot is cut off: it goes up by `cut`, and what is in it down by the same. The view gets taller than the cover's shape on the way, so the cover grows by `fill` more and nothing shows below it. */
export function window(t: number, from: { x: number; y: number; w: number; h: number }, W: number, H: number, tall: number) {
  'worklet';
  const scale = (from.w + (W - from.w) * t) / W, high = from.h + (H - from.h) * t;
  return { x: from.x * (1 - t), y: from.y * (1 - t), scale, cut: Math.max(0, tall - high / scale), fill: Math.max(1, (high * from.w) / (scale * W * from.h)) };
}
