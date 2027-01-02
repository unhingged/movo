import type { SubtitleChange } from '@/api/types';

/** What can be done about a line of the history: take it back, or do it again once it was taken back. movo says with canUndo only the first, and allows the second for 30 days. If the subtitles changed again since then it refuses, and says why. */
export const wayBack = (i: Pick<SubtitleChange, 'at' | 'undone' | 'canUndo'>, now = Date.now()): 'undo' | 'again' | null =>
  i.undone ? (now - Date.parse(i.at) < 30 * 86_400_000 ? 'again' : null) : i.canUndo ? 'undo' : null;
