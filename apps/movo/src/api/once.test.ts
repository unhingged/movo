import { expect, test } from 'bun:test';
import { once } from './once';

const page = (...ids: string[]) => ({ titles: ids.map((id) => ({ id })) });
test('a title that comes again on the next page stays where it was first', () => { expect(once([page('a', 'b', 'c'), page('c', 'd', 'a', 'e')]).map((t) => t.id)).toEqual(['a', 'b', 'c', 'd', 'e']); });
test('nothing yet', () => { expect(once(undefined)).toEqual([]); expect(once([page()])).toEqual([]); });
