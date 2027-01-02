import { expect, mock, test } from 'bun:test';

const safe = new Map<string, string>();
mock.module('expo-secure-store', () => ({ getItemAsync: async (k: string) => safe.get(k) ?? null, setItemAsync: async (k: string, v: string) => { safe.set(k, v); } }));
const { clear, drop, forget, keep } = await import('./opened'), { save } = await import('@/phone/find/searches');
const one = (id: string) => ({ id, title: `Title ${id}`, kind: 'movie' }) as never, soon = () => new Promise((r) => setTimeout(r, 5)), of = (who: string) => safe.get(`movo.opened.${who}`);

test('each person has their own list, and one never stands in the other', async () => { await keep('anna', one('m-1')); await keep('ben', one('m-2')); await soon(); expect(of('anna')).toContain('m-1'); expect(of('anna')).not.toContain('m-2'); expect(of('ben')).not.toContain('m-1'); });
test('one title goes, the others stay', async () => { await keep('anna', one('m-3')); drop('anna', 'm-1'); await soon(); expect(of('anna')).toContain('m-3'); expect(of('anna')).not.toContain('m-1'); });
test('cleared is gone from the safe too, for this person only', async () => { clear('anna'); await soon(); expect(of('anna')).toBe('[]'); expect(of('ben')).toContain('m-2'); });
test('signing out on this TV takes the titles and the words along', async () => { save('ben', ['a word']); forget('ben'); await soon(); expect(of('ben')).toBe('[]'); expect([...safe.values()].join()).not.toContain('a word'); });
