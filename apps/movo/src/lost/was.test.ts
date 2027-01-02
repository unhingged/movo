import { beforeEach, expect, jest, mock, test } from 'bun:test';

/* What a phone keeps to look at. Everything is real but the device: its folder is a map here. */
const disk = new Map<string, string>();
class File { constructor(_: unknown, readonly name: string) {} get exists() { return disk.has(this.name); } get modificationTime() { return 1; } write = async (t: string) => { disk.set(this.name, t); }; textSync = () => disk.get(this.name)!; delete = () => { disk.delete(this.name); }; }
mock.module('expo-file-system', () => ({ File, Paths: { cache: { list: () => [...disk.keys()].map((n) => new File(null, n)) } } }));
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('../api/net', () => ({ onNet: () => () => {} }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('../api/device', () => ({ DEVICE: { tv: false, tablet: false, kind: 'phone', name: 'Test', agent: 'movo' } }));
mock.module('../api/lent', () => ({ lent: () => null, given: () => null }));
const { keepWhatWasHere, lookAtWhatWasHere } = await import('./was'), { put, session } = await import('../api/session'), { queries } = await import('../api/client'), { NOBODY } = await import('../api/homes'), { EVERYTHING, libraryQuery } = await import('../api/library'), { forgetWay, noAnswer } = await import('../api/reach');

const A = 'http://a:6686', B = 'http://b:6686', TOKEN = 'token-of-lili', key = libraryQuery(EVERYTHING).queryKey, page = { pages: [{ items: [{ title: { id: 'm-1' } }], total: 1 }], pageParams: [0] };
const seat = (base: string) => ({ base, seats: [{ id: 'p1', name: 'Lili', token: TOKEN }], now: 'p1' });
keepWhatWasHere();
beforeEach(async () => { jest.useFakeTimers(); disk.clear(); queries.clear(); forgetWay(); await put({ ...NOBODY, read: true, ...seat(A) }); });
const fill = () => { queries.setQueryData(['me', A, 'p1'], { person: { id: 'p1' } }); queries.setQueryData(key, page as never); queries.setQueryData(['titles', 'one', 'm-1'], { id: 'm-1' }); queries.setQueryData(['people'], ['somebody']); };
const later = () => { jest.advanceTimersByTime(5000); jest.useRealTimers(); };

test('the library comes back as it was, and only what is there to look at', async () => {
  fill(); later();
  expect(disk.size).toBe(1);
  queries.clear();
  expect(lookAtWhatWasHere()).toBe(true);
  expect(queries.getQueryData<unknown>(key)).toEqual(page);
  expect(queries.getQueryData<unknown>(['me', A, 'p1'])).toEqual({ person: { id: 'p1' } });
  expect(queries.getQueryData<unknown>(['titles', 'one', 'm-1'])).toEqual({ id: 'm-1' });
  expect(queries.getQueryData(['people'])).toBeUndefined();
});
test('no sign-in is in it', () => { fill(); later(); expect([...disk.values()].join()).not.toContain(TOKEN); });
test('nothing is written while movo is away: what is there is older then, and not newer', () => { noAnswer('silence', Date.now()); fill(); later(); expect(disk.size).toBe(0); });
test('it goes with the sign-in, and another home keeps its own', async () => {
  fill(); later();
  const [mine] = [...disk.keys()];
  await put({ ...session(), ...seat(B), homes: [seat(A)] });
  expect(disk.has(mine!)).toBe(true);
  expect(lookAtWhatWasHere()).toBe(false);
  await put({ ...session(), homes: [] });
  expect(disk.size).toBe(0);
});
