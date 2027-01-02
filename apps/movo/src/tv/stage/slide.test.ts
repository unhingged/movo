import { describe, expect, test } from 'bun:test';
import { Slide, type Told, type Way } from './slide';

type P = [x: number, y: number];
/** A finger that goes from one place to the next, each in so many ms, and is heard of 60 times a second. leads: the focus moves every time it has gone so far to the side. says: as often as it has gone so far without that, the TV says that nothing lies that way. */
function finger(...way: [to: P, ms: number][]) {
  const s = new Slide(), all: Told[] = []; let t = 10_000, p: P = [0, 0], n = 3, free = 0;
  const go = ({ leads = 0, says = 0.12, lastly = 9999 } = {}) => {
    s.begins(t, n, t - lastly);
    let led = 0, told: P = [0, 0];
    for (const [to, ms] of way) { const a = p, k = Math.max(1, Math.round(ms / 16)); for (let i = 1; i <= k; i++) {
      t += ms / k; p = [a[0] + ((to[0] - a[0]) * i) / k, a[1] + ((to[1] - a[1]) * i) / k];
      if (leads && Math.abs(p[0] - led) >= leads) { led = p[0]; n++; told = p; }
      all.push(s.moves({ x: p[0], y: p[1] }, t, n));
      const x = p[0] - told[0], y = p[1] - told[1];
      if (!leads && says && Math.max(Math.abs(x), Math.abs(y)) >= says) { told = p; all.push(s.nowhere(Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down', t, n)); }
      if (s.goesOn(t)) free = t;
    } }
    all.push(s.ends({ x: p[0], y: p[1] }, t, n));
    const of = (k: keyof Told) => all.map((o) => o[k]).filter(Boolean);
    return { swipe: of('swipe'), nowhere: of('nowhere'), on: of('on') };
  };
  return { go, free: () => free };
}
const NOTHING: Record<string, unknown[]> = { swipe: [], nowhere: [], on: [] }, all = (way: Way) => ({ swipe: [way], nowhere: [way], on: [way] });
const trembles = (n: number, by = 0.01): [P, number][] => Array.from({ length: n }, (_, i) => [[i % 2 ? by : -by * 0.8, i % 3 ? by * 0.6 : -by], 60]);

describe('the TV says that nothing lies further that way', () => {
  for (const ms of [60, 130, 500, 1500, 3000]) test(`half the glass to the left in ${ms} ms`, () => expect(finger([[-0.5, 0], ms]).go()).toEqual(all('left')));
  for (const far of [0.13, 0.18, 0.3]) test(`a short slide is enough, ${far} of the screen`, () => expect(finger([[0, -far], 220]).go()).toEqual(all('up')));
  test('a remote with a smaller glass: what counts is what the TV says, and no number of ours', () => expect(finger([[-0.07, 0], 200]).go({ says: 0.06 })).toEqual(all('left')));
  test('it says it many times in one slide, and it counts once', () => expect(finger([[-0.9, 0], 600]).go({ says: 0.1 })).toEqual(all('left')));
  test('also when the finger has left already, but not long after', () => {
    for (const [late, out] of [[200, all('left')], [500, NOTHING]] as const) { const s = new Slide(); s.begins(0, 1, -9999); s.ends({ x: -0.12, y: 0 }, 60, 1); const o = s.nowhere('left', 60 + late, 1); expect({ swipe: [o.swipe].filter(Boolean), nowhere: [o.nowhere].filter(Boolean), on: [o.on].filter(Boolean) }).toEqual(out as never); }
  });
  test('but not when the finger went another way, or nowhere', () => {
    const s = new Slide(); s.begins(0, 1, -9999); s.moves({ x: 0.06, y: 0.1 }, 90, 1);
    expect(s.nowhere('right', 91, 1)).toEqual({}); expect(s.nowhere('left', 92, 1)).toEqual({});
    const lies = new Slide(); lies.begins(0, 1, -9999); expect(lies.nowhere('left', 20, 1)).toEqual({});
  });
  test('a key is pressed while the finger rests after a slide: that is no slide', () => { const s = new Slide(); s.begins(0, 1, -9999); s.moves({ x: -0.1, y: 0 }, 100, 2); expect(s.nowhere('left', 900, 2)).toEqual({}); });
});

describe('a swipe, for who waits for one', () => {
  test('it is one after a quarter of the screen, whatever it moved', () => expect(finger([[-0.6, 0], 500]).go({ leads: 0.16 })).toEqual({ swipe: ['left'], nowhere: [], on: [] }));
  test('a short one is none, as long as the TV says nothing', () => expect(finger([[-0.2, 0], 300]).go({ says: 0 })).toEqual(NOTHING));
  test('the TV\'s own counts at once, and the same slide isn\'t told twice', () => { const s = new Slide(); s.begins(0, 1, -9999); s.moves({ x: 0.1, y: 0 }, 40, 1); expect(s.swipes('right')).toEqual({ swipe: 'right' }); expect(s.moves({ x: 0.4, y: 0 }, 90, 1).swipe).toBeUndefined(); expect(s.swipes('right')).toEqual({}); });
});

describe('a thumb that only lies there', () => {
  test('says nothing, also after a minute', () => expect(finger(...trembles(900)).go()).toEqual(NOTHING));
  test('and drifts away in half a minute without a word', () => expect(finger([[-0.6, 0.1], 30_000]).go({ says: 0 })).toEqual(NOTHING));
  test('then it slides, and that counts from where it lay', () => expect(finger(...trembles(20), [[-0.4, 0], 400]).go().nowhere).toEqual(['left']));
});

describe('what it moved', () => {
  test('a slide that led the focus somewhere doesn\'t open anything at the end of that, however far it goes on', () => { const s = new Slide(); s.begins(0, 5, -9999); s.moves({ x: -0.15, y: 0 }, 60, 5); s.moves({ x: -0.3, y: 0 }, 120, 6); expect(s.nowhere('left', 180, 6)).toEqual({}); s.moves({ x: -0.5, y: 0 }, 200, 6); expect(s.nowhere('left', 210, 6).nowhere).toBeUndefined(); });
  test('the next one does, also right after it', () => { const s = new Slide(); s.begins(1000, 6, 700); s.moves({ x: -0.15, y: 0 }, 1060, 6); expect(s.nowhere('left', 1070, 6).nowhere).toBe('left'); });
  test('not one that comes while the row still moves', () => { expect(finger([[-0.3, 0], 130]).go({ lastly: 60 }).nowhere).toEqual([]); expect(finger([[-0.3, 0], 130]).go({ lastly: 200 }).nowhere).toEqual(['left']); });
  test('the finger stops at the first cover, stays there and goes on: that is a new one', () => {
    const s = new Slide(); s.begins(0, 1, -9999); s.moves({ x: -0.15, y: 0 }, 200, 2); s.moves({ x: -0.3, y: 0 }, 400, 2); expect(s.nowhere('left', 410, 2).nowhere).toBeUndefined();
    s.moves({ x: -0.31, y: 0 }, 900, 2); s.moves({ x: -0.45, y: 0 }, 1000, 2); expect(s.nowhere('left', 1010, 2).nowhere).toBe('left');
  });
});

describe('between two ways', () => {
  test('down through the menu with a little to the side stays down', () => expect(finger([[0.2, 0.6], 500]).go().on).toEqual(['down']));
  test('right across it is neither', () => expect(finger([[0.5, 0.5], 500]).go()).toEqual(NOTHING));
  test('down through two entries, and the thumb rolls a little to the right: the menu stays', () => {
    const s = new Slide(); s.begins(0, 1, -9999); s.moves({ x: 0.01, y: 0.12 }, 60, 2); s.moves({ x: 0.03, y: 0.25 }, 120, 3); s.moves({ x: 0.12, y: 0.27 }, 180, 3);
    expect(s.nowhere('right', 185, 3)).toEqual({});
  });
  test('down through two entries and then far to the right: it leaves the menu', () => {
    const s = new Slide(); s.begins(0, 1, -9999); let on: unknown;
    for (const [x, y, t, n] of [[0, 0.1, 60, 1], [0.01, 0.2, 120, 2], [0.02, 0.35, 180, 3]] as const) on = s.moves({ x, y }, t, n).on ?? on;
    expect(on).toBeUndefined(); expect(s.moves({ x: 0.3, y: 0.37 }, 400, 3).on).toBe('right');
  });
});

test('each thing once: the way back of the thumb doesn\'t undo what the slide did', () => expect(finger([[-0.6, 0], 200], [[-0.1, 0], 200]).go()).toEqual(all('left')));

describe('whether it still goes on, for what opened or closed under it', () => {
  const opens = (...way: [x: number, y: number, t: number][]) => { const s = new Slide(); s.begins(0, 1, -9999); s.moves({ x: 0, y: -0.12 }, 100, 1); s.heads('up', 100); for (const [x, y, t] of way) s.moves({ x, y }, t, 1); return s; };
  test('as long as it gets further', () => { const s = opens([0, -0.16, 130], [0, -0.3, 200], [0, -0.5, 300]); expect(s.goesOn(310)).toBe(true); expect(s.goesOn(450)).toBe(false); });
  test('not when it rests, and not when it trembles there', () => { expect(opens().goesOn(250)).toBe(false); const s = opens(); for (let t = 110, i = 0; t < 900; t += 16, i++) { s.moves({ x: 0, y: -0.12 + (i % 2 ? 0.02 : -0.012) }, t, 1); } expect(s.goesOn(900)).toBe(false); });
  test('not when it turns', () => expect(opens([0, -0.3, 160], [0, -0.2, 190]).goesOn(195)).toBe(false));
  test('not when it was lifted', () => { const s = opens([0, -0.3, 160]); s.ends({ x: 0, y: -0.31 }, 170, 1); expect(s.goesOn(171)).toBe(false); s.heads('up', 172); expect(s.goesOn(173)).toBe(false); });

  test('what opened stays shut above, as long as it is the same slide: resting, trembling and going on don\'t end it', () => { const s = opens([0, -0.3, 160]); expect(s.same()).toBe(true); for (let t = 170, i = 0; t < 2500; t += 16, i++) s.moves({ x: 0, y: -0.3 + (i % 2 ? 0.01 : -0.008) }, t, 1); expect(s.same()).toBe(true); });
  test('lifted, the focus went on, or a new slide after a rest ends it', () => {
    const up = opens([0, -0.3, 160]); up.ends({ x: 0, y: -0.3 }, 170, 1); expect(up.same()).toBe(false);
    expect(opens([0, -0.3, 160], [0, -0.1, 260]).same()).toBe(true);
    const went = opens([0, -0.3, 160]); went.moves({ x: 0, y: -0.1 }, 260, 2); expect(went.same()).toBe(false);
    const anew = opens([0, -0.3, 160]); anew.moves({ x: 0, y: -0.3 }, 700, 1); expect(anew.same()).toBe(true); anew.moves({ x: 0, y: -0.36 }, 730, 1); expect(anew.same()).toBe(false);
  });
});
