import { describe, expect, test } from 'bun:test';
import { BAR, broad, CORNER, HIGH, INFO, MENU, MENU_FOOT, NAME, OPENS, PART, room, SHOT, SIDE, SUBS_FOOT, TOOL, toolLeft, toolRight, under, UP, WIDE, WORD } from './where';

const lines = (n: number) => Math.round(n * 2);
describe('as an Apple TV has it, in lines of 1080', () => {
  test('the words, the line and the times', () => { expect([PART, NAME, BAR].map((x) => lines(x.middle))).toEqual([775, 837, 911]); expect([lines(BAR.high), lines(SIDE), lines(WIDE - SIDE), lines(BAR.times)]).toEqual([14, 80, 1840, 940]); });
  test('three round buttons, the last one ends at the right edge', () => { expect([0, 1, 2].map((i) => lines(toolLeft(i)))).toEqual([1594, 1684, 1774]); expect(lines(toolLeft(2) + TOOL.size)).toBe(1840); expect(lines(TOOL.middle)).toBe(833); });
  test('the words below, and where they go', () => { expect([WORD.top, WORD.top + WORD.high, WORD.up].map(lines)).toEqual([971, 1037, 671]); });
  test('what they open stands right under them, and below the screen before that', () => { expect(lines(OPENS.top)).toBe(781); expect(OPENS.from - UP).toBe(OPENS.top); expect(OPENS.from).toBeGreaterThanOrEqual(HIGH); expect(lines(OPENS.top + OPENS.panel)).toBe(1030); expect(SHOT.wide * 5 + SHOT.between * 4).toBe(WIDE - 2 * SIDE); });
  test('in the panel', () => { const at = (x: number) => lines(SIDE + x), down = (y: number) => lines(OPENS.top + y); expect([at(INFO.picture.left), at(INFO.left), at(WIDE - 2 * SIDE - INFO.button.right - INFO.button.wide)]).toEqual([102, 503, 1427]); expect([INFO.title, INFO.text, INFO.facts].map((x) => down(x.middle))).toEqual([831, 875, 980]); expect(down(INFO.button.top)).toBe(829); });
  test('the two buttons in it, one under the other', () => { const { top, second, high, right, wide } = INFO.button, down = (y: number) => lines(OPENS.top + y); expect([top, top + high, second, second + high].map(down)).toEqual([829, 895, 912, 978]); expect(lines(WIDE - SIDE - right)).toBe(1791); expect(lines(wide)).toBe(364); });
  test('the last line in a picture of the row', () => { expect(lines(OPENS.top + SHOT.high - SHOT.foot - SHOT.line / 2)).toBe(979); });
  test('a menu ends 20 over its button and with it at the right', () => { expect(lines(HIGH - MENU_FOOT)).toBe(780); expect(lines(WIDE - toolRight(0))).toBe(1660); expect(toolLeft(0) + TOOL.size).toBe(WIDE - toolRight(0)); expect([lines(MENU.wide), lines(MENU.high)]).toEqual([448, 409]); });
});
describe('the time under the place of the film', () => {
  const now = '1:05:00', left = '-1:44:00', line = WIDE - 2 * SIDE;
  test('its middle stands there', () => { expect(under(0.4, now, left) + broad(now) / 2).toBeCloseTo(0.4 * line); });
  test('it never leaves the line', () => { expect(under(0, now, left)).toBe(0); expect(under(0.001, now, left)).toBe(0); });
  test('nor runs into the one at the right end', () => { for (const p of [0.9, 0.97, 1]) expect(under(p, now, left) + broad(now)).toBeLessThanOrEqual(line - broad(left) - 11.9); });
});
describe('nothing stands on something else', () => {
  test('what comes by itself ends over the buttons and the name of the chosen one', () => { expect(HIGH - CORNER.foot - CORNER.up).toBeLessThanOrEqual(PART.middle - PART.line / 2 - 6); });
  test('the subtitles too', () => {
    const foot = (x: Partial<Parameters<typeof room>[0]>) => HIGH - SUBS_FOOT - room({ ui: true, low: false, skip: false, menu: null, card: false, ...x }).up;
    expect(foot({})).toBeLessThan(PART.middle - PART.line / 2); expect(foot({ low: true })).toBeLessThan(WORD.up); expect(foot({ ui: false })).toBe(HIGH - SUBS_FOOT);
    for (const i of [0, 1, 2]) expect(WIDE - room({ ui: true, low: false, skip: false, menu: i, card: false }).right).toBeLessThan(WIDE - toolRight(i) - MENU.wide);
  });
});
