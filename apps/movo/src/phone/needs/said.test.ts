import { describe, expect, test } from 'bun:test';
import type { RequestLine, RequestLists } from '@/api/types';
import { answered } from './said';

const of = (...lines: Partial<RequestLine>[]) => ({ count: lines.length, lines: lines as RequestLine[] }), asks = { kind: 'asked', link: '/requests/a%20b' } as const;
/** As the server says it. newest is null when there is no request at all */
const lists = (more: object = {}) => ({ waiting: of(), moving: of(), ready: of(), declined: of(), left: {}, boss: 'Nora', newest: null, ...more }) as never as RequestLists;

describe('a message about a request', () => {
  test('stays as it is when every request is gone', () => { expect(answered(asks, lists())).toBe(''); expect(answered(asks, undefined)).toBe(''); });
  test('says the answer that was given', () => {
    expect(answered(asks, lists({ moving: of({ id: 'a b', state: 'downloading' }), newest: 'm-1' }))).toBe('Approved');
    expect(answered(asks, lists({ declined: of({ id: 'a b', state: 'declined' }) }))).toBe('Declined');
  });
  test('says nothing while it still waits, or when more of it was asked for', () => {
    expect(answered(asks, lists({ waiting: of({ id: 'a b', state: 'asked' }) }))).toBe('');
    expect(answered(asks, lists({ ready: of({ id: 'a b', state: 'ready', more: {} as never }) }))).toBe('');
  });
  test('other messages have nothing to do with it', () => { expect(answered({ kind: 'ready', link: '/requests/a%20b' }, lists({ moving: of({ id: 'a b', state: 'downloading' }) }))).toBe(''); expect(answered({ kind: 'asked', link: null }, lists())).toBe(''); });
});
