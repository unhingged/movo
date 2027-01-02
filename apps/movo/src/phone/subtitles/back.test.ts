import { expect, test } from 'bun:test';
import { wayBack } from './back';

test('a line of the history has a way back, also after it was taken back', () => {
  const now = Date.parse('2027-01-31T12:00:00Z'), line = (days: number, undone: boolean, canUndo: boolean) => wayBack({ at: new Date(now - days * 86_400_000).toISOString(), undone, canUndo }, now);
  expect(line(1, false, true)).toBe('undo');
  // The film is gone, or the line is too old
  expect(line(1, false, false)).toBe(null);
  // movo says canUndo: false about everything that was taken back
  expect(line(1, true, false)).toBe('again');
  expect(line(31, true, false)).toBe(null);
});
