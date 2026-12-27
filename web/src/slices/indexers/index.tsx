import { RUNS } from '../../api/me';
import type { Slice } from '../../slice';
import { useAnyIndexer, useQualityChosen, useQualitySub, useTroubled } from './api';
import { useIndexerNeeds } from './needs';

export default {
  routes: [
    { path: '/indexers', element: () => import('./Indexers'), roles: RUNS },
    { path: '/indexers/:id', element: () => import('./OneIndexer'), roles: RUNS, parent: '/indexers' },
    { path: '/settings/quality', element: () => import('./QualityPage'), roles: RUNS, parent: '/settings' },
  ],
  nav: [{ path: '/indexers', label: 'Indexers', icon: 'indexers', group: 'Manage', order: 40, roles: RUNS, badge: useTroubled }],
  setup: [
    { id: 'quality', order: 30, title: 'Quality', useDone: useQualityChosen, element: () => import('./QualityStep') },
    { id: 'indexers', order: 40, title: 'Indexers', optional: true, useDone: useAnyIndexer, element: () => import('./IndexersStep') },
  ],
  settings: [{ path: '/settings/quality', label: 'Quality', sub: useQualitySub, icon: 'wand', group: 'Library', order: 40, roles: RUNS }],
  needs: useIndexerNeeds,
} satisfies Slice;
