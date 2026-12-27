import { lazy } from 'react';
import { RUNS } from '../../api/me';
import type { Slice } from '../../slice';
import { useAlertsSub, useBackupSub, useHealthSub, useHealthTone, useNewer, useReachable, useVersionSub } from './api';

const HERE = 'This server';

export default {
  routes: [
    // Nothing on the web leads here. The phone app will need it
    { path: '/notes', element: () => import('./Notes') },
    { path: '/server', element: () => import('./Server'), roles: ['owner'] },
    { path: '/settings', element: () => import('./Settings'), roles: RUNS },
    { path: '/settings/notifications', element: () => import('./Alerts'), roles: RUNS, parent: '/settings' },
    { path: '/settings/backup', element: () => import('./Backup'), roles: RUNS, parent: '/settings' },
    { path: '/settings/about', element: () => import('./About'), roles: RUNS, parent: '/settings' },
    { path: '/health', element: () => import('./Health'), roles: RUNS, parent: '/settings' },
  ],
  nav: [
    { path: '/server', label: 'Server', icon: 'server', group: 'Manage', order: 80, roles: ['owner'], badge: useNewer },
    { path: '/settings', label: 'Settings', icon: 'settings', group: 'Manage', order: 90, roles: RUNS },
  ],
  setup: [{ id: 'messages', order: 70, title: 'Messages', optional: true, useDone: useReachable, element: () => import('./MessagesStep') }],
  settings: [
    { path: '/settings/notifications', label: 'Notifications', sub: useAlertsSub, icon: 'bell', group: HERE, order: 90, roles: RUNS },
    { path: '/health', label: 'Health', sub: useHealthSub, useTone: useHealthTone, icon: 'health', group: HERE, order: 91, roles: RUNS },
    { path: '/settings/backup', label: 'Backup', sub: useBackupSub, icon: 'backup', group: HERE, order: 92, roles: RUNS },
    { path: '/settings/about', label: 'About movo', sub: useVersionSub, icon: 'info', group: HERE, order: 93, roles: RUNS },
  ],
  slots: { 'setup-restore': lazy(() => import('./SetupRestore')), mine: lazy(() => import('./Mine')) },
} satisfies Slice;
