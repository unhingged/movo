import { expect, mock, test } from 'bun:test';
import type { DownloadView } from '@/api/types';

mock.module('react-native', () => ({ Platform: { OS: 'ios', isTV: false }, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {} }));
mock.module('@/api/device', () => ({ DEVICE: { tv: false, tablet: false, kind: 'phone', name: 'Test', agent: 'movo' } }));
mock.module('@/kit/talk', () => ({ toast: () => {} }));
mock.module('@/api/net', () => ({ onNet: () => () => {} }));
mock.module('@/api/lent', () => ({ lent: () => null, given: () => null }));
const { loadSays } = await import('./says');

const load = (x: object) => ({ title: { id: 'm-1', kind: 'movie', name: 'Salt Road', year: 1978 }, what: 'Movie', facts: { resolution: 2160 }, state: 'filing', percent: 100, size: 14e9, speed: 0, secondsLeft: null, paused: false, stuck: null, detail: 'Going into the library', ...x }) as unknown as DownloadView;
const words = (x: object) => { const { what, says, runs } = loadSays(load(x)); return [what, says, runs]; };

test('a copy says how far it is, and its time stands where a download has its own', () => {
  expect(words({ state: 'downloading', percent: 97, speed: 9e6, secondsLeft: 240, detail: '' })).toEqual(['4K, 14 GB, 4 min left', 'Downloading, 97%', true]);
  expect(words({ detail: 'Copying, 40%, about 3 minutes', copy: { percent: 40, minutesLeft: 3 } })).toEqual(['4K, 14 GB, 3 min left', 'Copying, 40%', false]);
  expect(words({ detail: 'Copying, 93%, about a minute', copy: { percent: 93, minutesLeft: 1 } })).toEqual(['4K, 14 GB, less than 2 min left', 'Copying, 93%', false]);
  expect(words({ detail: 'Waiting for another copy' })).toEqual(['4K, 14 GB', 'Waiting for another copy', false]);
});
test('a movo that is older says it as before', () => { expect(words({})).toEqual(['4K, 14 GB', 'Going into the library', false]); });
test('what is in the way comes first', () => { expect(words({ stuck: { code: 'space', text: 'The disk is full.' }, copy: { percent: 40, minutesLeft: 3 } })).toEqual(['4K, 14 GB', 'Not enough space', false]); });
