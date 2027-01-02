import { expect, test } from 'bun:test';
import { anew, ask, begin, causeOf, missed, phaseOf, secondsLeft, type Cause, type Lost, type Net } from './lost';
import type { Sign } from './signs';

const S = 1000;
/** Lets the time go by, and movo never answers. Every try takes so long and tells this. What is asked when, and what is said when, in seconds. */
function goes(sign: Sign, { takes, until, net = 'other', near = true, apple = false }: { takes: number; until: number; net?: Net; near?: boolean; apple?: boolean }) {
  let l: Lost = begin(0), was = '';
  const asked = [0], said: [number, string][] = [], c = (): Cause => causeOf(l.sign, net, near, apple);
  for (let now = 0; now <= until * S; now += 50) {
    if (l.trying !== null && now - l.trying >= takes * S) l = missed(l, now, sign, causeOf(sign, net, near, apple));
    if (l.next !== null && now >= l.next) { l = ask(l, now); asked.push(now / S); }
    const p = phaseOf(l, now, c());
    if (p !== was) said.push([now / S, p]);
    was = p;
  }
  return { asked: asked.map(Math.round), said: said.map(([n, p]) => `${Math.round(n)} ${p}`), l, cause: c() };
}

test('silence: one try after the other for fifteen seconds, then longer and longer breaks', () => {
  const g = goes('silence', { takes: 5, until: 170 });
  expect(g.said).toEqual(['0 mark', '1 say', '5 why', '15 rest']);
  // 10, 20, 40 and 60 seconds after the end of the one before
  expect(g.asked).toEqual([0, 5, 10, 25, 50, 95, 160]);
  expect(g.cause).toBe('off');
});
test('a quick no is asked again at 1, 3, 7 and 15 seconds, and its reason is said after 3', () => {
  const g = goes('refused', { takes: 0.1, until: 60 });
  expect(g.asked).toEqual([0, 1, 3, 7, 15, 25, 45]);
  expect(g.said).toEqual(['0 mark', '1 say', '3 why', '15 rest']);
  expect(g.cause).toBe('down');
});
test('a computer that is off can say so quickly, and it is still asked with breaks', () => expect(goes('silence', { takes: 0.1, until: 20 }).asked).toEqual([0, 1, 3, 7, 15]));
test('the breaks never get longer than a minute', () => {
  const { asked } = goes('refused', { takes: 0, until: 900 });
  expect(asked.slice(-3).map((n, i, all) => (i ? n - all[i - 1]! : 60))).toEqual([60, 60, 60]);
});
test('what the device or movo knows is said after a second, and it doesn\'t look busy', () => {
  expect(goes('offline', { takes: 0, until: 5, net: 'none' }).said).toEqual(['0 mark', '1 rest']);
  expect(goes('starting', { takes: 0.1, until: 5 }).said).toEqual(['0 mark', '1 rest']);
  expect(goes('starting', { takes: 0.1, until: 9 }).asked).toEqual([0, 2, 4, 6, 8]);
  expect(goes('offline', { takes: 0, until: 5, apple: true }).cause).toBe('block');
});
test('without a network it asks now and then all the same, and says no seconds', () => {
  const g = goes('offline', { takes: 0, until: 40, net: 'none' });
  expect(g.asked).toEqual([0, 10, 30]);
  expect(secondsLeft(g.l, 40 * S, g.cause)).toBeNull();
});
test('only what can be known', () => {
  const all: [Sign | null, Net, boolean, boolean, Cause][] = [
    [null, 'other', true, true, 'off'], ['silence', 'cell', true, true, 'vpn'], ['silence', 'cell', false, true, 'off'], [null, 'none', true, true, 'net'],
    ['name', 'other', false, true, 'moved'],
    // movo.local isn't found: nobody at home answers to it. On the mobile network it is the way that is missing
    ['name', 'other', true, true, 'off'], ['name', 'cell', true, true, 'vpn'],
    ['refused', 'cell', true, true, 'down'], ['other', 'other', false, true, 'down'], ['cert', 'cell', false, true, 'cert'],
    // Only an iPhone has this switch, and only for addresses at home
    ['offline', 'other', true, true, 'block'], ['offline', 'other', false, true, 'off'], ['offline', 'other', true, false, 'off'], ['offline', 'cell', true, true, 'vpn'],
  ];
  for (const [sign, net, near, apple, is] of all) expect([sign, net, near, apple, causeOf(sign, net, near, apple)]).toEqual([sign, net, near, apple, is]);
});
test('Try now asks at once, and the breaks begin anew', () => {
  const { l } = goes('silence', { takes: 0.1, until: 100 });
  expect(l.breaks).toBe(4);
  const pressed = ask(l, 100 * S, true);
  expect([pressed.trying, pressed.next, pressed.breaks, pressed.pressed]).toEqual([100 * S, null, 0, true]);
  expect(secondsLeft(missed(pressed, 101 * S, 'silence', 'off'), 101 * S, 'off')).toBe(10);
});
test('another network: what was known isn\'t true any more, and the words don\'t start over', () => {
  const l = anew({ ...begin(0), sign: 'offline' }, 400);
  expect([l.sign, phaseOf(l, 400, 'off')]).toEqual([null, 'say']);
  expect(phaseOf(anew(begin(0), 40 * S), 40 * S, 'off')).toBe('rest');
});
test('a home that somebody has just chosen is named at once', () => expect(phaseOf(begin(9 * S, true), 9 * S, 'off')).toBe('say'));
test('seconds are whole ones and never zero', () => {
  const l = { ...begin(0), trying: null, next: 10 * S };
  expect([0, 100, 9100, 10_050].map((now) => secondsLeft(l, now, 'off'))).toEqual([10, 10, 1, 1]);
});
