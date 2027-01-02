import { afterAll, beforeEach, expect, mock, test } from 'bun:test';
import { generateKeyPairSync, sign } from 'node:crypto';

/* A sign-in only goes to an address that has shown the key of the movo it belongs to. Everything is real but the device and the network. */
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('./net', () => ({ onNet: () => () => {} }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('./device', () => ({ DEVICE: { tv: false, tablet: false, kind: 'phone', name: 'Test', agent: 'movo' } }));
mock.module('./lent', () => ({ lent: () => null, given: () => null }));
const { put, session, standUp } = await import('./session'), { api, art, queries } = await import('./client'), { NOBODY } = await import('./homes'), { forgetWay, here, noAnswer } = await import('./reach'), { goTo, moveTo } = await import('./move');

const pair = () => { const p = generateKeyPairSync('rsa', { modulusLength: 2048 }), k = p.publicKey.export({ format: 'jwk' }); return { key: { n: k.n!, e: k.e! }, sign: (t: string) => sign('sha256', Buffer.from(t), p.privateKey).toString('base64url') }; };
const mine = pair(), foe = pair(), A = 'http://192.168.1.20:6686', real = globalThis.fetch;
let asked: string[] = [], there: typeof mine | null = mine, silent = false, busy = false;
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const at = (base: string, key?: typeof mine.key) => put({ ...NOBODY, read: true, base, seats: [{ id: 'p1', name: 'Lili', token: 'token' }], now: 'p1', key });
beforeEach(async () => {
  await put({ ...NOBODY, read: true }); asked = []; there = mine; silent = busy = false; forgetWay(); noAnswer('silence', Date.now()); here();
  globalThis.fetch = (async (url: string, how: RequestInit) => {
    const path = new URL(url).pathname.replace('/api', ''), as = new Headers(how.headers).get('Authorization');
    asked.push(`${path}${as ? ' with the sign-in' : ''}`);
    if (silent) throw new Error('fetch failed: The request timed out.');
    if (path !== '/server/who') return answer({ ok: true });
    if (busy) return answer({ code: 'wait', message: 'Too many questions.' }, 429);
    const { address, nonce } = JSON.parse(String(how.body)) as { address: string; nonce: string };
    expect([address, nonce.length]).toEqual([new URL(url).origin, 43]);
    return there ? answer({ signature: there.sign(`movo-who-1\n${address}\n${nonce}`) }) : answer({ code: 'missing', message: 'There is nothing at this address.' }, 404);
  }) as unknown as typeof fetch;
});
afterAll(() => { globalThis.fetch = real; });
const says = (e: { sign?: string; code: string }) => e.sign ?? e.code;

test('first the key, once for all questions, and then the sign-in', async () => {
  await at(A, mine.key);
  await Promise.all([api('GET', '/people'), api('GET', '/library'), api('GET', '/play/seen')]);
  await api('GET', '/people');
  expect(asked).toEqual(['/server/who', '/people with the sign-in', '/library with the sign-in', '/play/seen with the sign-in', '/people with the sign-in']);
});
test("another movo never gets it, and a movo that doesn't know the question doesn't either", async () => {
  await at(A, mine.key);
  there = foe; expect(await api('GET', '/people').catch(says)).toBe('stranger');
  there = null; expect(await api('GET', '/people').catch(says)).toBe('stranger');
  expect(asked).toEqual(['/server/who', '/server/who']);
  there = mine; await api('GET', '/people');
  expect(asked.at(-1)).toBe('/people with the sign-in');
});
test('no answer is no answer, and nothing is said about who it is', async () => {
  await at(A, mine.key); silent = true;
  expect(await api('GET', '/people').catch(says)).toBe('silence');
  expect(asked).toEqual(['/server/who']);
});
test('too many questions: no sign-in goes out, and nobody is called a stranger', async () => {
  await at(A, mine.key); busy = true;
  expect(await api('GET', '/people').catch(says)).toBe('silence');
  expect(asked).toEqual(['/server/who']);
});
test('after a break it is asked again', async () => {
  await at(A, mine.key);
  await api('GET', '/people'); noAnswer('silence', Date.now()); here(); await api('GET', '/people');
  expect(asked.filter((a) => a === '/server/who')).toHaveLength(2);
});
test('a picture carries the sign-in only once movo has shown its key', async () => {
  await at(A, mine.key);
  expect(art('/art/dune/poster').headers.Authorization).toBeUndefined();
  await api('GET', '/people');
  expect(art('/art/dune/poster').headers.Authorization).toBe('Bearer token');
  await at(A); expect(art('/art/dune/poster').headers.Authorization).toBe('Bearer token');
});
test('an app says which smaller files it opens, and Android takes the large picture as it is', async () => {
  const { DEVICE } = await import('./device') as { DEVICE: { kind: string } }, was = DEVICE.kind, opens = (path: `/${string}`) => /image\/avif/.test(art(path).headers.Accept ?? '');
  const both = () => [opens('/art/dune/poster'), opens('/art/dune/backdrop?size=large')];
  try { expect(both()).toEqual([true, true]); DEVICE.kind = 'androidTv'; expect(both()).toEqual([true, false]); DEVICE.kind = 'android'; expect(both()).toEqual([true, false]); } finally { DEVICE.kind = was; }
});
test('an older movo, and one with a certificate, go on as ever', async () => {
  await at(A); await api('GET', '/people');
  await at('https://home.example', mine.key); await api('GET', '/people');
  expect(asked).toEqual(['/people with the sign-in', '/people with the sign-in']);
});
test('a new address for the same home keeps everybody, and the key goes along', async () => {
  await at(A, mine.key);
  await moveTo('https://home.example');
  expect([session().base, session().seats[0]!.token, session().key]).toEqual(['https://home.example', 'token', mine.key]);
  await goTo('http://192.168.4.10:6686');
  expect([session().seats, session().key, session().homes[0]!.key]).toEqual([[], undefined, mine.key]);
  queries.clear();
});
test('whoever signed out takes the movo that is there now', async () => { await at(A, mine.key); await standUp(); expect(session().key).toBeUndefined(); });
