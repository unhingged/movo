import { afterAll, beforeEach, describe, expect, jest, mock, test } from 'bun:test';

/* The frame around the pages, without a screen: who has the focus while the menu at the side opens, stays and closes. */
const asked: unknown[] = [], last = { view: null as unknown, begin: null, play: null, pressed: 0, went: 0, moved: 0, kick: null, further: null }, later: [unknown, number][] = [];
mock.module('./focus', () => ({ focusOn: (v: unknown) => { asked.push(v); }, gone: new WeakSet(), last, menu: { open: false, way: null }, showsLater: (v: unknown, ms: number) => { later.push([v, ms]); } }));
mock.module('./pt', () => ({ HIGH: 540, pt: (n: number) => 2 * n }));
mock.module('./move', () => ({ MENU: { lifts: 530 } }));
const { frame, RoomState } = await import('./keep'), { menu, gone } = await import('./focus');

const cover = { cover: 1 }, first = { first: 1 }, home = { entry: '/' }, library = { entry: '/library' };
let room: InstanceType<typeof RoomState>;
/** The TV says that something has the focus */
const on = (view: unknown, at: typeof room | null = room) => { last.view = view; frame.at(view, at, 0); };
// The next file would get the clock that stands still, and wait for it
afterAll(() => { jest.clearAllTimers(); jest.useRealTimers(); });
beforeEach(() => {
  jest.useFakeTimers();
  frame.clear(); frame.drops();
  frame.side = { has: (v) => v === home || v === library, to: () => (last.view === library ? library : home) };
  room = new RoomState(false); frame.enter(room); frame.begin(first, room, 0); on(first); on(cover);
  jest.advanceTimersByTime(2000); asked.length = 0; later.length = 0;
});

describe('the menu at the side', () => {
  test('opens on a page that has it, and only once', () => { expect(frame.opens('left')).toBe(true); expect(frame.opens('up')).toBe(false); expect([frame.now.menu, menu.open]).toEqual(['left', true]); });
  test('not on a page over another one, and not under a sheet', () => {
    const shut = frame.open(() => null); expect(frame.opens('left')).toBe(false); shut();
    frame.enter(new RoomState(true)); expect(frame.opens('left')).toBe(false);
  });
  test('closing gives the focus back at once to what had it, and that lifts later', () => {
    frame.opens('left'); on(home, null); asked.length = 0;
    frame.closes();
    expect(asked).toEqual([cover]); expect(later).toEqual([[cover, 530]]); expect([frame.now.menu, menu.open]).toEqual([null, false]);
  });
  test('a finger closes it and goes on: the page has the focus only when that has stopped', () => {
    frame.opens('left'); on(home, null); asked.length = 0;
    frame.slides(); expect([frame.now.menu, frame.now.slips]).toEqual(['left', 'out']);
    frame.slipped(); expect([frame.now.menu, menu.open, frame.now.slips]).toEqual([null, false, 'out']);
    // What the TV would take the focus to meanwhile is no place somebody went to
    on({ other: 1 }); jest.advanceTimersByTime(300); expect(asked).toEqual([]); expect(room.back).toBe(cover);
    frame.lets(); expect(asked).toEqual([cover]); expect(later).toEqual([[cover, 230]]); expect([frame.now.slips, frame.taken()]).toEqual([null, false]);
  });
  test('it goes also when nothing could take the focus meanwhile', () => { frame.opens('left'); on(home, null); frame.slides(); jest.advanceTimersByTime(250); expect([frame.now.menu, frame.now.slips]).toEqual([null, null]); expect(asked).toContain(cover); });
  test('a finger opens it and goes on: where one is has the focus at once, and what lies over it is free when the finger has stopped', () => {
    asked.length = 0; expect(frame.opens('up', true)).toBe(true); expect(frame.now.slips).toBe('in');
    jest.advanceTimersByTime(1); expect(asked).toEqual([home]); on(home, null);
    frame.lets(); jest.advanceTimersByTime(2000); expect([frame.now.menu, frame.now.slips]).toEqual(['up', null]); expect(asked).toEqual([home]);
  });
  test('the page has the focus again also when nobody ever says that the finger has stopped', () => { frame.opens('left'); on(home, null); frame.slides(); frame.slipped(); frame.blurs(home); asked.length = 0; jest.advanceTimersByTime(900); expect([frame.now.menu, frame.now.slips]).toEqual([null, null]); expect(asked).toContain(cover); });
  test('Back while the finger still goes on opens it again, and nothing is left over', () => { frame.opens('left'); on(home, null); frame.slides(); frame.slipped(); expect(frame.opens('back')).toBe(true); expect([frame.now.menu, frame.now.slips]).toEqual(['back', null]); });
  test('while it is open nothing on the page keeps the focus or becomes its place', () => {
    frame.opens('left'); on(home, null); asked.length = 0;
    on({ other: 1 }); jest.advanceTimersByTime(1);
    expect(asked).toEqual([home]); expect(room.back).toBe(cover);
  });
  test('it stays when the page behind it only becomes another one, and closing leads to what is there now', () => {
    frame.opens('up'); on(home, null);
    const full = new RoomState(false), button = { button: 1 };
    frame.enter(full); frame.begin(button, full, 0); asked.length = 0; jest.advanceTimersByTime(2000);
    expect(frame.now.menu).toBe('up'); expect(asked).toEqual([]);
    frame.closes(); expect(asked[0]).toBe(button);
  });
  test('it goes when the page comes that somebody chose in it', () => {
    frame.opens('left'); on(library, null); frame.leaves();
    expect([frame.now.menu, frame.now.goes]).toEqual(['left', true]);
    frame.enter(new RoomState(false)); expect([frame.now.menu, frame.now.goes]).toEqual([null, false]);
    jest.advanceTimersByTime(2000); expect(frame.now.menu).toBeNull();
  });
  test('and it closes when none comes', () => { frame.opens('left'); on(library, null); frame.leaves(); asked.length = 0; jest.advanceTimersByTime(901); expect(frame.now.menu).toBeNull(); expect(asked[0]).toBe(cover); });
  test('it goes under a page that comes by itself', () => { frame.opens('left'); frame.enter(new RoomState(true)); expect(frame.now.menu).toBeNull(); });
  test('without anything to choose on the page it closes all the same', () => { frame.enter(new RoomState(false)); frame.opens('back'); asked.length = 0; frame.closes(); expect(frame.now.menu).toBeNull(); expect(asked).toEqual([]); });
  test('it knows whether the focus is still in it, also after it closed', () => {
    expect(frame.now.inside).toBe(false); frame.opens('left'); on(home, null); expect(frame.now.inside).toBe(true);
    frame.closes(); expect(frame.now.inside).toBe(true); on(cover); expect(frame.now.inside).toBe(false);
  });
  test('Down scrolls nothing while a film has the whole screen, and after it does again', () => { let to = 0; room.most = 900; room.to = (y) => { to = y; }; room.whole = true; expect(frame.further(1)).toBe(true); expect(to).toBe(0); room.whole = false; expect(frame.further(1)).toBe(true); expect(to).toBeGreaterThan(0); });
  test('Down in it scrolls nothing', () => { room.most = 900; room.to = () => { throw new Error('scrolled'); }; frame.opens('left'); expect(frame.further(1)).toBe(false); });
});

/** It is open, and nobody chose anything in it. Then either something in it has the focus, or it is asked for right now and the menu closes soon. */
describe('an open menu always has the focus', () => {
  const other = { other: 1 }, open = () => !!frame.now.menu;
  test('nothing ever says that it got it: it is asked for, asked for again after 0.3 s, and then the menu closes and the page has it', () => {
    asked.length = 0; frame.opens('left'); jest.advanceTimersByTime(299); const before = asked.length; expect(before).toBeGreaterThan(3); expect(new Set(asked)).toEqual(new Set([home]));
    jest.advanceTimersByTime(250); expect(asked.length).toBeGreaterThan(before); expect(open()).toBe(true);
    asked.length = 0; jest.advanceTimersByTime(60); expect([open(), menu.open]).toEqual([false, false]); expect(asked[0]).toBe(cover);
  });
  for (const how of ['left', 'up', 'back'] as const) for (const slides of [false, true]) test(`however it opened: ${how}${slides ? ', by a finger' : ''}`, () => { frame.opens(how, slides); jest.advanceTimersByTime(650); expect(open()).toBe(false); frame.opens(how, slides); on(home, null); jest.advanceTimersByTime(5000); expect(open()).toBe(true); });
  test('it came late, and the menu stays', () => { frame.opens('left'); jest.advanceTimersByTime(540); on(home, null); asked.length = 0; jest.advanceTimersByTime(5000); expect(open()).toBe(true); expect(asked).toEqual([]); });
  test('from one entry to the next, whichever word comes first: nobody asks for anything', () => {
    frame.opens('left'); on(home, null); asked.length = 0;
    frame.blurs(home); jest.advanceTimersByTime(30); on(library, null);
    on(home, null); frame.blurs(library);
    jest.advanceTimersByTime(5000); expect(asked).toEqual([]); expect(open()).toBe(true);
  });
  test('it was lost much later, without a word of where it went', () => {
    frame.opens('left'); on(home, null); on(library, null); frame.blurs(home); jest.advanceTimersByTime(20_000); asked.length = 0;
    frame.blurs(library); jest.advanceTimersByTime(61); expect(asked).toEqual([library]); on(library, null); jest.advanceTimersByTime(5000); expect(open()).toBe(true);
    frame.blurs(library); jest.advanceTimersByTime(601); expect(open()).toBe(false);
  });
  test('the page takes it after the menu had it: it comes back, and its place on the page stays', () => { frame.opens('left'); on(home, null); on(other); frame.blurs(home); asked.length = 0; jest.advanceTimersByTime(1); expect(asked).toEqual([home]); on(home, null); jest.advanceTimersByTime(5000); expect(open()).toBe(true); expect(room.back).toBe(cover); });
  test('the page takes it again and again: no fight without an end', () => { frame.opens('left'); for (let t = 0; t < 1500 && open(); t += 10) { jest.advanceTimersByTime(10); on(other); } expect(open()).toBe(false); });
  test('the entry that had it goes', () => { frame.opens('left'); on(library, null); asked.length = 0; frame.left(library, null); jest.advanceTimersByTime(601); expect(asked.length).toBeGreaterThan(2); expect(open()).toBe(false); });
  test('the page behind it becomes another one while it still waits for it', () => { frame.opens('left'); frame.enter(new RoomState(false)); jest.advanceTimersByTime(601); expect(open()).toBe(false); });
  test('a place was chosen: then it waits for that page, and for nothing else', () => { frame.opens('left'); on(library, null); frame.leaves(); frame.blurs(library); asked.length = 0; jest.advanceTimersByTime(700); expect(asked).toEqual([]); expect(open()).toBe(true); jest.advanceTimersByTime(300); expect(open()).toBe(false); });
  test('closed is closed: nothing asks any more', () => { frame.opens('left'); frame.closes(); on(cover); asked.length = 0; jest.advanceTimersByTime(5000); expect(asked).toEqual([]); });
  test('anything in any order: it never stays open without it', () => {
    let seed = 7; const any = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let round = 0; round < 400; round++) {
      let holds: unknown = null, since = 0, now = 0; const views = [home, library];
      frame.drops(); on(cover); frame.opens((['left', 'up', 'back'] as const)[any(3)]!, any(2) === 0);
      for (let i = 0; i < 30 && open(); i++) {
        const v = views[any(2)]!;
        switch (any(6)) { case 0: on(v, null); holds = v; break; case 1: frame.blurs(v); if (holds === v) { holds = null; since = now; } break; case 2: on(other); if (holds) since = now; holds = null; break; case 3: frame.lets(); break; case 4: if (any(4) === 0) frame.slides(); break; default: break; }
        const ms = any(200); jest.advanceTimersByTime(ms); now += ms;
        if (open() && !holds) expect(now - since).toBeLessThan(900);
      }
    }
  });
});

describe('a page that does not say where it begins', () => {
  test('begins with the first thing on it that is still there', () => {
    const page = new RoomState(false), [a, b, c] = [{ a: 1 }, { b: 1 }, { c: 1 }];
    frame.enter(page); for (const v of [a, b, c]) frame.stands(v, page, 0);
    gone.add(a); asked.length = 0; jest.advanceTimersByTime(500);
    expect(page.first).toBe(b); expect(asked[0]).toBe(b);
    gone.delete(a);
  });
  test('OK that comes up again on the new page leads nowhere, an arrow does', () => {
    const page = new RoomState(false), other = new RoomState(false), begins = { a: 1 }; last.view = null;
    frame.enter(page); frame.begin(begins, page, 0); asked.length = 0; last.pressed = Date.now() + 5; jest.advanceTimersByTime(900);
    expect(asked).toContain(begins);
    frame.enter(other); frame.begin(begins, other, 0); on({ b: 1 }, other); asked.length = 0; last.went = Date.now() + 5; jest.advanceTimersByTime(900);
    expect(asked).toHaveLength(0); last.pressed = last.went = 0;
  });
  test('an arrow that met only the menu on its way out, or the page before, leaves nobody without the focus', () => {
    for (const met of [() => on(library, null), () => on(cover, room), () => { last.view = null; }]) {
      const page = new RoomState(false), begins = { a: 1 };
      met(); frame.enter(page); frame.begin(begins, page, 0); asked.length = 0; last.went = Date.now() + 5; jest.advanceTimersByTime(900);
      expect(asked).toContain(begins); last.went = 0;
    }
  });
  test('and takes nobody away from where they went meanwhile', () => {
    const page = new RoomState(false), [a, b] = [{ a: 1 }, { b: 1 }];
    frame.enter(page); frame.stands(a, page, 0); frame.stands(b, page, 0); on(b, page); asked.length = 0; jest.advanceTimersByTime(2000);
    expect([page.first, page.back]).toEqual([a, b]); expect(asked).toEqual([]);
  });
  test('one that says it keeps its own', () => { const page = new RoomState(false), [a, b] = [{ a: 1 }, { b: 1 }]; frame.enter(page); frame.stands(a, page, 0); frame.begin(b, page, 0); jest.advanceTimersByTime(2000); expect(page.first).toBe(b); });
});

describe('a page somebody leaves by the menu', () => {
  const far = () => { const went: number[] = []; room.far = 800; room.jump = (y) => { went.push(y); }; return went; };
  test('goes to its start when the next page lies over it, and not before', () => {
    const went = far(); frame.opens('left'); frame.leaves(); frame.anew(); frame.hides(room); expect(went).toEqual([]);
    frame.enter(new RoomState(false)); expect(went).toEqual([]); frame.hides(room); frame.hides(room); expect(went).toEqual([0]);
    frame.enter(room); expect(went).toEqual([0]); expect(frame.now.back).toBe(first);
  });
  test('at the latest when it comes up again', () => { const went = far(); frame.anew(); frame.enter(new RoomState(false)); frame.enter(room); expect(went).toEqual([0]); expect(frame.now.back).toBe(first); });
  test('but stays where it is under a title, or when no page came', () => {
    const went = far(); frame.enter(new RoomState(true)); frame.hides(room); frame.enter(room); expect(frame.now.back).toBe(cover);
    frame.opens('left'); frame.leaves(); frame.anew(); jest.advanceTimersByTime(901); frame.enter(new RoomState(true)); frame.hides(room); frame.enter(room);
    expect(went).toEqual([]); expect(frame.now.back).toBe(cover);
  });
});

describe('a page that was left while a film lay over it', () => {
  /** Whether it stands still, each time it is told */
  const held = () => { const told: boolean[] = []; room.halts = (on) => { told.push(on); }; return told; };
  test('stands still until what was chosen on it has the focus again', () => {
    const told = held(), series = new RoomState(true);
    frame.enter(series); room.back = cover; room.loses(); expect(told).toEqual([true]);
    frame.enter(room); on(first); expect([told, room.back]).toEqual([[true], cover]);
    on(cover); expect(told).toEqual([true, false]);
  });
  test('and never longer than a moment, also when that is gone', () => {
    const told = held(), series = new RoomState(true);
    frame.enter(series); room.loses(); gone.add(cover); frame.enter(room); jest.advanceTimersByTime(901);
    expect([told.at(-1), room.lost]).toEqual([false, false]); gone.delete(cover);
  });
  test('any other page is left alone', () => { const told = held(); frame.enter(new RoomState(true)); frame.enter(room); on(cover); jest.advanceTimersByTime(2000); expect(told).toEqual([]); });
});
