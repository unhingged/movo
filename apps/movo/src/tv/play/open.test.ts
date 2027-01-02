import { expect, test } from 'bun:test';
import { whereOpen, type Page } from './open';

const page = (title: string | null, card = false): Page => ({ title, card }), HOME = page(null), A = page('s-1'), B = page('s-2');

test('a series that was played from Home has no page yet', () => expect(whereOpen('s-1', [HOME])).toBeNull());
test('its own page lies right behind the film', () => expect(whereOpen('s-1', [HOME, A])).toEqual({ back: 0, card: false }));
test('its page further back is found again, and the nearest one of two', () => { expect(whereOpen('s-1', [HOME, A, B, HOME])).toEqual({ back: 2, card: false }); expect(whereOpen('s-1', [A, HOME, A, B])).toEqual({ back: 1, card: false }); });
test('a large card over a page is found too', () => expect(whereOpen('s-1', [HOME, page('s-1', true)])).toEqual({ back: 0, card: true }));
