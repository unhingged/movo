import { afterAll, afterEach, beforeEach, expect, jest, mock, test } from 'bun:test';

/* The device has two ways to ask, and the connections of one of them can be dead after a sleep. The network, the two ways and the clock are made up. That an iPhone really gives each way connections of its own was seen in the simulator. */
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('./net', () => ({ onNet: () => () => {} }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('./device', () => ({ DEVICE: { tv: false, tablet: false, kind: 'phone', name: 'Test', agent: 'movo' } }));
mock.module('./lent', () => ({ lent: () => null, given: () => null }));
const { forgetWays, isDead, otherWay, over, WAIT } = await import('./beside'), { api, queries } = await import('./client'), { put } = await import('./session'), { NOBODY } = await import('./homes'), { forgetWay, knock, wayNow } = await import('./reach');

const HOME = 'https://home.example', realFetch = globalThis.fetch, realX = globalThis.XMLHttpRequest;
const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); }, pass = async (s: number) => { await settle(); for (let n = 0; n < s * 10; n++) { jest.advanceTimersByTime(100); await settle(); } };
interface Out { way: 'fetch' | 'other'; what: string; at: number; ended?: number }
let out: Out[] = [], from = 0, /** Until when what fetch sends gets no answer */ silent = 0, takes: (o: Out) => number = () => 50;
const now = () => Date.now() - from, secs = (o: Out) => Math.round(o.at / 100) / 10;
/** How many were on their way at the same time, of these */
const most = (is: (o: Out) => boolean) => { const all = out.filter(is); return Math.max(0, ...all.map((a) => all.filter((b) => b.at <= a.at && a.at < (b.ended ?? Infinity)).length)); };
function send(way: Out['way'], method: string, url: string, signal: AbortSignal | null | undefined): Promise<string> {
  const o: Out = { way, what: `${method} ${url.replace(/^https?:\/\/[^/]+\/api/, '')}`, at: now() }; out.push(o);
  return new Promise((go, no) => {
    const ms = takes(o), at = Math.max(ms, way === 'fetch' ? silent - Date.now() + 50 : 0);
    const t = setTimeout(() => { o.ended = now(); go(o.what.endsWith('/me') ? '{"person":{"id":"p1","name":"Nora","role":"owner"},"setupDone":true,"serverName":"","version":"0.5.0"}' : '{"ok":true}'); }, at);
    signal?.addEventListener('abort', () => { clearTimeout(t); o.ended ??= now(); no(new Error('aborted')); });
  });
}
class Other { status = 200; responseText = ''; responseURL = ''; withCredentials = true; onload?: () => void; onabort?: () => void; onerror?: () => void; #m = ''; #u = ''; #stop = new AbortController();
  open(m: string, u: string) { this.#m = m; this.#u = u; } setRequestHeader() {} getAllResponseHeaders() { return 'x-a: 1\r\nx-b: 2\r\n'; }
  send() { send('other', this.#m, this.#u, this.#stop.signal).then((t) => { this.responseText = t; this.responseURL = this.#u; this.onload?.(); }, () => this.onabort?.()); } abort() { this.#stop.abort(); } }
beforeEach(async () => {
  jest.useFakeTimers(); queries.clear(); forgetWay(); forgetWays(); out = []; silent = 0; takes = () => 50; from = Date.now();
  await put({ ...NOBODY, read: true, base: HOME, seats: [{ id: 'p1', name: 'Nora', token: 't' }], now: 'p1' }, false);
  globalThis.fetch = (async (url: string, how: RequestInit) => { const text = await send('fetch', how.method ?? 'GET', url, how.signal); return { ok: true, status: 200, headers: new Headers(), text: async () => text }; }) as never;
  globalThis.XMLHttpRequest = Other as never;
});
afterEach(() => { queries.clear(); forgetWay(); forgetWays(); jest.useRealTimers(); });
afterAll(async () => { globalThis.fetch = realFetch; globalThis.XMLHttpRequest = realX; await put({ ...NOBODY, read: true }, false); });
const asks = (path: string, method: 'GET' | 'PUT' = 'GET') => { const r: { at?: number; no?: boolean } = {}; api(method, path as `/${string}`).then(() => { r.at = Math.round(now() / 100) / 10; }, () => { r.no = true; }); return r; };

test('the old connection is silent for six seconds: after two and a half the page is right, nobody says anything, and then fetch has its place again', async () => {
  silent = Date.now() + 6000;
  const page = ['/a', '/b', '/c', '/d'].map((p) => asks(p)); void knock();
  await pass(3);
  expect(page.every((p) => p.at !== undefined && p.at <= 2.6)).toBe(true);
  expect([wayNow().reach, wayNow().lost, isDead()]).toEqual(['here', null, HOME]);
  const later = asks('/e'); await pass(0.5);
  expect([later.at, out.filter((o) => o.what === 'GET /e').map((o) => o.way)]).toEqual([3.1, ['other']]);
  await pass(4); expect(isDead()).toBe('');
  asks('/f'); await pass(0.5); expect(out.filter((o) => o.what === 'GET /f').map((o) => o.way)).toEqual(['fetch']);
  // What fetch still had on its way ended with the answer
  expect(out.filter((o) => o.ended === undefined)).toEqual([]);
});
test('what changes something is never sent twice, and goes over the way that works', async () => {
  silent = Date.now() + 6000;
  const old = asks('/old', 'PUT'); void knock(); await pass(3);
  const fresh = asks('/fresh', 'PUT'); await pass(0.5);
  expect([old.at, fresh.at]).toEqual([undefined, 3.1]);
  await pass(4);
  expect(['PUT /old', 'PUT /fresh'].map((w) => out.filter((o) => o.what === w).map((o) => o.way))).toEqual([['fetch'], ['other']]);
  expect(old.at).toBeDefined();
});
test('movo is slow but there, every answer takes three to eight seconds: at most one more short question at a time, one a minute, and nothing else twice', async () => {
  let n = 0; takes = () => 3000 + ((n++ * 1700) % 5001);
  for (let i = 0; i < 12; i++) { asks(`/p${i}`); await pass(5); }
  expect(most((o) => o.what === 'GET /me' && o.way === 'other')).toBe(1);
  expect(most((o) => o.what === 'GET /me')).toBeLessThanOrEqual(2);
  expect(out.filter((o) => o.way === 'other').length).toBeLessThanOrEqual(2);
  expect(out.filter((o) => o.way === 'other' && o.what !== 'GET /me')).toEqual([]);
  expect(isDead()).toBe('');
});
test('movo stood still and answers everything at the same moment: that is no dead connection', async () => {
  const free = Date.now() + 2500; takes = () => Math.max(50, free - Date.now());
  const page = ['/a', '/b'].map((p) => asks(p)); void knock(); await pass(4);
  expect([page.map((p) => p.at), isDead(), out.filter((o) => o.way === 'other').map((o) => o.what)]).toEqual([[2.5, 2.5], '', ['GET /me']]);
});
test('movo is gone: it is said after five seconds as ever, and the other way is tried once a minute', async () => {
  takes = () => 1e9; void knock(); await pass(4.8); expect(wayNow().reach).toBe('here');
  await pass(5.5); expect(wayNow().reach).toBe('gone');
  await pass(40); expect(out.filter((o) => o.way === 'other').map((o) => o.what)).toEqual(['GET /me']);
  takes = () => 50; void knock(); await pass(1); expect(wayNow().reach).toBe('here');
});
test('everything is quick: the other way is never used', async () => {
  for (let i = 0; i < 20; i++) { asks(`/p${i}`); void knock(); await pass(1); }
  expect(out.filter((o) => o.way === 'other')).toEqual([]);
});
test('at home without https nothing goes over the other way, however long it takes', async () => {
  await put({ ...NOBODY, read: true, base: 'http://192.168.1.20:6600', seats: [{ id: 'p1', name: 'Nora', token: 't' }], now: 'p1' }, false);
  silent = Date.now() + 9000; asks('/a'); void knock(); await pass(12);
  expect(out.filter((o) => o.way === 'other')).toEqual([]);
});
test('asleep or over another network: what was found out before counts no more', async () => {
  silent = Date.now() + 20_000; void knock(); await pass(3); expect(isDead()).toBe(HOME);
  forgetWays(); expect(isDead()).toBe('');
  asks('/a'); await pass(0.2); expect(out.at(-1)).toMatchObject({ way: 'fetch', what: 'GET /a' });
});

// ---------- One question over the other way ----------

test('an answer from another address than the one that was asked doesn\'t count', async () => {
  const seen: Record<string, unknown>[] = [];
  const to = (responseURL: string) => { globalThis.XMLHttpRequest = class { status = 200; responseText = '{"person":{}}'; responseURL = responseURL; withCredentials = true; onload?: () => void; #h: Record<string, unknown> = {}; open(m: string, u: string) { this.#h.open = `${m} ${u}`; } setRequestHeader(k: string, v: string) { this.#h[k] = v; } getAllResponseHeaders() { return 'Set-Cookie: a\r\nX-Movo: b: c\r\n'; } send() { seen.push({ ...this.#h, cookie: this.withCredentials }); this.onload?.(); } abort() {} } as never; };
  const ask = () => otherWay('GET', `${HOME}/api/me`, { Authorization: 'Bearer t' }, undefined, new AbortController().signal).then((s) => s.headers.get('x-movo'), (e: Error) => e.message);
  for (const [url, is] of [[`${HOME}/api/me`, 'b: c'], ['https://HOME.example/door', 'b: c'], ['https://home.example:8443/api/me', 'It came from another address.'], ['http://home.example/api/me', 'It came from another address.'], ['https://home.example.evil.example/api/me', 'It came from another address.'], ['https://door.example/?to=https://home.example', 'It came from another address.']] as const) { to(url); expect([url, await ask()]).toEqual([url, is]); }
  expect(seen[0]).toEqual({ open: `GET ${HOME}/api/me`, Authorization: 'Bearer t', cookie: false });
});
test('a question that was ended already isn\'t sent, and one on its way ends', async () => {
  const stop = new AbortController(), a = otherWay('GET', `${HOME}/api/a`, {}, undefined, stop.signal).catch(() => 'ended');
  stop.abort(); expect(await a).toBe('ended'); expect(out.length).toBe(1);
  expect(await otherWay('GET', `${HOME}/api/b`, {}, undefined, stop.signal).catch(() => 'ended')).toBe('ended'); expect(out.length).toBe(1);
});
test('both fail: it says what the first one said', async () => {
  const no = (say: string, ms: number) => () => new Promise<never>((_, n) => { setTimeout(() => n(new Error(say)), ms); });
  const r = over({ base: HOME, what: 'short', first: no('first', WAIT.ALONE + 900), other: no('other', 100), stop: () => {}, probe: async () => {} }).catch((e: Error) => e.message);
  await pass(4); expect(await r).toBe('first');
});
