import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test';
import { between, fader, LOUD, SOUND, soundGoes, Voice, WHOLE } from './sound';

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.runAllTimers(); jest.useRealTimers(); });
/** A player that only remembers how loud it is */
function player() {
  const p = { open: false, loud: 0, most: 0, jump: 0, voice: null as unknown as Voice }, go = fader((to) => { p.jump = Math.max(p.jump, Math.abs(to - p.loud)); p.loud = to; p.most = Math.max(p.most, to); });
  p.voice = new Voice({ open: () => { p.open = true; }, shut: () => { p.open = false; }, fade: go });
  return p;
}
const wait = (ms: number) => { for (let t = 0; t < ms; t += 2) jest.advanceTimersByTime(2); };
/** A piece that runs for so long from now on */
const piece = (long: number) => { const end = Date.now() + long; return () => end - Date.now(); };

describe('a fade', () => {
  test('from nothing and back to nothing, exactly', () => { expect(between(0, LOUD, 0)).toBe(0); expect(between(0, LOUD, 1)).toBeCloseTo(LOUD); expect(between(LOUD, 0, 1)).toBe(0); expect(between(LOUD, 0, 2)).toBe(0); });
  test('it never goes back on its way', () => { let last = 0; for (let k = 0; k <= 1; k += 0.01) { const n = between(0, LOUD, k); expect(n).toBeGreaterThanOrEqual(last); last = n; } });
});
describe('one piece', () => {
  test('it comes in 0.8 s and is never louder than LOUD', () => { const p = player(); p.voice.comes(piece(20_000)); expect(p.open).toBe(true); expect(p.loud).toBe(0); wait(SOUND.comes / 2); expect(p.loud).toBeGreaterThan(0.1); expect(p.loud).toBeLessThan(0.25); wait(SOUND.comes); expect(p.loud).toBeCloseTo(LOUD); expect(p.most).toBeCloseTo(LOUD); });
  test('it goes in 0.2 s, before its picture does, and the player is silent then', () => { const p = player(); p.voice.comes(piece(20_000)); wait(2000); p.voice.goes(); wait(100); expect(p.loud).toBeGreaterThan(0); expect(p.open).toBe(true); wait(130); expect(p.loud).toBe(0); expect(p.open).toBe(false); });
  test('no step one could hear as a click', () => { const p = player(); p.voice.comes(piece(20_000)); wait(2000); p.voice.goes(); wait(400); expect(p.jump).toBeLessThan(0.1); });
  test('it goes out with its end', () => { const p = player(); p.voice.comes(piece(5000)); wait(4100); expect(p.loud).toBeCloseTo(LOUD); wait(880); expect(p.loud).toBeLessThan(0.01); wait(60); expect(p.open).toBe(false); });
  test('it got stuck on its way: the end comes later', () => { const p = player(); let left = 5000; const t = setInterval(() => { left -= 50; }, 100); p.voice.comes(() => left); wait(6000); expect(p.loud).toBeCloseTo(LOUD); wait(4200); expect(p.open).toBe(false); clearInterval(t); });
  test('somebody goes on while it is coming, or while it ends', () => { const p = player(); p.voice.comes(piece(20_000)); wait(300); const had = p.loud; p.voice.goes(); wait(20); expect(p.loud).toBeLessThanOrEqual(had); wait(220); expect(p.open).toBe(false); const q = player(); q.voice.comes(piece(3000)); wait(2400); q.voice.goes(); wait(230); expect(q.open).toBe(false); });
  test('it comes back while it goes: from where it is, without a jump to nothing', () => { const p = player(); p.voice.comes(piece(20_000)); wait(1500); p.voice.goes(); wait(90); const at = p.loud; p.voice.comes(piece(20_000)); wait(20); expect(p.loud).toBeGreaterThanOrEqual(at); wait(900); expect(p.loud).toBeCloseTo(LOUD); expect(p.open).toBe(true); });
  test('the whole screen: as loud as a film, and back', () => { const p = player(); p.voice.comes(piece(20_000)); wait(1000); p.voice.whole(true); wait(SOUND.turns + 20); expect(p.loud).toBeCloseTo(WHOLE); p.voice.whole(false); wait(SOUND.turns + 20); expect(p.loud).toBeCloseTo(LOUD); });
  test('who presses lets it go at once, and word of it that comes later doesn\'t make it longer', () => { const p = player(); p.voice.comes(piece(20_000)); wait(1500); soundGoes(); wait(120); p.voice.goes(); wait(100); expect(p.loud).toBe(0); expect(p.open).toBe(false); soundGoes(); });
  test('the player goes away: nothing of it runs on', () => { const p = player(); p.voice.comes(piece(20_000)); wait(1000); p.voice.cut(); expect(p.open).toBe(false); wait(30_000); expect(p.loud).toBe(0); });
});
test('never two at once: the next one waits until the one before is gone', () => {
  const a = player(), b = player();
  a.voice.comes(piece(20_000)); wait(1500); b.voice.comes(piece(20_000));
  for (let t = 0; t < 1200; t += 4) { wait(4); expect(Math.min(a.loud, b.loud)).toBe(0); }
  expect(a.open).toBe(false); expect(b.loud).toBeCloseTo(LOUD);
});
test('one that only waited for the one before, and isn\'t wanted any more, is never heard', () => { const a = player(), b = player(); a.voice.comes(piece(20_000)); wait(1500); b.voice.comes(piece(20_000)); wait(50); b.voice.goes(); wait(2000); expect(b.most).toBe(0); expect(b.open).toBe(false); expect(a.open).toBe(false); });
test('from card to card, quickly: at the end only the last one is heard', () => {
  const all = [0, 1, 2, 3, 4].map(player);
  for (const p of all) { all.forEach((q) => q !== p && q.voice.goes()); p.voice.comes(piece(20_000)); for (let t = 0; t < 250; t += 5) { wait(5); expect(all.filter((q) => q.loud > 0).length).toBeLessThanOrEqual(1); } }
  wait(1500); expect(all.map((p) => p.open)).toEqual([false, false, false, false, true]);
});
