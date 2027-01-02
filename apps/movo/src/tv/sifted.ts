/* What the list at the left of the library says about what is left out, and what a place with nothing in it says. Words only. */
import type { Shown } from '@/api/library';
import { many } from '@/look/text';

/** What is left out, one word for each. */
const left = (by: Shown) => [by.genre, by.gaps && 'Not complete', by.subtitles && 'Subtitles missing'].filter((x): x is string => !!x);
export const filterSays = (by: Shown) => { const all = left(by); return all.length > 1 ? `${all.length} filters` : all[0] ?? 'Filter'; };
export const filterAloud = (by: Shown) => { const all = left(by); return all.length ? `Filter: ${all.join(', ')}` : 'Filter'; };
export const filtered = (by: Shown) => left(by).length > 0;

export interface Empty { title: string; text: string; /** What can be done about it */ does: 'look' | 'all' }
/** Nothing stands beside the list: why, and what helps. files: so many still wait to be read, and problem is why they do. */
export function emptySays(by: Shown, me: { admin: boolean; folders?: number }, scan?: { waiting: number; running: boolean; problem?: string | null; key: boolean }): Empty {
  if (filtered(by)) return { title: 'Nothing fits these filters', text: by.gaps ? 'Every series in this selection is complete.' : by.subtitles ? 'Every title in this selection has its subtitles.' : 'Try another genre, or show everything.', does: 'all' };
  const files = me.admin && scan?.waiting ? scan : undefined;
  if (files?.problem) return { title: `${many(files.waiting, 'file')} still ${files.waiting === 1 ? 'has' : 'have'} no title`, text: files.key ? files.problem : 'movo gives them their titles as soon as it has a key for the movie database. Add one in a browser, under Settings.', does: 'look' };
  if (files?.running) return { title: 'Reading your folders', text: `${many(files.waiting, 'file')} to go. You can carry on meanwhile.`, does: 'look' };
  if (me.admin && me.folders === 0) return { title: 'movo has no folders yet', text: 'It needs to know where your movies and series are. Add a folder in a browser, under Settings.', does: 'look' };
  return { title: by.kind === 'movie' ? 'No movies yet' : by.kind === 'series' ? 'No series yet' : 'Nothing in the library yet', text: me.admin ? 'movo shows what it finds in your folders, and everything it adds later.' : "What the household asks for shows up here once it's ready.", does: 'look' };
}
