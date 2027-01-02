import { expect, test } from 'bun:test';
import type { Standing } from '@/api/types';
import { asks } from './asks';

const at = (x: Partial<Standing>) => ({ kind: 'onTheWay', requestId: 'r', state: 'downloading', percent: 40, stuck: null, ...x }) as unknown as Standing;
test('a sign on a cover is only for what somebody has to answer, and only for who can', () => {
  expect(asks(at({ state: 'asked' }), true)).toBe(true);
  expect(asks(at({ state: 'nothing' }), true)).toBe(true);
  expect(asks(at({ stuck: { code: 'space' } as never }), true)).toBe(true);
  expect(asks(at({ state: 'asked' }), false)).toBe(false);
  expect(asks(at({}), true)).toBe(false);
  expect(asks(at({ kind: 'here', state: null }), true)).toBe(false);
});
