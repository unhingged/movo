import { expect, test } from 'bun:test';
import { readLetIn } from './let-in';

const kim = { id: 'p1', name: 'Kim' }, none = new Headers(), cookie = new Headers({ 'Set-Cookie': 'movo=ab%2Bc; max-age=7776000; path=/; samesite=lax; httponly' });
const read = (data: unknown, headers: Headers) => { const r = readLetIn(data, headers); return r && [r.person.name, r.token] as [string, string]; };

test('a movo that knows apps gives a token', () => {
  expect(read({ person: kim, token: 't1' }, none)).toEqual(['Kim', 't1']);
  expect(read({ person: kim, new: true, token: 't2' }, none)).toEqual(['Kim', 't2']);
});
test('an older one gives a cookie', () => {
  expect(read(kim, cookie)).toEqual(['Kim', 'ab+c']);
  expect(read({ person: kim, new: true }, cookie)).toEqual(['Kim', 'ab+c']);
});
test('neither of them is no sign-in', () => {
  expect(read(kim, none)).toBeNull();
  expect(read(null, cookie)).toBeNull();
});
