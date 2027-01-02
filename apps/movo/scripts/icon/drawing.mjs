/**
 * movo's icon, the one place where it is drawn: two brown halves and a nose. The white of the dog is whatever lies behind it.
 * Straight lines and parts of circles, no typeface. The head stands in a square of 120, x = 60 is its middle. make.mjs makes every file from it.
 */
const n = (x) => +x.toFixed(2), at = (x, y) => `${n(x)} ${n(y)}`;

/** The ground of the icon. It is so light that it is hard to see on a white page. DEEPER is a little darker, for the case that it should stand out there: put it here and run make.mjs. */
export const MILK = '#fff4e6', DEEPER = '#ffe3c2', GROUND = MILK;
/** On light, on dark, and the ground of the dark icon */
export const FUR = '#e67f2e', NOSE = '#1b0f0a', TAN = '#f2a24a', NIGHT = '#0d0c12';
/** The two splash screens. They are the app's own grounds (src/look/colours.ts), so nothing changes its colour when the first page comes */
export const LIGHT = '#f3f3f5', DARK = '#0b0c0e';

/** A closed line with round corners. Every point is x, y and the radius of its corner. */
const soft = (pts) => pts.map(([x, y, r], i) => {
  const [px, py] = pts[(i + pts.length - 1) % pts.length], [qx, qy] = pts[(i + 1) % pts.length], c = i ? 'L' : 'M';
  if (!r) return c + at(x, y);
  const a = Math.hypot(px - x, py - y), b = Math.hypot(qx - x, qy - y), ux = (px - x) / a, uy = (py - y) / a, vx = (qx - x) / b, vy = (qy - y) / b, t = r / Math.tan(Math.acos(ux * vx + uy * vy) / 2);
  return `${c}${at(x + ux * t, y + uy * t)}A${r} ${r} 0 0 ${ux * vy - uy * vx > 0 ? 0 : 1} ${at(x + vx * t, y + vy * t)}`;
}).join('') + 'Z';

/* One half: first the ear (its tip, then where it meets the forehead), then the white line down to the muzzle, and the cheek */
const half = ([tip, root]) => [tip, root, [55.5, 42.5, 1.6], [52.5, 66, 7], [36.5, 81.5, 9], [43.5, 105, 3.2], [12, 71, 17]], other = (pts) => pts.map(([x, y, r]) => [120 - x, y, r]);
/** The ear stands up, or it hangs to the side a little. The second one is drawing 166b, only for comparison. */
export const UP = [[25, 8.5, 7], [47, 42.5, 3]], TILTED = [[14.5, 16.5, 7], [45.5, 42.5, 3]];
/** The ear on the right: put TILTED here and run make.mjs, and movo has the other icon everywhere. */
const EAR = UP;
export const withEar = (ear) => soft(other(half(ear)));
export const left = soft(half(UP)), right = withEar(EAR), nose = soft([[49.5, 81, 4.4], [70.5, 81, 4.4], [60, 96, 4.4]]);
/** Where the head stands in the icon and on the splash screen: a little smaller than the square, and lower, because the ears are lighter than the cheeks */
export const SIZE = 0.93, DOWN = 3.5;

/* The written name: a flat m, a narrow o, a v with round corners. t is the top, f the foot, w the thickness, q the round corners */
const em = (x, t, f, w, g, b, q) => {
  const r = g / 2, W = 3 * w + 2 * g, y = t + b + r, foot = (a, c) => `V${n(f - q)}A${q} ${q} 0 0 1 ${at(a - q, f)}H${n(c + q)}A${q} ${q} 0 0 1 ${at(c, f - q)}`, arch = (a) => `V${n(y)}A${n(r)} ${n(r)} 0 0 0 ${at(a - g, y)}`;
  return `M${at(x, t + q)}A${q} ${q} 0 0 1 ${at(x + q, t)}H${n(x + W - q)}A${q} ${q} 0 0 1 ${at(x + W, t + q)}${foot(x + W, x + W - w)}${arch(x + W - w)}${foot(x + 2 * w + g, x + w + g)}${arch(x + w + g)}${foot(x + w, x)}Z`;
};
/** Two pills, one in the other: the inner one is the hole */
const oh = (x, t, f, W, i, j) => { const pill = (a, y, z, v) => { const r = v / 2; return `M${at(a, y + r)}A${n(r)} ${n(r)} 0 0 1 ${at(a + v, y + r)}V${n(z - r)}A${n(r)} ${n(r)} 0 0 1 ${at(a, z - r)}Z`; }; return pill(x, t, f, W) + pill(x + i, t + j, f - j, W - 2 * i); };
const vee = (x, t, f, W, w, p, q) => { const m = x + W / 2, a = W / 2, b = a - w, s = (a - p / 2) / (f - t); return soft([[x, t, q], [m - b, t, q], [m, t + b / s, 0], [m + b, t, q], [m + a, t, q], [m + p / 2, f, q], [m - p / 2, f, q]]); };

/**
 * The head with the name beside it, 78 high. head says where the head goes in it: x, y and its size.
 * letters is one line for all four, filled by "evenodd" because of the holes.
 */
export const name = (() => {
  // l and r: the outermost points of the head. mid: what stands at the middle of the letters
  const T = 18, k = 0.8, l = 13.43, r = 106.57, mid = 56, H = 42, t = 57 - H / 2 - T, f = t + H, O = 35, W = 41, p = 12.4, x = (r - l) * k + 10.95;
  const a = x + 3 * 11 + 2 * 9.6 + 4.4, dx = (W - p) / 2, v = a + O / 2 + ((O / 2 + 3.4) * Math.hypot(dx, H) - (O / 2) * dx) / H, b = v + W + (v - a - O / 2) - O / 2;
  return { width: n(b + O), height: 78, head: { x: n(-l * k), y: n(57 - mid * k - T), size: k }, letters: em(x, t, f, 11, 9.6, 11, 2.6) + vee(v, t, f, W, 12.6, p, 2.6) + oh(a, t - 0.5, f + 0.5, O, 11.4, 11) + oh(b, t - 0.5, f + 0.5, O, 11.4, 11) };
})();
