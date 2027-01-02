import { describe, expect, test } from 'bun:test';
import { backDoes, countSays, entriesOf, entrySays, opensBy, placeOf, signSays, type Stands } from './places';

const boss = entriesOf({ boss: true, asked: 2, downloads: 1, unread: 3 }), mate = entriesOf({ boss: false, asked: 3, downloads: 0, unread: 3 });
const top: Stands = { over: 0, menu: null, deep: false, away: false, tops: false, home: true, android: false };

describe('what stands in the menu', () => {
  test('everything that was in the bar, each with a word', () => {
    expect(boss.map((e) => e.title)).toEqual(['Search', 'Home', 'Library', 'Requests', 'Downloads', 'Inbox', 'Who is watching?']);
    expect(boss.map((e) => e.count)).toEqual([0, 0, 0, 2, 1, 3, 0]);
  });
  test('downloads are only there for whoever runs movo', () => expect(mate.map((e) => e.id)).toEqual(['/search', '/', '/library', '/requests', '/inbox', 'who']));
  test('the same news is counted once', () => expect(mate.filter((e) => e.count).map((e) => e.id)).toEqual(['/inbox']));
  test('a page over another one is no place of its own', () => {
    expect(placeOf(boss, '/library')?.title).toBe('Library');
    for (const path of ['/inbox', '/account', '/title/1', 'who']) expect(placeOf(boss, path === 'who' ? '/who' : path)).toBeNull();
    expect(placeOf(mate, '/downloads')).toBeNull();
  });
  test('what a screen reader says', () => {
    expect(signSays('Library', true)).toBe('Menu. You are on Library. Something waits');
    expect(signSays('Home', false)).toBe('Menu. You are on Home');
    expect(entrySays(boss[3]!)).toBe('Requests, 2 new');
    expect(entrySays(boss[1]!)).toBe('Home');
    expect([1, 99, 100].map(countSays)).toEqual(['1', '99', '99+']);
  });
});

describe('what opens it', () => {
  test('Left and Up, when nothing is there', () => { expect(opensBy(-1, 0, '/')).toBe('left'); expect(opensBy(0, -1, '/library')).toBe('up'); });
  test('never Right or Down', () => { expect(opensBy(1, 0, '/')).toBeNull(); expect(opensBy(0, 1, '/')).toBeNull(); });
  test('in the search Left stays in the letters, and Up opens it', () => { expect(opensBy(-1, 0, '/search')).toBeNull(); expect(opensBy(0, -1, '/search')).toBe('up'); });
});

describe('Back', () => {
  test('closes what lies on top before anything else', () => { for (const menu of [null, 'left', 'back'] as const) expect(backDoes({ ...top, over: 1, menu, deep: true, away: true })).toBe('shut'); });
  test('closes the menu only when Left opened it', () => { for (const home of [true, false]) expect(backDoes({ ...top, menu: 'left', home, away: true })).toBe('close'); });
  test('leaves movo from Home when Back or Up opened it, and goes Home from anywhere else', () => {
    for (const menu of ['back', 'up'] as const) { expect(backDoes({ ...top, menu })).toBe('tv'); expect(backDoes({ ...top, menu, home: false })).toBe('home'); }
  });
  test('goes to the start of a scrolled page first, and then opens the menu', () => { expect(backDoes({ ...top, away: true })).toBe('start'); expect(backDoes(top)).toBe('menu'); expect(backDoes({ ...top, home: false })).toBe('menu'); });
  test('a page over another one stays as it was', () => {
    expect(backDoes({ ...top, deep: true, away: true, tops: true })).toBe('tv');
    expect(backDoes({ ...top, deep: true, away: true, tops: true, android: true })).toBe('start');
    expect(backDoes({ ...top, deep: true, away: true, android: true })).toBe('tv');
    expect(backDoes({ ...top, deep: true, android: true })).toBe('tv');
  });
});

