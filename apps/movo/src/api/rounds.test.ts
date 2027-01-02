import { expect, test } from 'bun:test';
import { rounds } from './rounds';

/* A stand-in for the phone: whether the app is in front, and what it says to a request. no: refused at once, as while iOS asks about the network. nobody: no answer until it is given up. */
const WAITS = { late: 60, quick: 25, question: 60, after: 10 }, HOME = '192.168.1.20', hosts = ['movo.local', 'movo', ...Array.from({ length: 200 }, (_, i) => `192.168.1.${i + 1}`)];
type Says = 'no' | 'nobody' | 'net';
function phone(says: Says, front = true) {
  const ears = new Set<() => void>(), p = {
    says, front, asked: [] as string[], was: { through: false }, found: [] as string[], stop: new AbortController(),
    is: (now: boolean) => { p.front = now; [...ears].forEach((f) => f()); },
    look: () => rounds({
      hosts, was: p.was, front: () => p.front, hear: (f) => { ears.add(f); return () => void ears.delete(f); },
      ask: (host, signal) => { p.asked.push(host); if (p.says === 'no') return Promise.resolve(null); if (p.says === 'net' && host === HOME) return Promise.resolve('0.2.0'); return new Promise((r) => signal.addEventListener('abort', () => r(null))); },
    }, (host) => p.found.push(host), p.stop.signal, WAITS),
    times: (host: string) => p.asked.filter((h) => h === host).length, ears,
  };
  return p;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ended = (going: Promise<string>) => { const e = { how: null as string | null }; void going.then((how) => { e.how = how; }); return e; };

test('the question of the phone, answered with yes: it looks again by itself and finds movo', async () => {
  const p = phone('no'), going = p.look(), e = ended(going);
  await wait(15); p.is(false);
  await wait(150); expect([e.how, p.times(HOME)]).toEqual([null, 1]); // as long as nobody answers, it says nothing and asks nobody
  p.says = 'net'; p.is(true);
  expect(await going).toBe('done');
  expect([p.found, p.times(HOME), p.ears.size]).toEqual([[HOME], 2, 0]);
});

test('answered with no: only the second search says that the phone keeps movo off', async () => {
  const p = phone('no'), going = p.look(), e = ended(going);
  await wait(15); p.is(false); await wait(100); p.is(true);
  await wait(30); expect(e.how).toBeNull();
  expect(await going).toBe('kept-off');
  expect([p.times(HOME), p.ears.size]).toEqual([2, 0]);
});

test('turned off before, so the phone asks nothing: one search is enough to know', async () => { const p = phone('no'); expect(await p.look()).toBe('kept-off'); expect(p.times(HOME)).toBe(1); });

test('still refused after a visit to the settings, and then allowed', async () => {
  const p = phone('no'); await p.look();
  expect(await p.look()).toBe('kept-off');
  p.says = 'net'; expect(await p.look()).toBe('done'); expect(p.found).toEqual([HOME]);
});

test('requests that hang while the phone asks: it begins anew at once, with those that were asked already', async () => {
  const p = phone('nobody'), going = p.look();
  await wait(5); p.is(false); await wait(5); expect(p.times(HOME)).toBe(1);
  p.says = 'net'; p.is(true);
  // The last one was never asked in the first round, because nobody waited for its end
  expect(await going).toBe('done'); expect([p.found, p.times(HOME), p.times('192.168.1.200')]).toEqual([[HOME], 2, 1]);
});

test('a network without movo is not a phone that says no, also when it is asked again and remembers who was silent', async () => {
  const p = phone('nobody'); expect(await p.look()).toBe('done');
  p.says = 'no'; expect(await p.look()).toBe('done'); expect(p.times(HOME)).toBe(2);
});

test('found before somebody went away: nothing begins anew', async () => {
  const p = phone('net'), going = p.look();
  await wait(5); p.is(false); p.is(true);
  expect(await going).toBe('done'); expect([p.found, p.times(HOME)]).toEqual([[HOME], 1]);
});

test('an app that is not in front yet when it starts to look', async () => {
  const p = phone('net', false), going = p.look(); p.found.length = 0; p.is(true);
  expect(await going).toBe('done'); expect(p.found.every((h) => h === HOME)).toBe(true);
});

test('whoever leaves the page while the phone asks is left alone', async () => {
  const p = phone('no'), going = p.look();
  await wait(15); p.is(false); await wait(5); p.stop.abort();
  expect(await going).toBe('done'); p.is(true); await wait(30);
  expect([p.times(HOME), p.ears.size]).toEqual([1, 0]);
});
