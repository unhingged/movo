import { afterAll, beforeEach, expect, mock, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const safe = new Map<string, string>(), told: string[] = [];
mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async (k: string) => safe.get(k) ?? null, setItemAsync: async (k: string, v: string) => void safe.set(k, v) }));
mock.module('@/api/lent', () => ({ lent: () => null, given: () => null }));
mock.module('@/api/door', () => ({ signOut: async () => void told.push('out') }));
const { leaves, gone } = await import('./left'), { save } = await import('./searches'), { NOBODY } = await import('@/api/homes'), { put, session } = await import('@/api/session');
const both = ['movo.searches.ben', 'movo.searches.lili'], soon = () => new Promise((r) => setTimeout(r, 5)), left = () => both.filter((k) => safe.get(k) !== '[]');
const sit = () => put({ ...NOBODY, base: 'http://192.168.1.20:6686', seats: [{ id: 'ben', name: 'Ben', token: 't' }, { id: 'lili', name: 'Lili', token: 'u' }], now: 'ben', read: true }, false);
beforeEach(async () => { told.length = 0; await sit(); save('ben', ['a word']); save('lili', ['another']); await soon(); });
afterAll(() => put(NOBODY, false));

test('signing out takes the last searches along, and only those of who leaves', async () => { expect(left()).toEqual(both); await leaves(); await soon(); expect(left()).toEqual(['movo.searches.lili']); expect(told).toEqual(['out']); });
test('so does deleting the account', async () => { await gone(); await soon(); expect(left()).toEqual(['movo.searches.lili']); expect(session().seats.map((s) => s.id)).toEqual(['lili']); });

test('nobody on a phone signs out past this', () => {
  const src = join(import.meta.dir, '../..'), files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.|\.tv\./.test(e.name) ? [join(d, e.name)] : []));
  const past = [...files(join(src, 'phone')), ...files(join(src, 'lost'))].filter((f) => !f.endsWith('find/left.ts') && /import \{[^}]*\b(signOut|standUp)\b[^}]*\} from '[^']*api\/(door|session)'/.test(readFileSync(f, 'utf8')));
  expect(past.map((f) => f.slice(src.length))).toEqual([]);
});
