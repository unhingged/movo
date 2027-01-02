import { describe, expect, test } from 'bun:test';
import { blend } from './gradient';
import { cover, once, window } from './opening';

describe('opening a page from its cover', () => {
  test('two quick presses open it once, also on two covers', () => {
    let at = 10_000, went: string[] = [];
    const now = () => at, one = once(() => went.push('one'), now), two = once(() => went.push('two'), now);
    one(); at += 80; one(); two();
    expect(went).toEqual(['one']);
    at += 500; two();
    expect(went).toEqual(['one', 'two']);
  });
  test('a clock that was put back closes nothing', () => {
    let at = 900_000, n = 0;
    const press = once(() => n++, () => at);
    press(); at = 5_000; press();
    expect(n).toBe(2);
  });
});

describe('a picture that covers its page', () => {
  test('on a phone it is as high as the page, on a wide tablet as wide', () => {
    expect(cover(2 / 3, 400, 900)).toEqual({ x: -100, y: 0, width: 600, height: 900 });
    expect(cover(2 / 3, 1000, 800)).toEqual({ x: 0, y: 0, width: 1000, height: 1500 });
    expect(cover(1, 400, 900)).toEqual({ x: -250, y: 0, width: 900, height: 900 });
  });
});

describe('a cover that grows into its page on Android', () => {
  const from = { x: 200, y: 500, w: 120, h: 180 }, W = 400, H = 800, tall = Math.max(H, from.h / (from.w / W));
  // What is seen of it: its box, and its foot is cut off
  const box = (t: number) => { const b = window(t, from, W, H, tall); return { left: b.x, top: b.y, right: b.x + W * b.scale, bottom: b.y + (tall - b.cut) * b.scale, fill: b.fill }; };
  test('it begins on the cover and ends as the page', () => {
    const a = box(0), z = box(1);
    [a.left - 200, a.top - 500, a.right - 320, a.bottom - 680, a.fill - 1, z.left, z.top, z.right - W, z.bottom - H].forEach((n) => expect(n).toBeCloseTo(0));
  });
  test('the cover under it is never seen on the way, and no ground shows below its copy', () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const b = box(t), wide = b.right - b.left;
      expect(b.left <= 200.001 && b.top <= 500.001 && b.right >= 319.999 && b.bottom >= 679.999).toBe(true);
      expect(wide * 1.5 * b.fill).toBeGreaterThanOrEqual(b.bottom - b.top - 0.001);
    }
  });
});

describe('a gradient in CSS', () => {
  test('down, up and sideways, with and without places', () => {
    expect(blend(['#000', '#fff'])).toBe('linear-gradient(to bottom, #000 0%, #fff 100%)');
    expect(blend(['a', 'b', 'c'], [0, 0.43, 1])).toBe('linear-gradient(to bottom, a 0%, b 43%, c 100%)');
    expect(blend(['a', 'b'], null, { x: 0, y: 1 }, { x: 0, y: 0 })).toBe('linear-gradient(to top, a 0%, b 100%)');
    expect(blend(['a', 'b'], null, [0, 0], [1, 0])).toBe('linear-gradient(to right, a 0%, b 100%)');
  });
  test('the slant of a cover', () => expect(blend(['a', 'b'], null, { x: 0.2, y: 0 }, { x: 0.8, y: 1 })).toStartWith('linear-gradient(158deg, '));
});
