import { expect, test } from 'bun:test';
import { about } from './lists';

test('"lists" is about every list and about no page of one title', () => {
  for (const key of [['titles', 'discover'], ['titles', 'row', 'new'], ['titles', 'search', 'dune', 'pages', 'all', false], ['play', 'unseen'], ['play', 'unseen', 'best'], ['library', 'list', {}]]) expect(about('lists', key)).toBe(true);
  for (const key of [['titles', 'one', 'm-1'], ['titles', 'filters'], ['play', 'titles', 'm-1'], ['play', 'carry-on'], ['library', 'folders'], ['titles'], ['me']]) expect(about('lists', key)).toBe(false);
});
test('every other word is the beginning of a key', () => {
  expect([about('titles', ['titles', 'one', 'm-1']), about('play', ['titles', 'one']), about('play/settings', ['play', 'settings'])]).toEqual([true, false, false]);
});
