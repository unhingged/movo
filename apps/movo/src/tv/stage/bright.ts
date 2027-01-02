/* How much darker a picture has to get where the words of Home stand on it. Most need nothing: only a very bright one gets more than it is drawn with. */

const lit = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), dull = (l: number) => (l <= 0.00304 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055), in1 = (v: number) => Math.max(0, Math.min(1, v));
/** A thumbhash, as how bright the picture is from place to place: the grey that is as bright to the eye as its colour there. Green counts for much more than blue, so their mean would say too little. x, y: 0 to 1. null: it isn't one. */
export function lightOf(hash: string): ((x: number, y: number) => number) | null {
  let b: number[];
  try { b = Array.from(atob(hash), (c) => c.charCodeAt(0)); } catch { return null; }
  if (b.length < 6) return null;
  const head = b[0]! | (b[1]! << 8) | (b[2]! << 16), more = b[3]! | (b[4]! << 8), clear = head >> 23, lies = more >> 15, nx = Math.max(3, lies ? (clear ? 5 : 7) : more & 7), ny = Math.max(3, lies ? more & 7 : clear ? 5 : 7);
  let n = (clear ? 6 : 5) * 2;
  // Its three parts: how light it is, from yellow to blue, and from red to green
  const part = (base: number, wide: number, high: number, much: number) => {
    const waves: [number, number, number][] = [];
    for (let y = 0; y < high; y++) for (let x = y ? 0 : 1; x * high < wide * (high - y); x++, n++) waves.push([x, y, ((((b[n >> 1] ?? 0) >> ((n & 1) * 4)) & 15) / 7.5 - 1) * much]);
    return (px: number, py: number) => base + waves.reduce((s, [x, y, a]) => s + 2 * a * Math.cos(Math.PI * x * px) * Math.cos(Math.PI * y * py), 0);
  };
  const l = part((head & 63) / 63, nx, ny, ((head >> 18) & 31) / 31), p = part(((head >> 6) & 63) / 31.5 - 1, 3, 3, (((more >> 3) & 63) / 63) * 1.25), q = part(((head >> 12) & 63) / 31.5 - 1, 3, 3, (((more >> 9) & 63) / 63) * 1.25);
  return (x, y) => { const L = l(x, y), Q = q(x, y), blue = L - (2 / 3) * p(x, y), red = (3 * L - blue + Q) / 2; return in1(dull(0.2126 * lit(in1(red)) + 0.7152 * lit(in1(red - Q)) + 0.0722 * lit(in1(blue)))); };
}

/** No ground may be lighter than this. White words stand on it with more than 4.5 to 1. */
export const MOST = 0.42;
/** The soft picture under the rows stays below that, so there is room for the white of what is chosen on it (Plate.tsx), which takes so much at its strongest. */
const UNDER = 0.31, PLATE = 0.3;
/** Where pale words stand on the soft picture when the page is at rest, from the left, from above: the line of seasons, the names of the rows, and the words under what lies in a row. Below its middle the soft picture gets darker (TITLE.soft in sizes.ts). */
const PALE = [[0.03, 0.4, 0.17, 0.25], [0.03, 0.25, 0.17, 0.95], [0.03, 0.97, 0.48, 0.95]] as const, shade = (y: number) => 1 - 0.85 * Math.max(0, (y - 0.556) / 0.444);
/** Where the words lie, from above, how much of the picture is left there under the dark that is always drawn, and how light the ground may be. Measured on white. */
interface Place { top: number; end: number; left: number; most: number; /** So much the second dark (Wall.tsx) takes away at its strongest there */ full: number }
/** The same pale words on both: an Apple TV has them so, and white ones would be louder than the name over them. At the top of Home the drawn dark is thinner than on a page, so there the second one is stronger (DEEPER). */
const HOME: Place = { top: 0.46, end: 0.63, left: 0.735, most: 0.3, full: 0.595 }, PAGE: Place = { top: 0.68, end: 0.81, left: 0.4, most: 0.3, full: 0.42 }, /** The scores and the names at the right of a page. The dark from below (TITLE.below) is weaker where they begin than where they end. A bright picture gets one more there: full is how much that takes at its strongest */ SCORES = { from: 0.73, to: 0.96, top: 0.72, end: 0.9, left: (y: number) => 0.37 + Math.max(0, 0.82 - y) * 1.9, most: 0.33, full: 0.45 };
/** The line over the buttons of a title goes on past its words, and a long sentence hangs down beside the buttons. The dark behind the words ends before it, and the one from below leaves as much as it does at the right of the page */ const BESIDE = { from: 0.39, top: 0.77, end: 0.9, most: 0.32 };
/** Where the lines of text end, as parts of the screen: there the drawn dark is thinnest, and leaves so much of the picture. */
const FROM = 0.2, TO = 0.39, /** What a thumbhash doesn't know: small bright things */ UNSURE = 0.05;
/** deeper: how much of the second dark a picture needs, 0 for most, 1 for a white one. ground: how light it is behind the words after that. */
export function needs(light: ((x: number, y: number) => number) | null, { top: from, end, left, most, full }: Place = HOME): { deeper: number; ground: number } {
  if (!light) return { deeper: 0, ground: most };
  let top = 0;
  for (let x = FROM; x <= TO + 0.001; x += 0.0475) for (let y = from; y <= end + 0.001; y += 0.0425) top = Math.max(top, light(x, y));
  const under = Math.min(1, top + UNSURE) * left, deeper = Math.max(0, Math.min(1, (1 - most / under) / full));
  return { deeper, ground: under * (1 - full * deeper) };
}
/** How white words have to be on a ground like that for 4.6 to 1. 0 to 1 */
export const inkOn = (ground: number) => Math.max(0, Math.min(1, (dull(Math.min(1, 4.6 * (lit(ground) + 0.05) - 0.05)) - ground) / (1 - ground)));

/** How white the words at the top of Home are on the lightest ground they can have: under a white picture, and while a film plays. A yellow or a white one leaves a little more light between the letters than was worked out */
export const PALEST = inkOn(HOME.most + 0.015);
/** The page of a title. words: how white they are at the top, at least. less: how much darker the soft picture under the rows is than the picture itself, so white words can be read everywhere on it. names: how white the quiet ones on that have to be. plates: how much of its white what is chosen there may have, 1 for all of it. scores: the same for what stands at the right, who said how good it is and who is in it. aside: how much dark that needs behind it, 0 for most. beside: how much dark the small signs need where they go on past the words and end at such a part of the screen, 0 for most */
export function pageOf(light: ((x: number, y: number) => number) | null) {
  const { deeper, ground } = needs(light, PAGE);
  let all = light ? 0 : 1, pale = light ? 0 : 1, right = 0;
  if (light) for (let x = SCORES.from; x <= SCORES.to; x += 0.046) for (let y = SCORES.top; y <= SCORES.end; y += 0.04) right = Math.max(right, in1(light(x, y) + UNSURE) * SCORES.left(y));
  if (light) for (let x = 0.03; x < 1; x += 0.094) for (let y = 0.03; y < 1; y += 0.094) all = Math.max(all, light(x, y));
  if (light) for (const [a, b, c, d] of PALE) for (let x = a; x <= b + 0.001; x += (b - a) / 4) for (let y = c; y <= d + 0.001; y += (d - c) / 4) pale = Math.max(pale, (light(x, y) + UNSURE / 2) * shade(y));
  const less = light ? Math.max(LESS, 1 - UNDER / Math.max(all, 0.01)) : 1 - UNDER, under = Math.min(UNDER, pale * (1 - less)), aside = light ? in1((1 - SCORES.most / Math.max(right, 0.01)) / SCORES.full) : 0;
  if (!light) right = SCORES.left(SCORES.top);
  return { deeper, words: inkOn(ground), aside, scores: inkOn(right * (1 - SCORES.full * aside)), beside: (to: number) => {
    if (!light) return 0;
    let most = 0;
    for (let x = BESIDE.from; x <= to + 0.034; x += 0.034) for (let y = BESIDE.top; y <= BESIDE.end + 0.001; y += 0.03) most = Math.max(most, in1(light(x, y) + UNSURE) * SCORES.left(y));
    return Math.max(0, 1 - BESIDE.most / Math.max(most, 0.01));
  }, less, names: inkOn(under + 0.04), plates: Math.min(1, Math.max(0, (MOST - all * (1 - less)) / (1 - all * (1 - less)) / PLATE)) };
}
/** An Apple TV takes a tenth of the light away from every picture. */
const LESS = 0.1;

const known = new Map<string, ReturnType<typeof needs>>(), pages = new Map<string, ReturnType<typeof pageOf>>(), ears = new Set<() => void>(), PLAIN = needs(null), BLANK = pageOf(null);
/** While a film runs, the page is made for a white picture: nobody knows how bright a film gets. */
export const OVER_FILM = pageOf(() => 1);
/** Until a picture is measured nothing is added to its dark, and the words are as white as the lightest ground asks for. */
export const lightUnder = (id: string) => known.get(id) ?? PLAIN;
export const isMeasured = (id: string) => pages.has(id);
export const pageUnder = (id: string) => pages.get(id) ?? BLANK;
export function measured(id: string, hash: string) { const light = lightOf(hash); known.set(id, needs(light)); pages.set(id, pageOf(light)); ears.forEach((f) => f()); }
export const onMeasured = (f: () => void) => { ears.add(f); return () => { ears.delete(f); }; };
