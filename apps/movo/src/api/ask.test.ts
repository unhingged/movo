import { afterAll, beforeEach, expect, mock, test } from 'bun:test';
import { keepPreviousData, QueryObserver } from '@tanstack/react-query';

/* A question that follows what somebody types ends with the next one, and that says nothing about whether movo is there. Everything is real but the device and the network. */
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('./net', () => ({ onNet: () => () => {} }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('./device', () => ({ DEVICE: { tv: false, tablet: false, kind: 'phone', name: 'Test', agent: 'movo' } }));
mock.module('./lent', () => ({ lent: () => null, given: () => null }));
const { put } = await import('./session'), { ask, ApiProblem, queries } = await import('./client'), { NOBODY } = await import('./homes'), { forgetWay, wayNow } = await import('./reach');

const real = globalThis.fetch, open = new Map<string, { answer: (body: unknown) => void; stopped: boolean }>(), soon = () => new Promise((r) => setTimeout(r, 5));
beforeEach(async () => {
  queries.clear(); open.clear();
  globalThis.fetch = ((url: string, { signal }: RequestInit) => new Promise((go, no) => {
    const one = { answer: (body: unknown) => go(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })), stopped: false }, end = () => { one.stopped = true; no(new Error('aborted')); };
    open.set(decodeURIComponent(url.split('q=')[1]!), one); if (signal?.aborted) end(); else signal?.addEventListener('abort', end);
  })) as unknown as typeof fetch;
  await put({ ...NOBODY, read: true, base: 'https://home.example', seats: [{ id: 'p1', name: 'Lili', token: 'token' }], now: 'p1' }); forgetWay();
});
afterAll(async () => { globalThis.fetch = real; queries.clear(); await put({ ...NOBODY, read: true }); });

test('a question that was taken back ends on the network too, and movo still counts as there', async () => {
  const stop = new AbortController(), said = ask('/discover/search?q=dune', stop.signal).catch((e: unknown) => e); await soon(); stop.abort();
  const e = await said; expect(e).toBeInstanceOf(ApiProblem); expect([(e as { code: string }).code, open.get('dune')!.stopped, wayNow().lost]).toEqual(['stopped', true, null]);
});
test('also when that happens before it has gone out', async () => {
  const stop = new AbortController(), said = ask('/discover/search?q=dune', stop.signal).catch((e: { code: string }) => e.code); stop.abort(); await soon();
  expect([await said, open.get('dune')?.stopped ?? true]).toEqual(['stopped', true]);
});
test('the next words take the place of the ones before, whose answer never shows', async () => {
  const of = (q: string) => ({ queryKey: ['titles', 'search', q], queryFn: ({ signal }: { signal: AbortSignal }) => ask<string>(`/discover/search?q=${encodeURIComponent(q)}`, signal), placeholderData: keepPreviousData }), seen: unknown[] = [];
  const box = new QueryObserver(queries, of('hos')), off = box.subscribe((r) => { if (r.data && r.data !== seen.at(-1)) seen.push(r.data); });
  await soon(); box.setOptions(of('hős')); await soon();
  expect([open.get('hos')!.stopped, open.get('hős')!.stopped]).toEqual([true, false]);
  open.get('hős')!.answer('for hős'); await soon(); open.get('hos')!.answer('for hos'); await soon();
  expect(seen).toEqual(['for hős']); off();
});
