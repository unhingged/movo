import { afterAll, beforeEach, expect, mock, test } from 'bun:test';

/* Signing in at one home while somebody goes back to another. Everything is real but the device and the network. */
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('./net', () => ({ onNet: () => () => {} }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('./device', () => ({ DEVICE: { tv: false, tablet: false, kind: 'phone', name: 'Test', agent: 'movo' } }));
mock.module('./lent', () => ({ lent: () => null, given: () => null }));
const { signIn } = await import('./door'), { comeBack, goTo } = await import('./move'), { put, session, token } = await import('./session'), { api } = await import('./client'), { NOBODY } = await import('./homes');

const A = 'http://a:6686', B = 'http://b:6686', real = globalThis.fetch;
let asked: { to: string; as: string | null }[] = [], late: () => void = () => {};
const answer = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
beforeEach(async () => {
  asked = [];
  await put({ ...NOBODY, read: true, base: A, seats: [{ id: 'p1', name: 'Lili', token: 'token-of-a' }], now: 'p1' });
  globalThis.fetch = (async (url: string, how: RequestInit) => {
    const as = new Headers(how.headers).get('Authorization');
    asked.push({ to: `${how.method} ${url}`, as });
    if (how.method === 'DELETE') return answer(null);
    await new Promise<void>((r) => { late = r; });
    return answer({ person: { id: 'p1', name: 'Lili' }, token: 'token-of-b' });
  }) as unknown as typeof fetch;
});
afterAll(() => { globalThis.fetch = real; });

test('somebody who waits is in, and the first home keeps its sign-in', async () => {
  await goTo(B);
  const goes = signIn('Lili', 'made-up');
  late(); await goes;
  expect([session().base, token(), session().homes.map((h) => [h.base, h.seats[0]!.token])]).toEqual([B, 'token-of-b', [[A, 'token-of-a']]]);
});

test('somebody who went back before the answer is not signed in with it anywhere', async () => {
  await goTo(B);
  const goes = signIn('Lili', 'made-up').then(() => 'in', (e: { code: string }) => e.code);
  await comeBack();
  late();
  expect(await goes).toBe('stopped');
  expect([session().base, token(), session().homes]).toEqual([A, 'token-of-a', []]);
  expect(asked).toEqual([{ to: `POST ${B}/api/session`, as: null }, { to: `DELETE ${B}/api/session`, as: 'Bearer token-of-b' }]);
});

test('what the home before still answers is not used in the next one', async () => {
  const goes = api('GET', '/people').then(() => 'used', (e: { code: string }) => e.code);
  await goTo(B);
  late();
  expect(await goes).toBe('stopped');
  expect(asked).toEqual([{ to: `GET ${A}/api/people`, as: 'Bearer token-of-a' }]);
});
