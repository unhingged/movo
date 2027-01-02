import { QueryClientProvider } from '@tanstack/react-query';
import { afterAll, expect, mock, test } from 'bun:test';
import { createRequire } from 'node:module';
import { createElement as h } from 'react';
import { version } from 'react-dom/package.json';

/* The moment in which movo has said that a sign-in is over, and the screens haven't been taken away yet. */
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('./net', () => ({ onNet: () => () => {} }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('./device', () => ({ DEVICE: { tv: false, tablet: false, kind: 'phone', name: 'Test', agent: 'movo' } }));
mock.module('./lent', () => ({ lent: () => null, given: () => null }));
// The package for the web is a small version ahead of react here, and it only runs with its own. The apps don't use it
const react = createRequire(import.meta.url)('react') as { version: string }, was = react.version;
react.version = version;
const { renderToString } = await import('react-dom/server');
react.version = was;
const { Opened, queries, usePerson } = await import('./client'), { meKey, NOBODY } = await import('./homes'), { put } = await import('./session');
const nora = { id: 'p1', name: 'Nora', role: 'member' } as never, key = meKey({ base: 'http://192.168.1.20:6686', now: 'p1' });
await put({ ...NOBODY, base: 'http://192.168.1.20:6686', seats: [{ id: 'p1', name: 'Nora', token: 't' }], now: 'p1', read: true }, false);
afterAll(async () => { queries.clear(); await put({ ...NOBODY, read: true }, false); });
const Name = () => h('b', null, usePerson().name), page = (gate: boolean) => renderToString(h(QueryClientProvider, { client: queries }, gate ? h(Opened, { value: nora }, h(Name)) : h(Name)));

test('who is here comes from the newest answer', () => {
  queries.setQueryData(key, { person: { ...(nora as object), name: 'Nora B' } });
  expect(page(true)).toContain('Nora B');
});
test('a screen that is built when the sign-in has just ended still has the person it was opened for', () => {
  queries.setQueryData(key, { person: null });
  expect(page(true)).toContain('Nora');
  queries.removeQueries({ queryKey: key });
  expect(page(true)).toContain('Nora');
});
test('a screen at the door has nobody, and says so', () => { expect(() => page(false)).toThrow('needs somebody'); });
