import { expect, test } from 'bun:test';
import { cuesAt, readVtt } from './vtt';

const FILE = 'WEBVTT\n\nNOTE movo\n\n1\n00:00:01.000 --> 00:00:03.500 line:10%\n<c.white>Up here</c>\n\n00:02.000 --> 00:04.000\n<i>Tom &amp; Jerry</i>\r\nsecond line\n\n01:00:00.000 --> 01:00:01.000\nLate\n\n00:05.000 --> 00:05.000\nnothing\n';
test('reads what movo sends', () => {
  const all = readVtt(FILE);
  expect(all).toEqual([{ from: 1, to: 3.5, text: 'Up here', top: true }, { from: 2, to: 4, text: '<i>Tom & Jerry</i>\nsecond line', top: false }, { from: 3600, to: 3601, text: 'Late', top: false }]);
});
test('finds what is said now', () => {
  const all = readVtt(FILE);
  expect(cuesAt(all, 0.5)).toEqual([]);
  expect(cuesAt(all, 2.5).map((c) => c.from)).toEqual([1, 2]);
  expect(cuesAt(all, 3.6).map((c) => c.from)).toEqual([2]);
  expect(cuesAt(all, 3600.5).map((c) => c.text)).toEqual(['Late']);
  expect(cuesAt(all, 4000)).toEqual([]);
});
