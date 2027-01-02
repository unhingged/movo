import { afterAll, beforeEach, expect, jest, mock, test } from 'bun:test';

/* Back on a page whose first thing stands beside what scrolls (Kinds.tsx), without a screen. */
const asked: unknown[] = [], last = { view: null as unknown, begin: null, play: null, pressed: 0, went: 0, moved: 0, kick: null, further: null };
mock.module('./focus', () => ({ focusOn: (v: unknown) => { asked.push(v); }, gone: new WeakSet(), last, menu: { open: false, way: null }, showsLater: () => {} }));
mock.module('./pt', () => ({ HIGH: 540, pt: (n: number) => 2 * n }));
mock.module('./move', () => ({ MENU: { lifts: 530 } }));
const { frame, RoomState } = await import('./keep');

const entry = { entry: 'All' }, cover = { cover: 1 };
let room: InstanceType<typeof RoomState>, glided = 0;
beforeEach(() => {
  jest.useFakeTimers(); frame.clear(); frame.drops(); glided = 0;
  room = new RoomState(false); room.glides = () => { glided++; }; frame.enter(room); frame.begin(entry, room, 0); last.view = cover; frame.at(cover, room, 0);
  jest.advanceTimersByTime(2000); asked.length = 0;
});
afterAll(() => { jest.useRealTimers(); });

test('the list gets the focus, and the covers go to their start by themselves', () => { room.apart = true; expect(frame.start()).toBe(true); expect(asked.at(-1)).toBe(entry); expect(glided).toBe(1); });
test('on every other page the focus alone brings it there', () => { expect(frame.start()).toBe(true); expect(asked.at(-1)).toBe(entry); expect(glided).toBe(0); });
