import { afterEach, beforeEach, expect, jest, test } from 'bun:test';
import { AFTER, ASLEEP, Clock, PIECE, REST, STANDS, STAY, TRIES, type Now } from './rest';

let said: string[] = [], pressed = 0, now = 0, clock: Clock;
const has = (o: Partial<Now> = {}): Now => ({ film: false, stays: false, ...o });
beforeEach(() => { jest.useFakeTimers(); said = []; pressed = now; clock = new Clock({ dot: () => {}, film: (on) => said.push(on ? 'film' : 'picture'), next: () => said.push('next'), had: () => said.push('had') }, () => pressed, () => now); });
afterEach(() => { jest.useRealTimers(); });
const go = (ms: number) => { now += ms; jest.advanceTimersByTime(ms); };

test('without film the next one comes after the same time', () => { clock.begin(has()); go(STAY - 1); expect(said).toEqual([]); go(1); expect(said).toEqual(['next']); });
test('a press begins anew', () => { clock.begin(has()); go(STAY - 100); clock.begin(has()); go(STAY - 1); expect(said).toEqual([]); go(1); expect(said).toEqual(['next']); });
test('with film: once, and the next title waits until it is over and its picture has stood for a second', () => { clock.begin(has({ film: true })); go(REST - 1); expect(said).toEqual([]); go(1); expect(said).toEqual(['film']); clock.comes(20_000); go(60_000); expect(said).toEqual(['film']); clock.ends(); expect(said).toEqual(['film', 'picture', 'had']); go(STANDS - 1); expect(said.length).toBe(3); go(1); expect(said).toEqual(['film', 'picture', 'had', 'next']); });
test('a press while the picture stands after the film: the next one waits for as long as without film', () => { clock.begin(has({ film: true })); go(REST); clock.comes(20_000); clock.ends(); go(STANDS - 10); clock.begin(has()); go(STAY - 1); expect(said).toEqual(['film', 'picture', 'had']); go(1); expect(said).toEqual(['film', 'picture', 'had', 'next']); });
test('a title without film stays exactly as long as one with a film, and so does one whose film never comes', () => {
  const long = (does: () => void) => { const from = now; said = []; does(); while (!said.includes('next') && now - from < 120_000) go(50); return now - from; };
  const film = long(() => { clock.begin(has({ film: true })); go(REST); clock.comes(PIECE); go(PIECE); clock.ends(); });
  expect(film).toBe(STAY); expect(long(() => clock.begin(has()))).toBe(film); expect(long(() => clock.begin(has({ film: true })))).toBe(film);
});
test('a press while the film plays brings the picture back', () => { clock.begin(has({ film: true })); go(REST); clock.comes(20_000); clock.halt(); expect(said).toEqual(['film', 'picture']); go(60_000); expect(said.length).toBe(2); });
test('the film does not come: nothing is said about it, and the next title comes a little later', () => { clock.begin(has({ film: true })); go(REST + TRIES - 1); expect(said).toEqual(['film']); go(1); expect(said).toEqual(['film', 'picture', 'had']); clock.comes(20_000); go(AFTER); expect(said).toEqual(['film', 'picture', 'had', 'next']); });
test('less motion, or only one title: nothing turns', () => { clock.begin(has({ stays: true })); go(60_000); expect(said).toEqual([]); });
test('nobody has pressed anything for ten minutes', () => { pressed = now - ASLEEP + 1000; clock.begin(has()); go(STAY); expect(said).toEqual([]); clock.begin(has({ film: true })); go(60_000); expect(said).toEqual([]); pressed = now; clock.begin(has()); go(STAY); expect(said).toEqual(['next']); });
