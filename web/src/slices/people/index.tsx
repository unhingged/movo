import { lazy } from 'react';
import { RUNS } from '../../api/me';
import type { Slice } from '../../slice';
import { useHousehold, useOwned } from './api';

export default {
  routes: [
    { path: '/setup', element: () => import('./Setup'), bare: true },
    { path: '/signin', element: () => import('./SignIn'), bare: true },
    { path: '/join/:code?', element: () => import('./Join'), bare: true },
    { path: '/forgot', element: () => import('./Forgot'), bare: true },
    { path: '/new-password', element: () => import('./NewPassword'), bare: true },
    { path: '/account', element: () => import('./AccountPage') },
    { path: '/people', element: () => import('./People'), roles: RUNS },
    { path: '/people/:id', element: () => import('./Person'), roles: RUNS, parent: '/people' },
  ],
  nav: [{ path: '/people', label: 'People', icon: 'people', group: 'Manage', order: 60, roles: RUNS }],
  setup: [
    { id: 'owner', order: 0, title: 'Your account', useDone: useOwned, element: () => import('./OwnerStep') },
    { id: 'household', order: 80, title: 'Household', optional: true, useDone: useHousehold, element: () => import('./HouseholdStep') },
  ],
  slots: {
    account: lazy(() => import('./Account')),
    'password-link': lazy(() => import('./LinkSheet')),
    'no-data': lazy(() => import('./NoData')),
    'home-address': lazy(() => import('./Address')),
  },
} satisfies Slice;
