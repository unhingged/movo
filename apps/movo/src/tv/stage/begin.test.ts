import { expect, test } from 'bun:test';
import { firstOf } from './begin';

const four = ['One two ', 'three four ', 'five six ', 'seven eight'];
test('a text that fits stands there as it is', () => { expect(firstOf(four.slice(0, 3), 3, false)).toBeUndefined(); expect(firstOf([], 3, false)).toBeUndefined(); expect(firstOf(['One'], 3, false)).toBeUndefined(); });
test('of a longer one the last line goes on, so it ends with dots and not in the middle of nowhere', () => { expect(firstOf(four, 3, false)).toEqual({ whole: ['One two', 'three four'], last: 'five six seven eight' }); });
test('when even more of it was left out it is longer too', () => { expect(firstOf(four.slice(0, 3), 3, true)).toEqual({ whole: ['One two', 'three four'], last: 'five six \u2026' }); });
test('one line alone', () => { expect(firstOf(four, 1, false)).toEqual({ whole: [], last: 'One two three four' }); });
