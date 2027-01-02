import { describe, expect, test } from 'bun:test';
import { cutAt, sheets } from './cut';
import { cornerAt, spotOf } from './spot';

const s = { url: '/api/play/s/x/strip', every: 10, wide: 320, high: 180, across: 5, down: 5, count: 280 };
describe('small pictures', () => {
  test('row by row from the upper left', () => {
    expect(cutAt(s, 0)).toEqual({ sheet: 0, column: 0, row: 0 });
    expect(cutAt(s, 71)).toEqual({ sheet: 0, column: 2, row: 1 });
    expect(cutAt(s, 250)).toEqual({ sheet: 1, column: 0, row: 0 });
  });
  test('the nearest one, and never one that isn\'t there', () => {
    expect(cutAt(s, 14.9).column).toBe(1);
    expect(cutAt(s, 15).column).toBe(2);
    expect(cutAt(s, 99999)).toEqual({ sheet: 11, column: 4, row: 0 });
    expect(cutAt(s, -3)).toEqual({ sheet: 0, column: 0, row: 0 });
  });
  test('as many sheets as there are pictures for', () => {
    expect(sheets(s)).toBe(12);
  });
});
describe('the small window', () => {
  test('stands where the drawing has it', () => {
    expect(spotOf('br', 402, 874, false)).toEqual({ width: 224, height: 126, left: 166, top: 650 });
    expect(spotOf('tl', 402, 874, false)).toEqual({ width: 224, height: 126, left: 12, top: 108 });
    expect(spotOf('br', 402, 874, true).top).toBe(630);
    expect(spotOf('br', 1210, 834, false)).toEqual({ width: 320, height: 180, left: 866, top: 630 });
    expect(spotOf('bl', 1210, 834, false).left).toBe(284);
    expect(spotOf('tl', 834, 1210, false)).toEqual({ width: 320, height: 180, left: 124, top: 84 });
  });
  test('falls into the nearest corner', () => {
    expect(cornerAt(100, 200, 402, 874)).toBe('tl');
    expect(cornerAt(300, 700, 402, 874)).toBe('br');
  });
});
