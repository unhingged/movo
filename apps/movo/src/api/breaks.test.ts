import { environmentManager, InfiniteQueryObserver, notifyManager, QueryObserver } from '@tanstack/react-query';
import { afterAll, afterEach, beforeEach, expect, jest, mock, test } from 'bun:test';
import type { Spot } from './breaks';

/* Something in front of movo answers 502, for everything or for one question only, and every question is counted. Everything is real but the device, the network and the clock. */
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('./net', () => ({ onNet: () => () => {} }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('./device', () => ({ DEVICE: { tv: false, tablet: false, kind: 'phone', name: 'Test', agent: 'movo' } }));
mock.module('./lent', () => ({ lent: () => null, given: () => null }));
const { put } = await import('./session'), { api, queries } = await import('./client'), { NOBODY } = await import('./homes'), { forgetWay, knock, wayNow } = await import('./reach');

// Without a window it takes this for a server, and there nothing is asked again every few seconds
environmentManager.setIsServer(() => false);
interface Page { page: number; pages: number; titles: string[] }
const real = globalThis.fetch, PROXY = '<html><body><h1>502 Bad Gateway</h1></body></html>';
let bad: (path: string) => boolean = () => false, says = 502, takes = 0, asked: [number, string][] = [], from = 0, off: (() => void)[] = [];
const settle = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
const pass = async (seconds: number) => { await settle(); for (let n = 0; n < seconds * 10; n++) { jest.advanceTimersByTime(100); await settle(); } };
/** At which second this was asked. */
const at = (path: string) => asked.filter(([, p]) => p === path).map(([t]) => Math.round(t / 1000));
beforeEach(async () => {
  jest.useFakeTimers();
  queries.clear(); forgetWay(); bad = () => false; says = 502; takes = 0; asked = []; from = Date.now(); off = [];
  await put({ ...NOBODY, read: true, base: 'https://home.example', seats: [{ id: 'p1', name: 'Nora', token: 't' }], now: 'p1' }, false);
  globalThis.fetch = (async (url: string) => {
    const path = url.slice('https://home.example/api'.length), no = bad(path), n = Number(/(?:page|skip)=(\d+)/.exec(path)?.[1] ?? 1);
    asked.push([Date.now() - from, path]);
    if (takes) await new Promise((r) => setTimeout(r, takes));
    const say = path === '/me' ? { person: { id: 'p1', name: 'Nora', role: 'owner' }, setupDone: true, serverName: '', version: '0.3.0' } : { page: n, pages: 3, titles: [`${n}a`, `${n}b`] };
    return { ok: !no, status: no ? says : 200, headers: new Headers(), text: async () => (no && says === 502 ? PROXY : JSON.stringify(no ? { code: 'not_found', message: 'movo has no such page.' } : say)) };
  }) as never;
});
afterEach(() => { off.forEach((f) => f()); queries.clear(); forgetWay(); jest.useRealTimers(); });
afterAll(async () => { globalThis.fetch = real; await put({ ...NOBODY, read: true }, false); });

/** A list with pages as on the screen. Near its end it asks for the next page by itself, as often as the end comes near: that is after everything that changes in it. */
function list(path: string, upTo = 2) {
  const o = new InfiniteQueryObserver(queries, { queryKey: ['list', path], queryFn: ({ pageParam }) => api<Page>('GET', `${path}${pageParam}` as `/${string}`), initialPageParam: 1, getNextPageParam: (last: Page) => (last.page < last.pages ? last.page + 1 : undefined) });
  const end = () => { const q = o.getCurrentResult(); if ((q.data?.pages.length ?? upTo) < upTo && q.hasNextPage && !q.isFetchingNextPage && !q.isFetchNextPageError) void o.fetchNextPage(); };
  off.push(o.subscribe(end));
  return () => o.getCurrentResult().data?.pages.flatMap((p) => p.titles) ?? [];
}
/** What the rest of a page asks meanwhile. Every answer to it says that movo is there. */
const poll = (path: `/${string}`, every: number) => { const o = new QueryObserver(queries, { queryKey: ['poll', path], queryFn: () => api('GET', path), refetchInterval: every }); off.push(o.subscribe(() => {})); };

/** A page that shows a part of itself only once an answer is there, also when it was a no, and that part asks for the same. Each time the part comes, the question could go out again. */
function parts(path: `/${string}`, n = 1) {
  const ask = () => new QueryObserver(queries, { queryKey: ['part', path], queryFn: () => api('GET', path) }), page = ask(), inner: (() => void)[] = [];
  let draws = 0, due = false;
  const draw = () => {
    due = false;
    const q = page.getCurrentResult(), there = q.data !== undefined || q.error !== null;
    if (there && !inner.length) { draws++; for (let i = 0; i < n; i++) inner.push(ask().subscribe(() => {})); } else if (!there) inner.splice(0).forEach((f) => f());
  };
  // React draws a moment after the answer, not in the middle of it
  const end = page.subscribe(() => { if (!due) { due = true; setTimeout(draw, 16); } });
  const close = () => { end(); inner.splice(0).forEach((f) => f()); };
  off.push(close);
  return { close, draws: () => draws, again: () => void page.refetch(), sees: () => page.getCurrentResult() };
}

const LISTS = ['/discover/rows/trending?page=', '/titles/m-1/alike?page=', '/discover/find?page=', '/library?take=60&skip=', '/library/storage/titles?skip='];
for (const path of LISTS) test(`only the second page of ${path} gets 502: at once, then after 10, 20, 40 and 60 seconds`, async () => {
  bad = (p) => p === `${path}2`;
  poll('/discover', 5000);
  const titles = list(path);
  await pass(240);
  expect(at(`${path}2`)).toEqual([0, 1, 11, 31, 71, 131, 191]);
  // The first page was right all the time: it stays, and nobody asks for it again
  expect([at(`${path}1`), titles(), wayNow().reach]).toEqual([[0], ['1a', '1b'], 'here']);
  bad = () => false;
  await pass(15);
  expect([titles(), at(`${path}1`)]).toEqual([['1a', '1b', '2a', '2b'], [0]]);
});
test('two pages are there, and the second one gets 502 when both are asked anew', async () => {
  const path = LISTS[0]!, titles = list(path);
  await pass(2);
  asked = []; from = Date.now(); bad = (p) => p === `${path}2`;
  void queries.invalidateQueries({ queryKey: ['list'] });
  await pass(200);
  expect([at(`${path}1`), at(`${path}2`)]).toEqual([[0, 1, 11, 31, 71, 131, 191], [0, 1, 11, 31, 71, 131, 191]]);
  expect(titles()).toHaveLength(4);
});
test('everything gets 502 while the second page comes: only /me is asked, and then the list goes on by itself', async () => {
  const path = LISTS[3]!;
  bad = (p) => p !== `${path}1`;
  const titles = list(path);
  await pass(120);
  expect([at(`${path}2`), at('/me'), titles(), wayNow().reach]).toEqual([[0], [1, 3, 7, 15, 25, 45, 85], ['1a', '1b'], 'gone']);
  bad = () => false;
  await pass(60);
  expect([titles(), at(`${path}1`).length]).toEqual([['1a', '1b', '2a', '2b'], 2]);
  // The list itself may notice it a moment before, so once more is right, and then it is quiet
  expect(at(`${path}2`).length).toBeLessThanOrEqual(3);
});
test('what asks every five seconds keeps the breaks too, and has its pace again afterwards', async () => {
  poll('/discover', 5000);
  await pass(11);
  expect(at('/discover')).toEqual([0, 5, 10]);
  bad = () => true;
  await pass(150);
  expect(at('/discover').slice(3)).toEqual([15, 25, 45, 85, 145]);
  bad = () => false; await pass(61);
  asked = []; await pass(20);
  expect(asked.filter(([, p]) => p === '/discover').length).toBe(4);
});
test('a page that nobody looks at any more isn\'t asked for', async () => {
  const path = LISTS[1]!;
  bad = (p) => p === `${path}2`;
  list(path); await pass(2);
  off.splice(0).forEach((f) => f()); asked = [];
  await pass(200);
  expect(at(`${path}2`)).toEqual([]);
});
test('whoever presses Try again doesn\'t wait for the break', async () => {
  const path = LISTS[0]!, titles = list(path);
  await pass(0.1); queries.clear(); off.splice(0).forEach((f) => f()); forgetWay(); asked = []; from = Date.now(); bad = (p) => p === `${path}2`;
  void titles; const again = list(path);
  await pass(20); expect(at(`${path}2`)).toEqual([0, 1, 11]);
  bad = () => false;
  const o = queries.getQueryCache().find({ queryKey: ['list', path] })!.observers[0] as unknown as InfiniteQueryObserver;
  void o.fetchNextPage(); await pass(0.2);
  expect([again().length, at(`${path}2`)]).toEqual([4, [0, 1, 11, 20]]);
});
test('a no from movo itself isn\'t asked about again and again, also when something else fails for a moment', async () => {
  const path = LISTS[0]!;
  says = 404; bad = (p) => p === `${path}2`;
  list(path);
  await pass(5); expect(at(`${path}2`)).toEqual([0]);
  says = 502; bad = (p) => p === '/discover';
  const real2 = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: never) => { if (url.endsWith(`${path}2`)) { const b = bad, s = says; bad = () => true; says = 404; try { return await real2(url, init); } finally { bad = b; says = s; } } return real2(url, init); }) as never;
  poll('/discover', 5000);
  await pass(20); bad = () => false; await pass(300);
  expect(at(`${path}2`).length).toBeLessThanOrEqual(4);
});
const ASK = '/requests/title/m-1' as const;
test('a part that appears after a no and asks the same doesn\'t send the question again', async () => {
  says = 404; takes = 90; bad = (p) => p === ASK;
  const page = parts(ASK, 3);
  await pass(60);
  expect([at(ASK), page.draws(), page.sees().status]).toEqual([[0], 1, 'error']);
  // Try again asks once, and so does somebody who leaves the page and opens it anew
  page.again(); await pass(5); expect(at(ASK)).toEqual([0, 60]);
  page.close(); parts(ASK); await pass(5); expect(at(ASK)).toEqual([0, 60, 65]);
});
test('the same with 502: only the breaks ask, and then the page is whole', async () => {
  takes = 30; bad = (p) => p === ASK;
  poll('/discover', 5000);
  const page = parts(ASK, 3);
  await pass(140);
  expect(at(ASK)).toEqual([0, 1, 11, 31, 71, 131]);
  bad = () => false; await pass(61);
  expect([page.sees().status, at(ASK)]).toEqual(['success', [0, 1, 11, 31, 71, 131, 191]]);
});
/** What a page sees of one question from now on: is there an error, is it waiting, is it on its way? */
function sees(path: `/${string}`) {
  const o = new QueryObserver(queries, { queryKey: ['sees', path], queryFn: () => api('GET', path) }), all: string[] = [], look = () => { const q = o.getCurrentResult(), is = `${q.data !== undefined ? 'there' : q.error ? 'failed' : 'waits'}${q.isFetching ? ', asks' : ''}`; if (all.at(-1) !== is) all.push(is); };
  // As React hears it: once everything that belongs to it has happened
  off.push(o.subscribe(notifyManager.batchCalls(look))); look();
  return { all, again: () => void o.refetch() };
}
test('what a page failed with stays while it is asked again, by itself or by somebody', async () => {
  takes = 300; bad = (p) => p === '/disks';
  const q = sees('/disks');
  await pass(13);
  // At once, once more at once, and after ten seconds: after the first answer it never goes back to waiting
  expect(at('/disks')).toEqual([0, 1, 12]);
  expect(q.all).toEqual(['waits, asks', 'failed', 'failed, asks', 'failed', 'failed, asks', 'failed']);
  q.again(); await pass(1);
  bad = () => false; q.again(); await pass(1);
  expect(q.all.slice(6)).toEqual(['failed, asks', 'failed', 'failed, asks', 'there']);
});
test('also a no from movo stays until there is another answer', async () => {
  takes = 300; says = 404; bad = (p) => p === '/gone';
  const q = sees('/gone');
  await pass(2); q.again(); await pass(1);
  expect(q.all).toEqual(['waits, asks', 'failed', 'failed, asks', 'failed']);
});
test('when movo is back, what failed meanwhile goes from there to its answer', async () => {
  takes = 300; bad = () => true;
  const q = sees('/disks'); poll('/health', 5000);
  await pass(20); expect(wayNow().reach).toBe('gone');
  bad = () => false; await pass(25);
  expect(wayNow().reach).toBe('here'); expect(q.all.filter((x) => x.startsWith('waits'))).toEqual(['waits, asks']); expect(q.all.at(-1)).toBe('there');
});

// ---------- When everything may be old ----------

/** A page, or what stands around the pages, with so many questions. The same as Front does in the app (front.tsx). */
function place(name: string, n: number, spot: Partial<Spot> = {}) {
  const s: Spot = { on: true, rank: 0, ...spot }, ask = (path: string) => { const o = new QueryObserver(queries, { queryKey: ['place', path], queryFn: () => api('GET', path as `/${string}`), staleTime: 30_000, spot: s } as never); off.push(o.subscribe(() => {})); return o; };
  const all = Array.from({ length: n }, (_, i) => ask(`/${name}/${i}`));
  queries.turns(s, s.on); off.push(() => queries.turns(s, false, true));
  return { turns: (on: boolean) => queries.turns(s, on), asked: () => asked.filter(([, p]) => p.startsWith(`/${name}/`)).length, empty: () => all.filter((o) => o.getCurrentResult().data === undefined).length };
}
/** The most questions that were on their way at the same time */
const most = () => Math.max(...asked.map(([t]) => asked.filter(([x]) => x <= t && t < x + takes).length));
/** movo is away for so long that everybody hears about it, and then it is back. */
async function away(seconds = 20) { bad = () => true; void knock(); await pass(seconds); expect(wayNow().reach).toBe('gone'); bad = () => false; takes = 300; asked = []; from = Date.now(); void knock(); }

test('when movo is back, only what is in front is asked: the page first, four at a time, and each once', async () => {
  const back = place('library', 12, { on: false }), tabs = place('tabs', 6, { rank: 2 }), home = place('home', 7), over = place('film', 1, { on: true, rank: 1 });
  await pass(5); await away(); await pass(10);
  expect([home.asked(), over.asked(), tabs.asked(), back.asked(), at('/me').length]).toEqual([7, 1, 6, 0, 1]);
  expect(most()).toBe(4);
  expect(asked.map(([, p]) => p.split('/')[1]).join(' ')).toBe(['me', ...Array(7).fill('home'), 'film', ...Array(6).fill('tabs')].join(' '));
  // The pages behind keep what they show
  expect(back.empty()).toBe(0);
});
test('what lies behind is asked when somebody goes there, once, and not before the next time', async () => {
  const library = place('library', 6, { on: false }), home = place('home', 3);
  await pass(5); await away(); await pass(10);
  asked = []; from = Date.now(); home.turns(false); library.turns(true); await pass(5);
  expect([library.asked(), home.asked(), most()]).toEqual([6, 0, 4]);
  asked = []; library.turns(false); home.turns(true); await pass(2); home.turns(false); library.turns(true); await pass(5);
  expect(asked).toEqual([]);
});
test('under a sheet something of the page is still to be seen: it comes last. Under a film it waits', async () => {
  const title = place('title', 3), sheet = place('sheet', 2, { on: false, over: true }), film = place('player', 1, { on: false });
  await pass(5); title.turns(false); sheet.turns(true); await pass(1); await away(); await pass(10);
  expect(asked.map(([, p]) => p.split('/')[1]).join(' ')).toBe('me sheet sheet title title title');
  sheet.turns(false); film.turns(true); await pass(1); await away(); await pass(10);
  expect([title.asked(), film.asked()]).toEqual([0, 1]);
});
test('the line comes back a moment after movo: what was asked since then isn\'t asked again, and what wasn\'t is', async () => {
  const home = place('home', 5);
  await pass(5); const left = Date.now(); await away(); await pass(3);
  asked = []; await Promise.all([queries.anew(left), pass(3)]);
  expect(asked).toEqual([]);
  // And without a break in movo itself, only the line was gone
  void queries.anew(Date.now()); await pass(3);
  expect(home.asked()).toBe(5);
});
test('movo goes away again in the middle: nothing more goes out, and the rest comes when it is there', async () => {
  const home = place('home', 9);
  await pass(5); await away(); await pass(0.5);
  bad = () => true; await pass(15);
  expect(home.asked()).toBeLessThan(9);
  bad = () => false; asked = []; await pass(60);
  expect([home.asked(), at('/me').length, home.empty()]).toEqual([9, 1, 0]);
  expect(most()).toBe(4);
});
test('many questions fail at once for a moment: they are asked again four at a time, and only in front', async () => {
  const back = place('library', 8, { on: false }), home = place('home', 10);
  await pass(5); takes = 300; bad = () => true; void queries.refetchQueries({ queryKey: ['place'] }); await pass(0.5);
  bad = () => false; asked = []; from = Date.now(); await pass(15);
  expect([home.asked(), back.asked(), most()]).toEqual([10, 0, 4]);
  expect(wayNow().lost).toBeNull();
  back.turns(true); await pass(5); expect(back.asked()).toBe(8);
});
