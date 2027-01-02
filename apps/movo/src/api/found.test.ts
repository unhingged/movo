import { expect, test } from 'bun:test';
import { homesAnswer, isOne, type Found } from './found';

const movo = (base: string, more: Partial<Found> = {}): Found => ({ base, version: '0.3.0', name: 'Home', ready: true, ...more }), KEY = { n: 'one', e: 'AQAB' }, OTHER = { n: 'two', e: 'AQAB' };

test('one movo at two addresses is one home, and its key says so', () => {
  expect(isOne(movo('http://movo.local:6686', { key: KEY }), movo('http://192.168.1.20:6686', { key: KEY }))).toBe(true);
  expect(isOne(movo('http://192.168.1.20:6686', { key: KEY }), movo('http://192.168.1.44:6686', { key: KEY }))).toBe(true);
});
test('two homes stay two, also when both were never given a name', () => {
  expect(isOne(movo('http://192.168.1.20:6686', { key: KEY }), movo('http://192.168.1.44:6686', { key: OTHER }))).toBe(false);
  expect(isOne(movo('http://movo.local:6686', { key: KEY }), movo('http://192.168.1.44:6686', { key: OTHER }))).toBe(false);
  expect(isOne(movo('http://192.168.1.20:6686'), movo('http://192.168.1.44:6686'))).toBe(false);
  expect(isOne(movo('http://192.168.1.20:6686', { key: KEY }), movo('http://movo.local:6686'))).toBe(false);
});
test('an older movo without a key: the same name and version, at its numbers and at a name', () => {
  expect(isOne(movo('http://movo.local:6686'), movo('http://192.168.1.20:6686'))).toBe(true);
  expect(isOne(movo('http://movo:6686'), movo('http://192.168.1.20:6686', { version: '0.2.0' }))).toBe(false);
  expect(isOne(movo('http://movo.local:6686'), movo('http://192.168.1.20:6686', { name: "Mum and Dad's" }))).toBe(false);
});
test('how many answer', () => { expect([2, 3, 7].map(homesAnswer)).toEqual(['Two homes answer', 'Three homes answer', '7 homes answer']); });
