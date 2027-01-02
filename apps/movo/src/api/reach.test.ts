import { afterAll, beforeEach, expect, jest, mock, test } from 'bun:test';
import type { Net } from './lost';
import type { Sign } from './signs';

/* The search as it really runs, with a clock that is moved by hand and a movo that is only a variable. */
let app: (s: string) => void = () => {}, net: (n: Net) => void = () => {};
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: (_: string, f: (s: string) => void) => { app = f; return { remove() {} }; } } }));
mock.module('./net', () => ({ onNet: (f: (n: Net) => void) => { net = f; return () => {}; } }));
const R = await import('./reach');

let movo: Sign | null = null, takes = 5000, asked = 0, dropped = 0, back: boolean[] = [];
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const pass = async (ms: number) => { await settle(); for (let n = 0; n < ms; n += 100) { jest.advanceTimersByTime(100); await settle(); } };
/* A device that sleeps: the clock goes on and nothing rings. setSystemTime() of Bun only lasts until the next step of the clock. */
let ahead = 0;
const clock = Date.now.bind(Date), sleeps = (ms: number) => { ahead += ms; };
/** On waking, everything that was to ring meanwhile rings at once, in its order. An iPhone does so about half a second before it says that the app is there again. */
const rings = async () => { for (let n = 0; n < 350; n++) { ahead -= 100; jest.advanceTimersByTime(100); await settle(); } };
let end = () => {};
beforeEach(() => {
  jest.useFakeTimers(); ahead = 0; Date.now = () => clock() + ahead;
  R.forgetWay(); end();
  end = R.begins({ apple: true, near: () => true, drop: async () => { dropped++; }, back: (all) => { back.push(all); }, who: () => { asked++; const is = movo; return new Promise((r) => { setTimeout(() => r(is && { sign: is }), is ? takes : 50); }); } });
  net('other'); movo = null; takes = 5000; asked = dropped = 0; back = [];
});
afterAll(() => { R.forgetWay(); end(); jest.useRealTimers(); Date.now = clock; });
const now = () => { const { reach, lost } = R.wayNow(); return [reach, !!lost]; };

test('it opens, and nobody hears anything', async () => {
  R.lookFor(); await pass(200);
  expect([now(), asked, back]).toEqual([['here', false], 1, []]);
});
test('it is off: gone after five seconds, and back at the next try', async () => {
  movo = 'silence'; R.lookFor();
  await pass(4800); expect(now()).toEqual(['here', true]);
  await pass(400); expect(now()).toEqual(['gone', true]);
  await pass(15_000);
  const n = asked; movo = null;
  await pass(4000); expect([now(), asked]).toEqual([['gone', true], n]);
  await pass(2000); expect([now(), asked, back]).toEqual([['here', false], n + 1, [true]]);
  expect(R.wayNow().back).not.toBeNull();
});
test('a short break is over before anybody hears about it, and only what failed is asked again', async () => {
  movo = 'refused'; takes = 50;
  R.noAnswer('refused', Date.now()); movo = null;
  await pass(1500);
  expect([now(), back]).toEqual([['here', false], [false]]);
  expect(R.wayNow().back).toBeNull();
});
test('a question that takes long: movo is asked beside it, and when it answers nothing happens', async () => {
  R.slow(Date.now() - 2000); await pass(300);
  expect([now(), asked, back]).toEqual([['here', false], 1, []]);
});
test('a question that takes long and movo is gone: five seconds after it went out', async () => {
  movo = 'silence'; R.slow(Date.now() - 2000);
  await pass(2800); expect(now()).toEqual(['here', true]);
  await pass(400); expect(now()).toEqual(['gone', true]);
});
test('somebody looks at what was here before the five seconds are over: it counts as gone at once, and everything is asked again when it is back', async () => {
  R.knownGone(); expect(now()).toEqual(['here', false]);
  movo = 'silence'; R.lookFor(); await pass(2000); expect(now()).toEqual(['here', true]);
  R.knownGone(); expect(now()).toEqual(['gone', true]);
  movo = null; await pass(9000); expect([now(), back]).toEqual([['here', false], [true]]);
});
test('what fails right after the answer begins a new round, and isn\'t forgotten', async () => {
  movo = 'refused'; R.noAnswer('refused', Date.now()); movo = null; takes = 50;
  let once = true; const end = R.begins({ apple: true, near: () => true, drop: async () => {}, who: async () => { R.here(); return null; }, back: (all) => { back.push(all); if (once) { once = false; R.noAnswer('other', Date.now()); } } });
  await pass(1500); expect([now(), back]).toEqual([['here', true], [false]]);
  await pass(1500); expect([now(), back]).toEqual([['here', false], [false, false]]);
  end();
});
test('Try now asks at once', async () => {
  movo = 'silence'; R.lookFor(); await pass(17_000);
  movo = null; const goes = R.knock(); await pass(100);
  expect([await goes, now()]).toEqual([true, ['here', false]]);
});
test('another network: what was on its way is dropped, and it asks at once', async () => {
  movo = 'silence'; R.lookFor(); await pass(17_000);
  const n = asked; movo = null; net('cell'); await pass(100);
  expect([now(), dropped, asked]).toEqual([['here', false], 1, n + 1]);
});
test('a VPN that comes on is the same kind of network, and it asks at once too', async () => {
  net('cell'); movo = 'silence'; R.lookFor(); await pass(17_000);
  expect(R.cause()).toBe('vpn');
  movo = null; net('cell'); await pass(100);
  expect(now()).toEqual(['here', false]);
});
test('no network is known before anybody asks', async () => {
  movo = 'offline'; takes = 10; net('none'); await pass(5200);
  expect([now(), R.cause()]).toEqual([['gone', true], 'net']);
  movo = null; net('other'); await pass(100);
  expect(now()).toEqual(['here', false]);
});
test('somebody comes back to the app', async () => {
  movo = 'silence'; R.lookFor(); await pass(20_000);
  app('background'); movo = null; app('active'); await pass(100);
  expect(now()).toEqual(['here', false]);
});
test('another home: nothing of the last one is left, and its late answer changes nothing', async () => {
  movo = 'silence'; R.lookFor(); await pass(3000);
  R.forgetWay(); movo = null; await pass(3000);
  expect([now(), back]).toEqual([['here', false], []]);
});

/* "movo doesn't answer" only when nothing has answered for five seconds. What went out long ago and fails now says nothing about now. */
test('one question never gets its answer, and movo answers everything else meanwhile: nobody hears about it', async () => {
  const since = Date.now(); await pass(2000); R.slow(since); await pass(27_000);
  R.here(); await pass(1000); R.noAnswer('silence', since);
  expect(now()).toEqual(['here', true]);
  await pass(1500); expect([now(), R.wayNow().back, back.at(-1)]).toEqual([['here', false], null, false]);
});
test('a question was on its way when the device went to sleep: waking up says nothing', async () => {
  for (const first of ['app', 'question'] as const) {
    R.forgetWay(); const since = Date.now(); await pass(500); app('background'); sleeps(600_000);
    if (first === 'app') app('active');
    R.slow(since); expect(now()).toEqual(['here', true]); R.noAnswer('silence', since);
    if (first === 'question') app('active');
    expect(R.wayNow().reach).toBe('here'); await pass(2500); expect([now(), R.wayNow().back]).toEqual([['here', false], null]);
  }
});
test('it was being looked for when the device went to sleep: the five seconds begin anew', async () => {
  movo = 'silence'; R.lookFor(); await pass(1000); app('background'); sleeps(600_000); movo = null; app('active');
  await settle(); expect(R.wayNow().reach).toBe('here'); await pass(1000); expect([now(), R.wayNow().back]).toEqual([['here', false], null]);
});
test('it woke up and movo really is gone: that is said after five seconds, as ever', async () => {
  const since = Date.now(); app('background'); sleeps(600_000); movo = 'silence'; takes = 50; app('active'); R.noAnswer('silence', since);
  await pass(4000); expect(now()).toEqual(['here', true]); await pass(1800); expect(now()).toEqual(['gone', true]);
});
for (const way of ['the app is said to be there half a second later', 'nobody says that it was away'] as const) test(`movo was being looked for when the device fell asleep, and the overdue timers ring first: nobody hears about it (${way})`, async () => {
  const told = way.startsWith('the app');
  for (const at of [500, 1000, 4000]) {
    R.forgetWay(); movo = 'silence'; R.slow(Date.now()); await pass(at); if (told) app('background'); sleeps(600_000); movo = null;
    const said = new Set<string>(), hear = R.listen(() => { said.add(R.wayNow().reach); });
    await rings(); await pass(500); if (told) app('active'); await pass(2000); hear();
    expect([said, now(), R.wayNow().back]).toEqual([new Set(['here']), ['here', false], null]);
  }
});
test('the same, and movo really is gone: that is said, five seconds after it woke up', async () => {
  movo = 'silence'; R.slow(Date.now()); await pass(1000); app('background'); sleeps(600_000); await rings(); await pass(500); app('active');
  await pass(4000); expect(now()).toEqual(['here', true]); await pass(1300); expect(now()).toEqual(['gone', true]);
});
test('a question stood still together with the app, and nobody says that it was away', async () => {
  const since = Date.now(); sleeps(600_000);
  R.noAnswer('silence', since); expect(now()).toEqual(['here', true]);
  await pass(1500); expect([now(), R.wayNow().back]).toEqual([['here', false], null]);
});
test('the network changes while movo is being looked for: over the new one it has five seconds of its own', async () => {
  movo = 'silence'; R.slow(Date.now()); await pass(4000); net('cell'); await pass(2000); expect(now()).toEqual(['here', true]);
  movo = null; net('other'); await pass(200); expect([now(), R.wayNow().back]).toEqual([['here', false], null]);
  movo = 'silence'; R.slow(Date.now()); await pass(4000); net('cell'); await pass(4900); expect(now()).toEqual(['here', true]); await pass(300); expect(now()).toEqual(['gone', true]);
});
