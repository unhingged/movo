import { expect, test } from 'bun:test';
import { folkOf, prizeOf, reasonOf } from './who';

const p = (...names: string[]) => names.map((name, id) => ({ id, name, as: null }));
test('only a prize with a name gets a sign', () => {
  for (const x of ['Won 4 Oscars', 'Nominated for 7 Oscars', 'Won 16 Emmys', 'Won 1 Golden Globe', 'Won an Oscar']) expect(prizeOf(x)).toBe(x);
  for (const x of ['3 wins and 5 nominations', '12 nominations', '1 win', '', null, undefined, 'Won 3 wins']) expect(prizeOf(x)).toBeNull();
  expect(prizeOf('Won 4 Oscars.')).toBe('Won 4 Oscars');
  expect(prizeOf('Won 4 Oscars. 31 wins and 52 nominations')).toBe('Won 4 Oscars');
});
test('the first three who are in it, and who directed a movie', () => {
  expect(folkOf({ kind: 'movie', cast: p('A', 'B', 'C', 'D'), by: p('E') })).toEqual([{ head: 'With', names: 'A, B and C' }, { head: 'Directed by', names: 'E' }]);
  // Who made a series isn't who directed it
  expect(folkOf({ kind: 'series', cast: p('A'), by: p('E') })).toEqual([{ head: 'With', names: 'A' }]);
  expect(folkOf({ kind: 'movie', cast: [], by: p('E', 'F', 'G') })).toEqual([{ head: 'Directed by', names: 'E and F' }]);
  expect(folkOf({ kind: 'series', cast: [], by: [] })).toEqual([]);
});
test('a name that has no room is left out, and not cut off', () => {
  const long = p('Alexandria Montgomery-Whitfield', 'Christopher Oyelaran-Papadopoulos', 'Jo Ng');
  expect(folkOf({ kind: 'series', cast: long, by: [] })[0]!.names).toBe('Alexandria Montgomery-Whitfield');
  expect(folkOf({ kind: 'series', cast: p('A'.repeat(80)), by: [] })[0]!.names).toBe('A'.repeat(80));
});
test('one reason: a prize, then news, then how good it is, and nothing from a movo that knows none', () => {
  expect(reasonOf({ rating: 8.43, news: 'Here since yesterday.', awards: 'Won 4 Oscars' })!.text).toBe('Won 4 Oscars');
  expect(reasonOf({ rating: 8.43, news: 'Here since yesterday.', awards: '2 wins' })!.text).toBe('Here since yesterday');
  expect(reasonOf({ rating: 8.43 })).toEqual({ text: '8.4', aloud: '8.4 out of 10', star: true });
  expect(reasonOf({ rating: null })).toBeNull();
});
