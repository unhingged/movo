import { QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, mock, test } from 'bun:test';

/* What a page asks carries the page, and is the same question as everywhere else. What is done with it: breaks.test.ts */
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('./net', () => ({ onNet: () => () => {} }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('./device', () => ({ DEVICE: { tv: false, tablet: false, kind: 'phone', name: 'Test', agent: 'movo' } }));
mock.module('./lent', () => ({ lent: () => null, given: () => null }));
mock.module('expo-router', () => ({ useIsFocused: () => true }));
const { queries } = await import('./client'), { Asker } = await import('./front');
afterEach(() => queries.clear());

test('two pages ask the same: one answer for both, one question, and each says who asks', async () => {
  const a = { on: true, rank: 0 }, b = { on: false, rank: 0 }, one = new Asker(queries, a), two = new Asker(queries, b);
  let n = 0;
  const ask = (by: InstanceType<typeof Asker>) => new QueryObserver(by, { queryKey: ['same'], queryFn: async () => ++n }), x = ask(one), y = ask(two), off = [x.subscribe(() => {}), y.subscribe(() => {})];
  await new Promise((go) => { setTimeout(go, 5); });
  expect([n, x.getCurrentResult().data, y.getCurrentResult().data, queries.getQueryData<number>(['same'])]).toEqual([1, 1, 1, 1]);
  expect([x, y].map((o) => (o.options as { spot?: unknown }).spot)).toEqual([a, b]);
  // The breaks and everything else that holds for all of them (client.ts)
  expect([x.options.networkMode, x.options.staleTime, x.options.refetchOnWindowFocus, typeof x.options.refetchOnMount]).toEqual(['always', 30_000, false, 'function']);
  off.forEach((f) => f());
});
