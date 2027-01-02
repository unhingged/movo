import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, mock, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createElement as h, useState } from 'react';
import { version } from 'react-dom/package.json';

/* Going through a row as large cards asks no indexer. They allow only so many questions a day, and twelve titles would be gone through in a few seconds. */
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: true }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('@/kit/talk', () => ({ toast: () => {} }));
mock.module('@/api/net', () => ({ onNet: () => () => {} }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('@/api/device', () => ({ DEVICE: { tv: true, tablet: false, kind: 'tv', name: 'Test', agent: 'movo' } }));
mock.module('@/api/lent', () => ({ lent: () => null, given: () => null }));
const react = createRequire(import.meta.url)('react') as { version: string }, was = react.version;
react.version = version;
const { renderToString } = await import('react-dom/server');
react.version = was;
const { Looks, useLast, useTitleAsk } = await import('@/api/requests');
const asked = (open?: boolean) => {
  const client = new QueryClient(), Page = () => { useTitleAsk('m-1', true); return null; };
  renderToString(h(QueryClientProvider, { client }, open === undefined ? h(Page) : h(Looks, { value: open }, h(Page))));
  return client.getQueryCache().getAll().map((q) => q.queryKey);
};

test('a card asks without the indexers, and the page it opens to asks with them', () => {
  expect(asked(false)).toEqual([['requests', 'title', 'm-1', false]]);
  expect(asked(true)).toEqual([['requests', 'title', 'm-1', true]]);
  expect(asked()).toEqual([['requests', 'title', 'm-1', true]]);
});
test('while the page asks again the last answer stands, a failure too, and never that of another title', () => {
  const no = { data: undefined, errorUpdateCount: 0 }, card = { data: 'card', errorUpdateCount: 0 }, page = { data: 'page', errorUpdateCount: 0 }, fails = { data: undefined, errorUpdateCount: 1 }, said: unknown[] = [];
  const turns: [string, typeof no | typeof card][] = [['m-1', no], ['m-1', card], ['m-1', no], ['m-1', page], ['m-1', fails], ['m-1', no], ['m-2', no], ['m-2', card]];
  const Page = () => { const [n, next] = useState(0); said.push(useLast(...turns[n]!)); if (n < turns.length - 1) next(n + 1); return null; };
  renderToString(h(Page));
  expect(said).toEqual([no, card, card, page, fails, fails, no, card]);
});
test('there is only one way to ask with the indexers, so nothing on a card can go around it', () => {
  const at = join(import.meta.dir, '..'), all = (readdirSync(at, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
  expect(all.filter((f) => /look=true/.test(readFileSync(join(at, f), 'utf8')))).toEqual(['api/requests.ts']);
});
test('the pages beside the open card are made without the indexers too', () => {
  const large = readFileSync(join(import.meta.dir, 'large.tsx'), 'utf8');
  // Only what somebody has opened to the page is in the list, and every page in a card lies inside of it
  expect(large.match(/<TitlePage /g)).toHaveLength(1);
  expect(large).toContain('<Looks value={looks}>');
  expect(large.match(/setLooks\(/g)).toHaveLength(1);
});
