import { expect, test } from 'bun:test';
import { EARLY, GOES, RESTS, SETTLES, Undo, type Taken } from './undo';

/** A TV with a clock that only goes when it is told. */
function tv() {
  let now = 0, n = 0; const all = new Map<number, { at: number; does: () => void }>(), said: string[] = [];
  const u = new Undo((does, ms) => { const k = ++n; all.set(k, { at: now + ms, does }); return () => void all.delete(k); }, () => now);
  const goes = (ms: number) => { const end = now + ms; for (;;) { const next = [...all].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!next) break; now = next[1].at; all.delete(next[0]); next[1].does(); } now = end; };
  const takes = (key: string, more: Partial<Taken> = {}) => u.offers({ key, view: key, leaves: () => void said.push(`${key} goes`), back: () => void said.push(`${key} is back`), ...more });
  return { u, goes, takes, said };
}

test('it stays for as long as the focus is on it, and movo hears nothing', () => { const t = tv(); t.takes('andor'); t.goes(40); t.u.moved('andor'); t.goes(600_000); expect(t.u.is('andor')).toBe(true); expect(t.said).toEqual([]); });
test('OK brings it back, once, and then it is over', () => { const t = tv(); t.takes('andor'); t.u.moved('andor'); t.goes(2000); t.u.takes('andor'); t.u.takes('andor'); t.u.moved('dune'); t.goes(5000); expect(t.said).toEqual(['andor is back']); });
test('the second of two quick presses does nothing', () => { const t = tv(); t.takes('andor'); t.goes(EARLY - 1); expect(t.u.takes('andor')).toBe(false); expect(t.u.is('andor')).toBe(true); });
test('whoever moves on leaves it, once the focus rests', () => { const t = tv(); t.takes('andor'); t.u.moved('andor'); t.goes(2000); t.u.moved('dune'); t.goes(RESTS - 1); expect(t.said).toEqual([]); t.goes(1); expect(t.said).toEqual(['andor goes']); });
test('with the key held down the row closes only at the end of the way', () => { const t = tv(); t.takes('andor'); t.u.moved('andor'); t.goes(2000); for (let i = 0; i < 9; i++) { t.u.moved(`card ${i}`); t.goes(120); expect(t.said).toEqual([]); } t.goes(RESTS); expect(t.said).toEqual(['andor goes']); });
test('whoever comes back at once finds it still there', () => { const t = tv(); t.takes('andor'); t.u.moved('andor'); t.goes(2000); t.u.moved('dune'); t.goes(200); t.u.moved('andor'); t.goes(5000); expect(t.u.is('andor')).toBe(true); expect(t.said).toEqual([]); });
test('a sheet that closes may put the focus somewhere else on its way', () => { const t = tv(); t.takes('andor'); t.goes(30); t.u.moved('the first card'); t.goes(300); t.u.moved('andor'); t.goes(5000); expect(t.u.is('andor')).toBe(true); });
test('when the focus never comes back to it, it goes', () => { const t = tv(); t.takes('andor'); t.goes(SETTLES); expect(t.said).toEqual(['andor goes']); });
test('only one at a time', () => { const t = tv(); t.takes('andor'); t.u.moved('andor'); t.goes(2000); t.takes('dune'); expect(t.said).toEqual(['andor goes']); expect(t.u.is('dune')).toBe(true); });
test('its card isn\'t there any more', () => { const t = tv(); t.takes('andor'); t.u.moved('andor'); t.goes(2000); t.u.left('dune'); expect(t.said).toEqual([]); t.u.left('andor'); expect(t.said).toEqual(['andor goes']); });
/** Lets every promise say what it has to */
const soon = () => new Promise((ok) => setTimeout(ok, 0));
test('while movo hasn\'t answered yet it is gone for everybody who looks, and afterwards the list says it', async () => {
  const t = tv(); let answers = () => {}, heard = 0; t.u.hear(() => { heard++; });
  t.takes('andor', { leaves: () => new Promise<void>((ok) => { answers = ok; }) }); t.u.moved('dune'); t.goes(5000);
  expect([...t.u.gone()]).toEqual(['andor']); const was = t.u.gone(); expect(t.u.gone()).toBe(was);
  const before = heard; answers(); await soon(); expect([...t.u.gone()]).toEqual([]); expect(heard).toBeGreaterThan(before);
});
test('movo said no: the card comes back, but not while it still goes', async () => { const t = tv(); t.takes('andor', { leaves: () => Promise.reject(new Error('no')) }); t.goes(SETTLES); await soon(); expect(t.u.gone().has('andor')).toBe(true); t.goes(GOES); await soon(); expect(t.u.gone().has('andor')).toBe(false); });
test('movo answered late that it is marked: whoever is somewhere else by then sees nothing', () => { const t = tv(); t.u.moved('dune'); t.takes('andor', { leaves: undefined }); expect(t.u.is('andor')).toBe(false); t.u.moved('andor'); expect(t.u.is('andor')).toBe(true); t.u.moved('dune'); expect(t.u.is('andor')).toBe(false); });
test('what was only marked isn\'t gone', () => { const t = tv(); t.takes('andor', { leaves: undefined }); t.goes(SETTLES); expect(t.u.now).toBe(null); expect(t.u.gone().size).toBe(0); });
