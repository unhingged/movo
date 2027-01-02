import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';

/* movo is off, but the computer runs, and a proxy before it (Caddy, nginx, Cloudflare) answers in its place. That is "movo isn't there", never a sign-in that is over. Everything is real but the device and the network. */
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('./net', () => ({ onNet: () => () => {} }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('./device', () => ({ DEVICE: { tv: false, tablet: false, kind: 'phone', name: 'Test', agent: 'movo' } }));
mock.module('./lent', () => ({ lent: () => null, given: () => null }));
const { put, session } = await import('./session'), { api, ApiProblem, proof, queries } = await import('./client'), { NOBODY } = await import('./homes'), { cause, forgetWay, knock, wayNow } = await import('./reach'), { isMovo } = await import('./door');

const BASE = 'https://home.example', real = globalThis.fetch, KEY = { n: 'A'.repeat(342), e: 'AQAB' };
const ME = { person: { id: 'p1', name: 'Lili', role: 'owner' }, setupDone: true, serverName: '', version: '0.2.0' };
const PAGES: [string, string, string][] = [
  ['a page', 'text/html', '<html><head><title>Bad Gateway</title></head><body><h1>Bad Gateway</h1></body></html>'],
  ['nothing at all', 'text/plain', ''],
  ['its own JSON', 'application/json', '{"error":"no upstream"}'],
  ['its own JSON with a number', 'application/json', '{"code":502,"message":"Bad gateway"}'],
];
let says: (path: string) => Response, last: Promise<unknown> = Promise.resolve();
const is = (status: number, type: string, body: string) => () => new Response(body, { status, headers: { 'Content-Type': type } }), json = (status: number, body: unknown) => is(status, 'application/json', JSON.stringify(body)), up = json(200, ME);
const fails = async (asks: Promise<unknown>) => { const e = await asks.then(() => null, (x: unknown) => x); expect(e).toBeInstanceOf(ApiProblem); return e as InstanceType<typeof ApiProblem>; };
beforeEach(async () => {
  await last; queries.clear(); says = up;
  globalThis.fetch = (async (url: string) => says(new URL(url).pathname.replace('/api', ''))) as unknown as typeof fetch;
  await put({ ...NOBODY, read: true, base: BASE, seats: [{ id: 'p1', name: 'Lili', token: 'token' }], now: 'p1' }); forgetWay();
});
afterEach(() => { forgetWay(); });
afterAll(async () => { globalThis.fetch = real; queries.clear(); await put({ ...NOBODY, read: true }); });

for (const status of [502, 503, 504]) for (const [what, type, body] of PAGES) {
  test(`${status} with ${what}: movo isn't there, the sign-in stays, and it comes back by itself`, async () => {
    says = is(status, type, body);
    // Whoever has pressed something hears that movo isn't there, and not that its log says more
    const e = await fails(api('POST', '/requests', { id: 'm-1' }));
    expect([e.code, e.sign, e.message]).toEqual(['offline', 'other', "movo doesn't answer. Check that it runs, then try again."]);
    expect([wayNow().lost?.sign, cause()]).toEqual(['other', 'down']);
    // The question everything opens with
    expect(await knock()).toBe(false);
    expect([wayNow().lost?.sign, cause(), wayNow().lost?.trying]).toEqual(['other', 'down', null]);
    expect(wayNow().lost!.next).toBeGreaterThan(Date.now() - 50);
    expect([session().now, session().seats[0]?.token]).toEqual(['p1', 'token']);
    // The check of another address
    expect(await isMovo(BASE)).toBeNull();
    expect((await fails(proof(BASE, KEY))).sign).toBe('other');
    says = up;
    expect(await knock()).toBe(true);
    expect([wayNow().lost, wayNow().reach, session().now]).toEqual([null, 'here', 'p1']);
  });
}
test('502 and 504 are never movo, even with a code in words', async () => {
  for (const status of [502, 504, 522]) { says = json(status, { code: 'bad_gateway', message: 'Bad gateway' }); expect((await fails(api('GET', '/requests'))).code).toBe('offline'); expect(cause()).toBe('down'); forgetWay(); }
});
test("movo's own 503: it is starting, or only a disk doesn't answer", async () => {
  says = json(503, { code: 'updating', message: 'movo is still checking its new version. Try again in a few seconds.' });
  expect(await knock()).toBe(false); expect(cause()).toBe('start');
  forgetWay(); says = json(503, { code: 'disk', message: "The disk doesn't answer." });
  expect([(await fails(api('GET', '/downloads/room'))).message, wayNow().lost]).toEqual(["The disk doesn't answer.", null]);
});
test('a proxy that wants a password of its own ends no sign-in, movo does', async () => {
  says = is(401, 'text/html', '<h1>401</h1>');
  expect((await fails(api('GET', '/requests'))).sign).toBe('other'); expect(session().now).toBe('p1');
  forgetWay(); says = json(401, { code: 'signed-out', message: 'Sign in first.', field: null });
  last = fails(api('GET', '/requests')); await last; expect(session().now).toBeNull();
});
