import { expect, test } from 'bun:test';
import type { TitleCard } from '@/api/types';
import { featured, inside } from './featured';

const t = (id: string, o: Partial<TitleCard> = {}) => ({ id, name: id, overview: 'A story.', hasBackdrop: true, hasPoster: true, hasLettering: false, ...o }) as TitleCard;
const list = (s: string) => s.split(' ').filter(Boolean).map((id) => t(id)), view = (lead: string, fresh: string) => ({ lead: list(lead), rows: [{ key: 'new', name: 'New in the library', titles: list(fresh) }] }) as never;
const ids = (d: never, o: Partial<Parameters<typeof featured>[1]> = {}) => featured(d, { viewer: false, going: [], seen: [], ...o }).map((x) => `${x.why[0]}:${x.id}`).join(' ');

test('library and week take turns, six at most', () => expect(ids(view('w1 w2 w3 w4', 'l1 l2 l3 l4'))).toBe('N:l1 P:w1 N:l2 P:w2 N:l3 P:w3'));
test('too little of one kind: the other fills up', () => { expect(ids(view('w1 w2 w3 w4 w5 w6', 'l1'))).toBe('N:l1 P:w1 P:w2 P:w3 P:w4 P:w5'); expect(ids(view('w1', 'l1 l2 l3'))).toBe('N:l1 P:w1 N:l2 N:l3'); expect(ids(view('w1 w2', ''))).toBe('P:w1 P:w2'); });
test('what was begun or seen is left out', () => expect(ids(view('w1', 'l1 l2 l3 l4'), { going: [{ titleId: 'l1' }], seen: [{ titleId: 'l2', watched: true, part: null }, { titleId: 'l3', watched: false, part: 0.3 }] })).toBe('N:l4 P:w1'));
test('a title that is in both comes once, as one of the library', () => expect(ids(view('a w1', 'a b'))).toBe('N:a P:w1 N:b'));
test('without a wide picture or a story it stays below', () => expect(featured({ lead: [], rows: [{ key: 'new', name: '', titles: [t('a', { hasBackdrop: false }), t('b', { overview: '' }), t('c')] }] } as never, { viewer: false, going: [], seen: [] }).map((x) => x.id)).toEqual(['c']));
test('somebody who can only watch sees nothing but the library', () => { expect(ids(view('l1 l2', 'l1 l2 l3'), { viewer: true })).toBe('N:l1 N:l2 N:l3'); expect(ids(view('l1 l2', 'l1 l2'), { viewer: true, seen: [{ titleId: 'l1', watched: true, part: null }, { titleId: 'l2', watched: true, part: null }] })).toBe('N:l1 N:l2'); expect(ids(view('w1 w2', ''), { viewer: true })).toBe('P:w1 P:w2'); });
test('a lettering is known from the lead, and asked for with the others', () => expect(featured({ lead: [t('a'), t('b', { hasLettering: true })], rows: [{ key: 'new', name: '', titles: [t('a'), t('c')] }] } as never, { viewer: false, going: [], seen: [] }).map((x) => [x.id, x.hasLettering])).toEqual([['a', false], ['b', true], ['c', true]]));
test('inside a wide picture', () => { expect(inside({ episode: null, at: 1200, length: 2700 })).toBe('25 min left'); expect(inside({ episode: 4, at: 1200, length: 2700 })).toBe('E4 · 25 min left'); expect(inside({ episode: 9, at: 0, length: 2820 })).toBe('E9 · 47 min'); expect(inside({ episode: 2, at: 0, length: null })).toBe('E2'); expect(inside({ episode: null, at: 50, length: null })).toBe(''); });
