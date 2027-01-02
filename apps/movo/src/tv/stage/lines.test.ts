import { expect, test } from 'bun:test';
import { follow, without, type Kept } from './lines';

const of = (s: string) => [...s].map((key) => ({ key, it: key })), first = (s: string): Kept<string>[] => of(s).map((x) => ({ ...x, open: true, comes: '' }));
const says = (all: Kept<string>[]) => all.map((x) => (x.open ? x.key : `-${x.key}`) + (x.comes === 'opens' ? '+' : x.comes === 'fades' ? '~' : '')).join(' ');

test('one that goes closes at its place', () => {
  expect(says(follow(first('abc'), of('ac')))).toBe('a -b c');
  expect(says(follow(first('abc'), of('bc')))).toBe('-a b c');
  expect(says(follow(first('abc'), of('ab')))).toBe('a b -c');
});
test('one that comes opens at its place', () => { expect(says(follow(first('ac'), of('abc')))).toBe('a b+ c'); });
test('one goes while another comes', () => { expect(says(follow(first('ab'), of('bc')))).toBe('-a b c+'); });
test('two that stood behind each other go in their order', () => { expect(says(follow(first('abcd'), of('ad')))).toBe('a -b -c d'); });
test('the last one closes too', () => { expect(says(follow(first('a'), []))).toBe('-a'); });
test('one that closes and comes back opens again', () => {
  const gone = follow(first('ab'), of('a'));
  expect(says(gone)).toBe('a -b');
  expect(says(follow(gone, of('ab')))).toBe('a b+');
});
test('another list is there at once and fades in', () => {
  expect(says(follow(first('abc'), of('xyz')))).toBe('x~ y~ z~');
  expect(says(follow(first('abcdef'), of('axyzvw')))).toBe('a x~ y~ z~ v~ w~');
});
test('what has closed is gone, and what is open stays', () => {
  const all = follow(first('abc'), of('ac'));
  expect(says(without(all, 'b'))).toBe('a c');
  expect(says(without(all, 'a'))).toBe('a -b c');
});
test('it closes on while something else changes', () => { expect(says(follow(follow(first('abc'), of('ac')), of('a')))).toBe('a -b -c'); });
