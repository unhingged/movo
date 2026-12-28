import { lazy } from 'react';
import { RUNS } from '../../api/me';
import type { Slice } from '../../slice';
import { useAskNeeds } from './needs';

export default {
  routes: [{ path: '/checks', element: () => import('./Asks'), roles: RUNS, parent: '/downloads', under: (asked) => (asked.get('from') === 'library' || asked.has('title') ? '/library' : undefined) }],
  needs: useAskNeeds,
  slots: { 'library-asks': lazy(() => import('./needs')), 'setup-asks': lazy(() => import('./Small')), 'left-out': lazy(() => import('./Left')) },
} satisfies Slice;
