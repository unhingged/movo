import { expect, test } from 'bun:test';
import { keepTvLink, readTvLink, takeTvLink } from './tv-link';

const home = 'http://192.168.1.20:6686', other = 'http://192.168.1.30:6686', code = '4K7M2P';

test('every way to write a link that lets a TV in', () => {
  expect(readTvLink('movo://tv/4K7M2P')).toEqual({ code, base: null });
  expect(readTvLink('movo://tv?code=4K7M2P')).toEqual({ code, base: null });
  expect(readTvLink(`${home}/tv?code=4K7M2P`)).toEqual({ code, base: home });
  expect(readTvLink(`${home}/tv/4K7M2P`)).toEqual({ code, base: home });
  expect(readTvLink(`movo://tv?link=${encodeURIComponent(`${home}/tv?code=4K7M2P`)}`)).toEqual({ code, base: home });
  expect(readTvLink('movo://tv')).toEqual({ code: '', base: null });
});
test('other links are none', () => {
  for (const x of ['movo://join?link=x', '/requests', `${home}/join/K7M4#abcdefghij`, `${home}/tv`, 'movo://tv?link=nonsense', `movo://tv?link=${encodeURIComponent('movo://tv/4K7M2P')}`, 'movo://tv?link=http%3A%2F%2Fexample.com%2Ftv%3Fcode%3D4K7M2P']) expect(readTvLink(x)).toBeNull();
});
test('it waits for somebody to sign in, and opens once', () => {
  keepTvLink({ code, base: home });
  expect(takeTvLink(home)?.code).toBe(code);
  expect(takeTvLink(home)).toBeNull();
  keepTvLink({ code, base: null });
  expect(takeTvLink(other)?.code).toBe(code);
  expect(takeTvLink(other)).toBeNull();
});
test('another movo never gets it, the right one still does', () => {
  keepTvLink({ code, base: home });
  expect(takeTvLink(other)).toBeNull();
  expect(takeTvLink(null)).toBeNull();
  expect(takeTvLink(home)?.code).toBe(code);
});
test('a newer link takes the place of an older one, and an old one is over', () => {
  keepTvLink({ code: 'AAAAAA', base: null }, 0); keepTvLink({ code, base: null }, 1000);
  expect(takeTvLink(home, 2000)?.code).toBe(code);
  keepTvLink({ code, base: home }, 0);
  expect(takeTvLink(home, 10 * 60_000)).toBeNull();
  expect(takeTvLink(home, 1)).toBeNull();
});
