import { expect, test } from 'bun:test';
import { inkOn, lightOf, needs, pageOf, PALEST, OVER_FILM } from './bright';

/** A thumbhash of a picture without an alpha, lying: its average, and how the first waves go (0 to 15, 7.5 is none) */
function hash(average: number, much: number, waves: number[], [p, q] = [0, 0]) {
  const l = Math.round(average * 63), s = Math.round(much * 31), head = l | (Math.round((p! + 1) * 31.5) << 6) | (Math.round((q! + 1) * 31.5) << 12) | (s << 18), more = 4 | (1 << 15), acs = [...waves, ...Array<number>(40).fill(7)], b = [head & 255, (head >> 8) & 255, head >> 16, more & 255, more >> 8];
  for (let i = 0; i < 20; i++) b.push(acs[i * 2]! | (acs[i * 2 + 1]! << 4));
  return btoa(String.fromCharCode(...b));
}
const of = (average: number, much = 0, waves: number[] = []) => needs(lightOf(hash(average, much, waves)));
const lum = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), contrast = (a: number, b: number) => (lum(Math.max(a, b)) + 0.05) / (lum(Math.min(a, b)) + 0.05);
test('a dark or an ordinary picture stays as it is drawn', () => { for (const l of [0, 0.2, 0.35]) expect(of(l).deeper).toBe(0); });
test('a white one gets nearly all of it, and white words have 4.5 to 1', () => { const n = of(1); expect(n.deeper).toBeGreaterThan(0.8); expect(n.deeper).toBeLessThanOrEqual(1); expect(contrast(1, n.ground)).toBeGreaterThan(4.5); });
test('the grey of the text gets whiter with the picture, so it always has 4.5 to 1', () => {
  let was = 0;
  for (let l = 0; l <= 1.001; l += 0.05) { const { ground } = of(Math.min(1, l)), ink = Math.max(0.56, inkOn(ground)); expect(contrast(ground + (1 - ground) * ink, ground)).toBeGreaterThan(4.5); expect(ink).toBeGreaterThanOrEqual(was - 0.03); was = ink; }
  expect(Math.max(0.56, inkOn(of(0.2).ground))).toBe(0.56);
});
test('the words at the top of Home stay pale on every picture, so the name over them is the loudest', () => {
  for (let l = 0; l <= 1.001; l += 0.05) { const { ground } = of(Math.min(1, l)), seen = ground + (1 - ground) * Math.max(0.56, inkOn(ground)); expect(seen).toBeLessThan(0.76); }
  expect(PALEST).toBeLessThan(0.67); expect(inkOn(of(1).ground)).toBeLessThanOrEqual(PALEST + 0.001);
});
test('only the place of the words counts', () => {
  // The first wave goes from left to right: bright on the left or bright on the right
  const left = lightOf(hash(0.5, 0.25, [15]))!, right = lightOf(hash(0.5, 0.25, [0]))!;
  expect(left(0.05, 0.5)).toBeGreaterThan(left(0.95, 0.5)); expect(right(0.05, 0.5)).toBeLessThan(right(0.95, 0.5));
  expect(needs(left).ground).toBeGreaterThan(needs(right).ground); expect(needs(right).deeper).toBe(0);
});
test('something else than a thumbhash changes nothing', () => { expect(lightOf('')).toBeNull(); expect(lightOf('?')).toBeNull(); expect(needs(null).deeper).toBe(0); });
test('green is brighter than blue, with the same mean', () => {
  // yellow to blue: (red + green) / 2 - blue. red to green: red - green
  const at = (r: number, g: number, b: number) => lightOf(hash((r + g + b) / 3, 0, [], [(r + g) / 2 - b, r - g]))!(0.5, 0.5);
  expect(at(0.2, 0.8, 0.2)).toBeGreaterThan(at(0.2, 0.2, 0.8) + 0.3); expect(at(0.2, 0.8, 0.2)).toBeCloseTo(0.7, 1); expect(at(0.4, 0.4, 0.4)).toBeCloseTo(0.4, 1);
});
test('on the soft picture of a page every white and every quiet word has 4.5 to 1', () => {
  for (const c of [[0], [0.3], [0.6], [1]]) { const p = pageOf(lightOf(hash(c[0]!, 0, []))), ground = Math.max(0, c[0]!) * (1 - p.less); expect(contrast(1, ground)).toBeGreaterThan(4.5); expect(contrast(ground + (1 - ground) * Math.max(0.6, p.names), ground)).toBeGreaterThan(4.45); }
  expect(pageOf(null).names).toBeGreaterThan(0.7);
  expect(pageOf(lightOf(hash(1, 0, []))).names).toBeLessThan(0.73); expect(pageOf(lightOf(hash(0.2, 0, []))).names).toBeLessThan(0.65);
});
test('the scores at the right of a page get whiter where the picture is bright behind them, and never need more than white', () => {
  // From where the names begin to where they end, with the dark that a bright picture gets there
  for (const c of [0, 0.3, 0.6, 1]) for (const left of [0.56, 0.45, 0.37]) { const p = pageOf(lightOf(hash(c, 0, []))), ground = Math.min(1, c + 0.05) * left * (1 - 0.45 * p.aside); expect(p.scores).toBeLessThan(0.9); expect(contrast(ground + (1 - ground) * p.scores, ground)).toBeGreaterThan(4.5); }
  for (const c of [0, 0.3, 0.5]) expect(pageOf(lightOf(hash(c, 0, []))).aside).toBe(0);
  expect(pageOf(lightOf(hash(1, 0, []))).scores).toBeGreaterThan(pageOf(lightOf(hash(0.3, 0, []))).scores);
});
test('what is chosen on the soft picture keeps its white on an ordinary picture, and leaves enough for white words on a bright one', () => {
  expect(pageOf(lightOf(hash(0.15, 0, []))).plates).toBe(1);
  for (const c of [0, 0.3, 0.6, 1]) { const p = pageOf(lightOf(hash(c, 0, []))), ground = c * (1 - p.less), chosen = ground + (1 - ground) * 0.3 * p.plates; expect(p.plates).toBeGreaterThan(0.3); expect(contrast(chosen + (1 - chosen) * 0.91, chosen)).toBeGreaterThan(4.5); }
});
test('the small signs of a title past its words: dark only behind them on a bright picture, and then with 4.5 to 1', () => {
  for (const l of [0, 0.2, 0.35]) expect(pageOf(lightOf(hash(l, 0, []))).beside(0.56)).toBe(0);
  for (const l of [0.5, 0.7, 0.9, 1]) { const p = pageOf(lightOf(hash(l, 0, []))), ground = l * 0.465 * (1 - p.beside(0.56)), ink = Math.max(0.75, p.words); expect(contrast(ground + (1 - ground) * ink, ground)).toBeGreaterThan(4.5); }
  expect(pageOf(null).beside(0.56)).toBe(0);
  // A film can be white, so it gets what a white picture gets
  const white = pageOf(lightOf(hash(1, 0, [])));
  expect(OVER_FILM.scores).toBeGreaterThanOrEqual(white.scores - 0.01); expect(OVER_FILM.aside).toBeGreaterThanOrEqual(white.aside - 0.01); expect(OVER_FILM.beside(0.56)).toBeGreaterThanOrEqual(white.beside(0.56) - 0.01);
});
