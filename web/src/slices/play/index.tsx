import { RUNS } from '../../api/me';
import { Group, Row } from '../../kit';
import type { Slice } from '../../slice';
import { useBusySub } from './api';

/** The slot "account-more". */
const TvRow = () => <Group><Row icon="tv" title="Let a TV in" sub="With the code that the TV shows" to="/tv" /></Group>;

export default {
  routes: [
    { path: '/watch/:id', element: () => import('./Watching'), parent: '/discover', alone: true },
    { path: '/tv', element: () => import('./Tv'), parent: '/discover' },
    { path: '/settings/playing', element: () => import('./Playing'), roles: RUNS, parent: '/settings' },
  ],
  settings: [{ path: '/settings/playing', label: 'Playing', sub: useBusySub, icon: 'play', group: 'Watching and downloading', order: 1, roles: RUNS }],
  slots: { 'account-more': TvRow },
} satisfies Slice;
