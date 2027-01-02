import { describe, expect, test } from 'bun:test';
import { before, Leads, SAME_GO } from './leads';
import type { Ready } from './turn';

const y: Ready = 'yes', w: Ready = 'waits', n: Ready = 'never', REST = 950, MAIN = {}, INFO = {}, NEXT = {}, ROW = {};
/** What Left does, as lead.tsx asks it: back to a title, nothing, or the menu */
class Home {
  leads = new Leads(); at: number;
  constructor(at: number, private all: Ready[] = [y, y, y, y, y]) { this.at = at; }
  turn(to: number, t: number) { this.at = to; this.leads.turns(t, REST); }
  left(t: number) {
    const to = before(this.at, this.all);
    if (!(to >= 0 || this.leads.same(t))) return 'menu';
    if (to < 0) { this.leads.ends(t); return 'nothing'; }
    this.turn(to, t); return to;
  }
}
describe('the one before', () => {
  test('one back, and none before the first: it never goes round', () => { expect(before(2, [y, y, y])).toBe(1); expect(before(0, [y, y, y])).toBe(-1); });
  test('one on its way is waited for, one that never comes is passed over', () => { expect(before(2, [y, w, y])).toBe(1); expect(before(2, [y, n, y])).toBe(0); expect(before(1, [n, y, y])).toBe(-1); });
});
describe('Left from the first button', () => {
  test('the first title, at rest: the menu', () => { expect(new Home(0).left(5000)).toBe('menu'); });
  test('the third title: one back, and again from there', () => { const h = new Home(2); expect(h.left(0)).toBe(1); expect(h.left(3000)).toBe(0); expect(h.left(6000)).toBe('menu'); });
  test('five quick ones from the third title: two go back, the rest does nothing, and the menu stays closed', () => { const h = new Home(2); expect([0, 250, 500, 750, 1000].map((t) => h.left(t))).toEqual([1, 0, 'nothing', 'nothing', 'nothing']); });
  test('whoever goes on hammering is still in the same go', () => { const h = new Home(1); h.left(0); for (let t = 250; t < 6000; t += 250) expect(h.left(t)).toBe('nothing'); });
  test('a press of its own, when the first one is at rest: the menu', () => { const h = new Home(1); h.left(0); expect(h.left(REST - 1)).toBe('nothing'); expect(h.left(REST - 1 + SAME_GO)).toBe('menu'); });
  test('after going round to the first one it opens the menu and doesn\'t go back to the last', () => { const h = new Home(4); h.turn(0, 0); expect(h.left(2000)).toBe('menu'); });
  test('less motion is shorter, but two quick presses are still one go', () => { const l = new Leads(); l.turns(0, 200); expect(l.same(250)).toBe(true); expect(l.same(SAME_GO)).toBe(false); });
});
describe('a finger', () => {
  test('quick slides that go on after the first title is there are still one go', () => { const l = new Leads(); l.turns(0, REST); for (let t = 430; t < 6000; t += 440) { l.down(t - 70, MAIN); expect(l.same(t)).toBe(true); l.ends(t); l.up(t + 80); } });
  /** One slide of a finger, as the TV tells of it: where the focus is when it comes down, and while it goes. The last button is asked for when word of the swipe comes */
  const slide = (l: Leads, t: number, way: 1 | -1, over: unknown[]) => { const end = way > 0 ? NEXT : MAIN; l.down(t, over[0]); over.forEach((x, k) => l.goes(t + 20 * (k + 1), x, way * 0.15 * (k + 1), 0)); const does = l.swipes(t + 90, end); l.up(t + 130); return does; };
  test('to the right from the first or a round button: only on to the next button', () => { const l = new Leads(); expect(slide(l, 0, 1, [MAIN, INFO])).toBe(false); expect(slide(l, 2000, 1, [INFO, NEXT])).toBe(false); });
  test('one that runs over all buttons ends at the arrow and turns nothing', () => { const l = new Leads(); expect(slide(l, 0, 1, [MAIN, INFO, NEXT, NEXT, NEXT])).toBe(false); });
  test('to the right from the arrow: the next title, and the focus is still there for the one after', () => { const l = new Leads(); expect(slide(l, 0, 1, [NEXT])).toBe(true); expect(slide(l, 3000, 1, [NEXT])).toBe(true); });
  test('to the left from the arrow or a round button: only to the button beside it, and no further with the same one', () => { const l = new Leads(); expect(slide(l, 0, -1, [NEXT, INFO])).toBe(false); expect(slide(l, 2000, -1, [INFO, MAIN])).toBe(false); expect(slide(l, 4000, -1, [NEXT, INFO, MAIN, MAIN])).toBe(false); });
  test('to the left from the first button: the one before', () => { const l = new Leads(); expect(slide(l, 0, -1, [MAIN])).toBe(true); });
  test('quick ones from the arrow, or from the first button: each of them one title, also while one is on its way', () => { for (const [way, on] of [[1, NEXT], [-1, MAIN]] as const) { const l = new Leads(); for (let t = 0; t < 2200; t += 440) { expect(slide(l, t, way, [on])).toBe(true); l.turns(t + 90, REST); } } });
  test('the other way while a title is on its way: to the button beside it, and no title', () => { const l = new Leads(); slide(l, 0, 1, [NEXT]); l.turns(90, REST); expect(slide(l, 440, -1, [NEXT, INFO])).toBe(false); expect(slide(l, 880, -1, [INFO, MAIN])).toBe(false); expect(slide(l, 1320, -1, [MAIN])).toBe(true); });
  test('once for each slide, however often the TV tells of it', () => { const l = new Leads(); l.down(0, NEXT); expect(l.swipes(80, NEXT)).toBe(true); expect(l.swipes(95, NEXT)).toBe(false); l.up(130); expect(l.swipes(200, NEXT)).toBe(false); });
  test('without the arrow, or from somewhere else, nothing turns', () => { const l = new Leads(); l.down(0, MAIN); expect(l.swipes(80, null)).toBe(false); l.up(130); l.down(1000, null); expect(l.swipes(1080, null)).toBe(false); l.up(1130); l.down(2000, ROW); expect(l.swipes(2080, NEXT)).toBe(false); });
  test('a swipe nobody knows the beginning of turns nothing', () => { const l = new Leads(); expect(l.swipes(0, NEXT)).toBe(false); });
  test('a slide that began while it moved doesn\'t open the menu when it ends after that', () => { const l = new Leads(); l.turns(0, REST); l.down(900, MAIN); for (let t = 920, x = 0; t <= 1200; t += 20) l.goes(t, MAIN, x -= 0.03, 0); expect(l.same(1200)).toBe(true); l.up(1210); expect(l.same(1350)).toBe(true); expect(l.same(1210 + 260)).toBe(false); });
  test('the same finger, after a rest: a new slide', () => { const l = new Leads(); l.turns(0, REST); l.down(900, MAIN); l.goes(950, MAIN, -0.3, 0); expect(l.same(1340)).toBe(true); expect(l.same(1351)).toBe(false); l.goes(1500, MAIN, -0.33, 0); expect(l.same(1510)).toBe(false); expect(l.swipes(1550, MAIN)).toBe(true); });
});
