import { lazy } from 'react';
import { RUNS } from '../../api/me';
import type { Slice } from '../../slice';
import { useNeeds } from '../../slices';
import { useWaiting } from './api';
import { useRequestNeeds } from './needs';

export default {
  routes: [
    { path: '/overview', element: () => import('./Overview'), roles: RUNS },
    { path: '/requests', element: () => import('./Requests') },
    { path: '/requests/:id', element: () => import('./Request'), parent: '/requests' },
    { path: '/mine', element: () => import('./Mine'), roles: ['member'] },
    { path: '/mine/:id', element: () => import('./Request'), roles: ['member'], parent: '/mine' },
  ],
  nav: [
    { path: '/overview', label: 'Overview', icon: 'home', order: 5, roles: RUNS, badge: () => useNeeds().filter((n) => !n.quiet).length },
    { path: '/requests', label: 'Requests', icon: 'requests', order: 20, roles: RUNS, badge: useWaiting },
    { path: '/mine', label: 'My requests', icon: 'requests', order: 20, roles: ['member'] },
  ],
  needs: useRequestNeeds,
  slots: {
    'title-action': lazy(() => import('./TitleAction')),
    'title-episode': lazy(() => import('./TitleEpisode')),
    'title-follow': lazy(() => import('./TitleFollow')),
    'title-said': lazy(() => import('./TitleSaid')),
    'title-season': lazy(() => import('./TitleSeason')),
    'title-wrong': lazy(() => import('./TitleWrong')),
    'person-requests': lazy(() => import('./PersonRequests')),
  },
} satisfies Slice;
