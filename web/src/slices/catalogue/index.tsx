import { lazy } from 'react';
import { RUNS } from '../../api/me';
import type { Slice } from '../../slice';
import { useFoldersSub, useHasFolder, useHasKey, useHasRead, useHasScores, useKeyAsked, useKeyMissing, useKeySub, useScoresSub, useScoresTone } from './api';
import { useLibraryNeeds } from './needs';

export default {
  routes: [
    { path: '/discover', element: () => import('./Discover') },
    { path: '/search', element: () => import('./Search') },
    { path: '/title/:id', element: () => import('./Title'), parent: '/discover' },
    { path: '/library', element: () => import('./Library') },
    { path: '/settings/folders', element: () => import('./Folders'), roles: RUNS, parent: '/settings' },
    { path: '/settings/tmdb', element: () => import('./MovieDatabase'), roles: RUNS, parent: '/settings' },
    { path: '/settings/scores', element: () => import('./ScoreSettings'), roles: RUNS, parent: '/settings' },
  ],
  nav: [
    { path: '/discover', label: 'Discover', icon: 'discover', order: 10 },
    { path: '/search', label: 'Search', icon: 'search', order: 15, key: '/' },
    { path: '/library', label: 'Library', icon: 'library', order: 30 },
  ],
  setup: [
    { id: 'tmdb', order: 10, title: 'Movie database', useDone: useHasKey, useShown: useKeyAsked, element: () => import('./KeyStep') },
    { id: 'folders', order: 20, title: 'Folders', useDone: useHasFolder, element: () => import('./FoldersStep') },
    { id: 'library', order: 25, title: 'Your library', useDone: useHasRead, element: () => import('./LibraryStep') },
    { id: 'scores', order: 65, title: 'Scores', optional: true, useDone: useHasScores, element: () => import('./ScoresStep') },
  ],
  settings: [
    { path: '/settings/folders', label: 'Folders', sub: useFoldersSub, icon: 'folder', group: 'Library', order: 10, roles: RUNS },
    { path: '/settings/tmdb', label: 'Movie database', sub: useKeySub, icon: 'film', group: 'Library', order: 50, roles: RUNS, useShown: useKeyMissing },
    { path: '/settings/scores', label: 'Scores', sub: useScoresSub, icon: 'star', group: 'Library', order: 55, roles: RUNS, useTone: useScoresTone },
  ],
  needs: useLibraryNeeds,
  slots: { 'setup-wall': lazy(() => import('./Wall')), 'door-wall': lazy(() => import('./DoorWall')), 'library-folder': lazy(() => import('./FolderEdit')) },
} satisfies Slice;
