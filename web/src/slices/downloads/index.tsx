import { lazy } from 'react';
import { RUNS } from '../../api/me';
import type { Slice } from '../../slice';
import { useAnyApp, useAppsSub, useAppsTone, usePlacesSub, usePlacesTone, usePlayerOn, usePlayerSub, useTagsSub, useWaiting } from './api';
import { NeedWindow, useDownloadNeeds } from './needs';
import RequestSpace from './RequestSpace';

export default {
  routes: [
    { path: '/downloads', element: () => import('./Downloads'), roles: RUNS },
    { path: '/checks', element: () => import('./Checks'), roles: RUNS, parent: '/downloads' },
    { path: '/settings/downloads', element: () => import('./Apps'), roles: RUNS, parent: '/settings' },
    { path: '/settings/places', element: () => import('./Places'), roles: RUNS, parent: '/settings' },
    { path: '/settings/tags', element: () => import('./TagsPage'), roles: RUNS, parent: '/settings' },
    { path: '/settings/jellyfin', element: () => import('./Player'), roles: RUNS, parent: '/settings' },
  ],
  nav: [{ path: '/downloads', label: 'Downloads', icon: 'download', group: 'Manage', order: 35, roles: RUNS, badge: useWaiting }],
  setup: [
    { id: 'clients', order: 50, title: 'Download app', optional: true, useDone: useAnyApp, element: () => import('./AppsStep') },
    { id: 'player', order: 60, title: 'Jellyfin', optional: true, useDone: usePlayerOn, element: () => import('./PlayerStep') },
  ],
  settings: [
    { path: '/settings/tags', label: 'Tags and folders', sub: useTagsSub, icon: 'tag', group: 'Library', order: 20, roles: RUNS },
    { path: '/settings/places', label: 'Where downloads go', sub: usePlacesSub, icon: 'arrow', group: 'Library', order: 30, roles: RUNS, useTone: usePlacesTone },
    { path: '/settings/downloads', label: 'Download apps', sub: useAppsSub, icon: 'download', group: 'Works with', order: 10, roles: RUNS, useTone: useAppsTone },
    { path: '/settings/jellyfin', label: 'Jellyfin', sub: usePlayerSub, icon: 'play', group: 'Works with', order: 20, roles: RUNS },
  ],
  needs: useDownloadNeeds,
  slots: { 'request-space': RequestSpace, 'need-window': NeedWindow, 'make-room': lazy(() => import('./RoomSheet')), 'title-files': lazy(() => import('./FixSheet')), 'setup-places': lazy(() => import('./Way')) },
} satisfies Slice;
