import { expect, test } from 'bun:test';
import { away, stood, wrongOf, type Stood } from './stops';

const said = (code: string, status = 0, message = 'Because.') => ({ code, status, message });

test("movo that is off is out of reach, also when a proxy answers in its place", () => {
  for (const e of [said('offline'), said('offline', 502), said('offline', 503), said('offline', 504)]) { expect(away(e)).toBe(true); expect(wrongOf(e)).toEqual({ kind: 'line' }); }
});
test('what movo says itself keeps its own meaning', () => {
  expect(wrongOf(said('busy', 409))).toEqual({ kind: 'busy' });
  expect(wrongOf(said('screen', 409))).toEqual({ kind: 'colours', says: 'Because.' });
  expect(wrongOf(said('missing', 404))).toEqual({ kind: 'gone', says: 'Because.' });
  expect(wrongOf(said('ffmpeg', 500))).toEqual({ kind: 'broken', says: 'Because.' });
  expect(wrongOf(null)).toEqual({ kind: 'broken' });
  for (const e of [said('busy', 409), said('missing', 404), said('data', 503), null]) expect(away(e)).toBe(false);
});

const now: Stood = { run: true, busy: false, playing: false, ready: true, dry: false, ran: true, asked: false };
test('a film that ran and stands is paused from outside', () => expect(stood(now)).toBe('paused'));
test('after an outage the new film is asked to run before anybody believes that it was paused', () => {
  expect(stood({ ...now, ran: false })).toBe('ask');
  expect(stood({ ...now, ran: false, playing: true })).toBe('fine');
  expect(stood({ ...now, ran: false, asked: true, playing: true })).toBe('fine');
  expect(stood({ ...now, ran: false, asked: true })).toBe('paused');
});
test('it is no pause while something is on its way, while it loads, or when somebody pressed Pause here', () => {
  for (const x of [{ busy: true }, { ready: false }, { dry: true }, { run: false }]) for (const ran of [true, false]) expect(stood({ ...now, ran, ...x })).toBe('fine');
});
