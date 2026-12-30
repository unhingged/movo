import { lazy } from 'react';
import { RUNS } from '../../api/me';
import type { Slice } from '../../slice';
import MineRow from './Row';
import { useSettingsSub, useSettingsTone, useSignedIn } from './api';
import { useSubtitleNeeds } from './needs';
import { TitleLine, TitleWindows } from './TitleParts';

export default {
  routes: [
    { path: '/settings/subtitles', element: () => import('./Settings'), roles: RUNS, parent: '/settings' },
    { path: '/settings/subtitles/history', element: () => import('./History'), roles: RUNS, parent: '/settings/subtitles' },
  ],
  setup: [{ id: 'subtitles', order: 63, title: 'Subtitles', optional: true, useDone: useSignedIn, element: () => import('./Step') }],
  settings: [{ path: '/settings/subtitles', label: 'Subtitles', sub: useSettingsSub, icon: 'captions', group: 'Library', order: 52, roles: RUNS, useTone: useSettingsTone }],
  needs: useSubtitleNeeds,
  slots: { reads: lazy(() => import('./Mine')), 'account-more': MineRow, 'title-line': TitleLine, 'title-windows': TitleWindows },
} satisfies Slice;
