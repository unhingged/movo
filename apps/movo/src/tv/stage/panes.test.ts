import { describe, expect, test } from 'bun:test';
import { HOLD, INK, made, through } from './panes';

const light = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
/** How well a white that is a little see-through can be read on a grey */
const reads = (white: number, ground: number) => (light(ground + (255 - ground) * white) + 0.05) / (light(ground) + 0.05);

describe('what the side menu is made of', () => {
  test('glass on an Apple TV that has it, a blur on an older one', () => { expect(made({ apple: true, real: true, less: false })).toBe('glass'); expect(made({ apple: true, real: false, less: false })).toBe('blur'); });
  test('less transparency is always solid', () => { expect(made({ apple: true, real: true, less: true })).toBe('solid'); expect(made({ apple: true, real: false, less: true })).toBe('solid'); });
  test('an Android TV is always solid', () => { expect(made({ apple: false, real: false, less: false })).toBe('solid'); });
});
describe('words on the glass', () => {
  test('the entries and the time can be read on every grey there is, white too', () => { for (let b = 0; b <= 255; b++) for (const white of [INK.rest, INK.time.clear]) expect(reads(white, through(b))).toBeGreaterThanOrEqual(4.5); });
  test('without the layer that holds back they could not', () => { expect(reads(INK.rest, 14 + 255 * 0.44)).toBeLessThan(4.5); });
  test('what is dark enough stays as the glass makes it', () => { expect(through(0)).toBe(14); expect(through(100)).toBe(58); expect(through(255)).toBeLessThan(HOLD.to + 12); });
  test('the time on the solid ground is as it was', () => { expect(INK.time.solid).toBe(0.55); expect(reads(INK.time.solid, 20)).toBeGreaterThanOrEqual(4.5); });
});
