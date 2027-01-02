import { expect, test } from 'bun:test';
import { CARD, TIME } from './large';
import { TITLE } from './sizes';
import { Begins, filmWaits } from './waits';

const SIDE = 40, WIDE = 960;

test('the line over the buttons ends before what stands at the right, on a page and on a card', () => {
  const right = WIDE - SIDE - TITLE.scores.wide, room = (wide: number, at: number) => at - (SIDE + wide);
  expect(room(TITLE.facts.wide, right)).toBeGreaterThanOrEqual(12);
  // On a card the words at the left stand further in, and those at the right too: as much on both sides, in units of half a point
  expect(room(TITLE.facts.card, right - 2 * (CARD.words / 2))).toBeGreaterThanOrEqual(12);
});

test('a page that was opened directly begins its film as long after the press as a card and Home do', () => {
  expect(filmWaits(1000, 1000)).toEqual({ loads: TIME.loads, plays: TIME.film, gives: TIME.film + TIME.waits });
});
test('a title that is known late still begins at the same moment, or at once, and never before', () => {
  expect(filmWaits(1000, 1400)).toEqual({ loads: TIME.loads - 400, plays: TIME.film - 400, gives: TIME.film - 400 + TIME.waits });
  expect(filmWaits(1000, 9000)).toEqual({ loads: 0, plays: 0, gives: TIME.waits });
});
test('back at the top, or after something lay over the page, it waits as long again', () => {
  expect(filmWaits(null, 50_000)).toEqual({ loads: TIME.loads, plays: TIME.film, gives: TIME.film + TIME.waits });
});

const WAITS = { loads: TIME.loads, plays: TIME.film, gives: TIME.film + TIME.waits };
test('opened before the film began on its card, a page waits from there as one that was opened directly', () => {
  const card = new Begins(1000), page = new Begins(3000);
  expect(card.next(1000)).toEqual(WAITS);
  card.turns(3000);
  expect(card.next(3000)).toEqual(WAITS);
  expect(page.next(3000)).toEqual(WAITS);
});
test('a film seen to its end, on the card or on the page, does not begin again until another card was there', () => {
  const it = new Begins(0);
  it.next(0); it.ended();
  expect(it.next(30_000)).toBeNull();
  it.turns(40_000);
  expect(it.next(40_000)).toBeNull();
  it.comes(50_000);
  expect(it.next(50_000)).toEqual(WAITS);
});
test('a film that was cut off begins again, and waits as long as the first time', () => {
  const it = new Begins(0);
  it.next(0);
  expect(it.next(600_000)).toEqual(WAITS);
});
